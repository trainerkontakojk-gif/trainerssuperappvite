/**
 * Ruang nonton live (hermetic): plans/markdown/ruang-nonton-live.md. Aturan
 * servernya diuji di live-rooms-api.spec.ts; di sini layar dan permintaannya.
 */
import { expect, test, type Page, type Route } from "@playwright/test";
import {
  DEFAULT_KETIK_SETTINGS,
  type ChatMessage,
  type LiveRoomControl,
  type LiveRoomParticipant,
  type LiveRoomPdkt,
  type ReportLivePdkt,
  type LiveRoomView,
} from "@trainers/types";
import { base as ketikMocks } from "./helpers/ketikServerChatHarness";
import { mailboxItem, pdktMocks, SUBJECT_X } from "./helpers/pdktFlowHarness";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

const ROOM = "44444444-4444-4444-8444-444444444444";
const TOKEN = "a".repeat(32);
const NOW = "2026-12-25T03:00:00.000Z";
const [scenario, otherScenario] = DEFAULT_KETIK_SETTINGS.scenarios;
const PEOPLE = ["Budi Santoso", "Siti Aminah", "Rina Wati", "Dedi", "Eka"].map(
  (nama, index) => ({
    id: `${index + 1}1111111-1111-4111-8111-111111111111`,
    nama,
    tim: "Tim Chat",
    batch_name: "Batch 12",
  }),
);
const [BUDI, SITI] = PEOPLE;

/** Yang dibaca form "Buat ruang"; hanya Budi yang punya Penugasan. */
const FORM_MOCKS = Object.entries({
  "live-rooms": [],
  "live-rooms/waiting-emails": { [BUDI.id]: 2 },
  "simulation-assignments/participants": PEOPLE,
  "simulation-assignments/ketik": [
    {
      participantId: BUDI.id,
      scenarios: [{ id: otherScenario.id, title: otherScenario.title }],
      assignedAt: NOW,
    },
  ],
}).map(([path, data]) => ({
  method: "GET" as const,
  path: `/api/v1/${path}`,
  body: { success: true, data },
}));

const chat = (who: string, count: number): ChatMessage[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `${who}-${index}`,
    sender: index % 2 ? "agent" : "consumer",
    text: `Pesan ${index + 1} ${who}. Transfer saya belum masuk sejak kemarin.`,
    timestamp: NOW,
  }));

const person = (
  { id, nama }: (typeof PEOPLE)[number],
  over: Partial<LiveRoomParticipant> = {},
): LiveRoomParticipant => ({
  id,
  name: nama,
  state: "berlangsung",
  expiresAt: "2026-12-25T03:08:24.000Z",
  turn: "peserta",
  messages: chat(nama, 3),
  attachments: [],
  pdkt: null,
  ...over,
});

const PARAGRAPHS = Array.from(
  { length: 14 },
  (_, index) =>
    `Paragraf ${index + 1}. Sejak minggu lalu saya dihubungi terus oleh penagih pinjaman, padahal saya tidak pernah mengajukan pinjaman apa pun. Mereka menyebut nama lengkap dan alamat kantor saya.`,
);
const pdkt = (over: Partial<LiveRoomPdkt> = {}): LiveRoomPdkt => ({
  email: {
    subject: "Pinjaman yang tidak pernah saya ajukan",
    senderName: "Hendra Wijaya",
    body: PARAGRAPHS.join("\n\n"),
    attachments: [],
  },
  step: "membaca",
  since: "2026-12-25T02:59:20.000Z",
  section: 2,
  text: "",
  ...over,
});
const writer = (who: (typeof PEOPLE)[number], over?: Partial<LiveRoomPdkt>) =>
  person(who, {
    expiresAt: null,
    turn: null,
    messages: [],
    pdkt: pdkt(over),
  });

const ok = (route: Route, data: unknown) =>
  route.fulfill({ json: { success: true, data } });
const refuse = (route: Route, status: number, code: string, message: string) =>
  route.fulfill({ status, json: { success: false, error: { code, message } } });

/** Server tiruan: tiap perubahan `view` menaikkan versi, seperti aslinya. */
function fakeRoom(initial: Partial<LiveRoomView> = {}) {
  let version = 1;
  let view: LiveRoomView = {
    name: "Latihan Batch 12",
    module: "ketik",
    status: "siaran",
    stage: [BUDI.id],
    participants: [
      person(BUDI, { messages: chat(BUDI.nama, 5) }),
      person(SITI, { turn: "konsumen", messages: chat(SITI.nama, 5) }),
    ],
    ...initial,
  };
  return {
    change(next: Partial<LiveRoomView>) {
      version += 1;
      view = { ...view, ...next };
    },
    get view() {
      return view;
    },
    update(route: Route) {
      const known = new URL(route.request().url()).searchParams.get("versi");
      return {
        version: String(version),
        now: NOW,
        viewerCount: 12,
        view: known === String(version) ? null : view,
      };
    },
  };
}

const mockWatch = (page: Page, room: ReturnType<typeof fakeRoom>) =>
  page.route(`**/api/v1/live-rooms/${ROOM}/watch*`, (route) =>
    ok(route, room.update(route)),
  );

async function noSideScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

test.describe("Ruang nonton (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
  });

  test(
    "trainer membuat ruang, memulai siaran, mengatur layar, lalu menutupnya",
    { tag: "@hp" },
    async ({ page }, info) => {
      const room = fakeRoom({ status: "persiapan" });
      const sent: unknown[] = [];
      let guestToken = TOKEN;
      const audit = await openHermeticShell(page, {
        path: "/ruang-nonton",
        apiMocks: [...FORM_MOCKS, ...ketikMocks],
        beforeNavigate: async (target) => {
          await target.route("**/api/v1/live-rooms", (route) => {
            if (route.request().method() !== "POST") return route.fallback();
            sent.push(route.request().postDataJSON());
            return ok(route, { id: ROOM });
          });
          await target.route(`**/api/v1/live-rooms/${ROOM}/control*`, (route) =>
            ok(route, {
              ...room.update(route),
              entry: "kode",
              code: "K7M2QX",
              guestToken,
              closesAt: "2026-12-25T06:00:00.000Z",
              viewers: [
                { group: "Tim Chat", count: 8 },
                { group: "Tamu", count: 4 },
              ],
            } satisfies LiveRoomControl),
          );
          await target.route(`**/api/v1/live-rooms/${ROOM}/status`, (route) => {
            const { action } = route.request().postDataJSON();
            sent.push(action);
            room.change({
              status: action === "mulai" ? "siaran" : "ditutup",
            });
            return ok(route, null);
          });
          await target.route(`**/api/v1/live-rooms/${ROOM}/stage`, (route) => {
            const { participantIds } = route.request().postDataJSON();
            sent.push(participantIds);
            room.change({ stage: participantIds });
            return ok(route, null);
          });
          await target.route(
            `**/api/v1/live-rooms/${ROOM}/guest-link`,
            (route) => {
              guestToken = "b".repeat(32);
              sent.push("ganti tautan");
              return ok(route, null);
            },
          );
        },
      });

      await expect(page.getByText("Belum ada ruang yang terbuka")).toBeVisible({
        timeout: 20_000,
      });
      await page.getByRole("button", { name: "Buat ruang" }).click();
      const dialog = page.getByRole("dialog", { name: "Buat ruang nonton" });
      const open = dialog.getByRole("button", { name: "Buka ruang" });
      await dialog.getByLabel("Nama ruang").fill("Latihan Batch 12");
      await expect(open).toBeDisabled();
      const people = dialog.getByRole("list", { name: "Peserta" });
      for (const { nama } of PEOPLE.slice(0, 4))
        await people.getByRole("checkbox", { name: nama }).check();
      // Paling banyak empat peserta.
      await expect(
        people.getByRole("checkbox", { name: PEOPLE[4].nama }),
      ).toBeDisabled();
      await people.getByRole("checkbox", { name: PEOPLE[2].nama }).uncheck();
      await people.getByRole("checkbox", { name: PEOPLE[3].nama }).uncheck();
      await expect(
        dialog.getByRole("radio", { name: /Tanpa kode/ }),
      ).toBeChecked();
      // Budi memakai Penugasannya; Siti belum punya, jadi harus dipilih.
      await expect(
        dialog.getByRole("combobox", { name: `Skenario ${BUDI.nama}` }),
      ).toContainText(`Sesuai Penugasan: ${otherScenario.title}`);
      await expect(
        dialog.getByText(`Pilih skenario untuk ${SITI.nama}.`),
      ).toBeVisible();
      await expect(open).toBeDisabled();
      await dialog
        .getByRole("combobox", { name: `Skenario ${SITI.nama}` })
        .click();
      await page.getByRole("option", { name: scenario.title }).click();
      await expect(open).toBeEnabled();
      await expect(page.getByRole("listbox")).toHaveCount(0);
      await noSideScroll(page);
      await page.screenshot({
        path: info.outputPath("skenario-per-peserta.png"),
      });
      await dialog.getByRole("radio", { name: /Pakai kode/ }).check();
      await dialog.getByRole("checkbox", { name: /Buat tautan tamu/ }).check();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("buat-ruang.png") });
      await open.click();
      await expect(page).toHaveURL(new RegExp(`/${ROOM}/kendali$`));
      expect(sent.shift()).toEqual({
        module: "ketik",
        name: "Latihan Batch 12",
        participants: [
          { id: BUDI.id, scenarioId: null },
          { id: SITI.id, scenarioId: scenario.id },
        ],
        entry: "kode",
        guestLink: true,
        maskNames: true,
      });

      await expect(page.getByText("K7M2QX")).toBeVisible();
      await expect(page.getByText("Tim Chat: 8 orang")).toBeVisible();
      await page.getByRole("button", { name: "Mulai siaran" }).click();
      await expect(page.getByText("Live", { exact: true })).toBeVisible();
      await page
        .getByRole("button", { name: `Dampingkan ${SITI.nama}` })
        .click();
      await expect(
        page.getByRole("log", { name: `Percakapan ${SITI.nama}` }),
      ).toBeVisible();
      await expect(page.getByRole("log")).toHaveCount(2);
      // Kolom menyempit saat didampingkan: chat tetap di pesan terakhir.
      await expect
        .poll(() =>
          page
            .getByRole("log", { name: `Percakapan ${BUDI.nama}` })
            .evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight),
        )
        .toBeLessThan(5);
      await noSideScroll(page);
      await page.screenshot({
        path: info.outputPath("kendali.png"),
        fullPage: true,
      });
      await page
        .getByRole("button", { name: SITI.nama, pressed: true })
        .click();
      await expect(page.getByRole("log")).toHaveCount(1);

      await page.getByRole("button", { name: "Ganti tautan" }).click();
      await page
        .getByRole("alertdialog")
        .or(page.getByRole("dialog"))
        .getByRole("button", { name: "Ganti tautan" })
        .click();
      await expect.poll(() => sent.at(-1)).toBe("ganti tautan");
      await page.getByRole("button", { name: "Tutup ruang" }).click();
      await page
        .getByRole("alertdialog")
        .or(page.getByRole("dialog"))
        .getByRole("button", { name: "Tutup ruang" })
        .click();
      await expect(page.getByText("Ruang sudah ditutup")).toBeVisible();
      expect(sent).toEqual([
        "mulai",
        [BUDI.id, SITI.id],
        [SITI.id],
        "ganti tautan",
        "tutup",
      ]);
      expectHermetic(audit);
    },
  );

  test(
    "penonton menunggu, menonton, memilih peserta, dan bebas menggulir",
    { tag: "@hp" },
    async ({ page }, info) => {
      const room = fakeRoom({ status: "persiapan", participants: [] });
      const audit = await openHermeticShell(page, {
        path: `/ruang-nonton/${ROOM}`,
        auth: { role: "agent" },
        beforeNavigate: async (target) => {
          await mockWatch(target, room);
        },
      });
      await expect(page.getByText(/Siaran belum dimulai/)).toBeVisible({
        timeout: 20_000,
      });
      const long = person(BUDI, { messages: chat(BUDI.nama, 30) });
      const siti = person(SITI, { turn: "konsumen" });
      room.change({ status: "siaran", participants: [long, siti] });

      const log = page.getByRole("log", { name: `Percakapan ${BUDI.nama}` });
      await expect(log.getByText(/Pesan 30 Budi/)).toBeInViewport();
      // Jam pesan berformat Indonesia, apa pun bahasa browsernya.
      await expect(log.locator("time").first()).toHaveText(
        /^\d{2}\.\d{2}\.\d{2}$/,
      );
      await expect(page.getByText("Sisa 08:24")).toBeVisible();
      await expect(
        page.getByText(`Menunggu balasan ${BUDI.nama}`),
      ).toBeVisible();
      await expect(page.getByRole("textbox")).toHaveCount(0);
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("tonton.png") });

      // Sedang membaca ke atas: pesan baru tidak menarik layar ke bawah.
      await log.evaluate((element) => element.scrollTo(0, 0));
      const latest = page.getByRole("button", { name: "Ke pesan terbaru" });
      await expect(latest).toBeVisible();
      room.change({
        participants: [{ ...long, messages: chat(BUDI.nama, 32) }, siti],
      });
      await expect(log.getByText(/Pesan 32 Budi/)).toBeAttached();
      await expect(log.getByText(/Pesan 1 Budi/)).toBeInViewport();
      await page.screenshot({ path: info.outputPath("gulir.png") });
      await latest.click();
      await expect(log.getByText(/Pesan 32 Budi/)).toBeInViewport();
      await expect(latest).toBeHidden();

      const tabs = page.getByRole("navigation", { name: "Pilih peserta" });
      await tabs.getByRole("button", { name: SITI.nama }).click();
      await expect(
        page.getByRole("log", { name: `Percakapan ${SITI.nama}` }),
      ).toBeVisible();
      await expect(page.getByText("Konsumen sedang mengetik")).toBeVisible();
      await tabs.getByRole("button", { name: "Pilihan trainer" }).click();
      await expect(log).toBeVisible();

      room.change({ status: "ditutup", stage: [], participants: [] });
      await expect(page.getByText(/Ruang ini sudah ditutup/)).toBeVisible();
      expectHermetic(audit);
    },
  );

  test("kode salah ditolak, kode benar membuka ruang", async ({ page }) => {
    const room = fakeRoom();
    const audit = await openHermeticShell(page, {
      path: `/ruang-nonton/${ROOM}`,
      auth: { role: "agent" },
      beforeNavigate: async (target) => {
        await target.route(`**/api/v1/live-rooms/${ROOM}/watch*`, (route) =>
          route.request().headers()["x-room-code"] === "K7M2QX"
            ? ok(route, room.update(route))
            : refuse(
                route,
                403,
                "LIVE_ROOM_CODE_WRONG",
                "Kode ruang belum cocok. Periksa lagi kodenya.",
              ),
        );
      },
    });
    const code = page.getByLabel("Kode dari trainer");
    await expect(code).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("alert")).toHaveCount(0);
    await code.fill("AAAAAA");
    await page.getByRole("button", { name: "Tonton" }).click();
    await expect(page.getByRole("alert")).toHaveText(/belum cocok/);
    await code.fill("k7m2qx");
    await page.getByRole("button", { name: "Tonton" }).click();
    await expect(page.getByRole("log")).toBeVisible();
    // Memuat ulang halaman tidak meminta kode lagi.
    await page.reload();
    await expect(page.getByRole("log")).toBeVisible();
    expectHermetic(audit);
  });

  test("layar proyektor mengikuti pilihan trainer tanpa tombol", async ({
    page,
  }, info) => {
    const room = fakeRoom();
    const audit = await openHermeticShell(page, {
      path: `/ruang-nonton/${ROOM}?layar=proyektor`,
      beforeNavigate: async (target) => {
        await mockWatch(target, room);
      },
    });
    await expect(
      page.getByRole("log", { name: `Percakapan ${BUDI.nama}` }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Keluar" })).toHaveCount(0);
    await expect(
      page.getByRole("navigation", { name: "Pilih peserta" }),
    ).toHaveCount(0);
    room.change({ stage: [BUDI.id, SITI.id] });
    await expect(page.getByRole("log")).toHaveCount(2);
    await page.screenshot({ path: info.outputPath("proyektor.png") });
    expectHermetic(audit);
  });

  test(
    "tamu tanpa akun menonton lewat tautan, dan putus sambungan tidak menghapus layar",
    { tag: "@hp" },
    async ({ page }, info) => {
      const room = fakeRoom({
        stage: ["p1"],
        participants: [{ ...person(BUDI), id: "p1", name: "Peserta 1" }],
      });
      let online = true;
      const seen: (string | undefined)[] = [];
      await openHermeticShell(page, {
        path: `/ruang-tamu#${TOKEN}`,
        auth: false,
        beforeNavigate: async (target) => {
          await target.route("**/api/public/live-rooms/watch*", (route) => {
            const headers = route.request().headers();
            seen.push(headers["x-guest-token"], headers.authorization);
            return online ? ok(route, room.update(route)) : route.abort();
          });
        },
      });
      await expect(
        page.getByRole("log", { name: "Percakapan Peserta 1" }),
      ).toBeVisible({ timeout: 20_000 });
      expect(new Set(seen)).toEqual(new Set([TOKEN, undefined]));
      await expect(page.getByText("Menonton sebagai tamu")).toBeVisible();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("tamu.png") });

      online = false;
      await expect(page.getByRole("alert")).toHaveText(/Sambungan terputus/);
      await expect(page.getByRole("log")).toBeVisible();
      online = true;
      await expect(page.getByRole("alert")).toHaveCount(0, { timeout: 10_000 });
    },
  );

  test("tautan tamu yang sudah mati memberi tahu, bukan memutar terus", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(NOW) });
    let calls = 0;
    await openHermeticShell(page, {
      path: `/ruang-tamu#${TOKEN}`,
      auth: false,
      beforeNavigate: async (target) => {
        await target.route("**/api/public/live-rooms/watch*", (route) => {
          calls += 1;
          return refuse(
            route,
            404,
            "LIVE_ROOM_LINK_INVALID",
            "Tautan ini sudah tidak berlaku.",
          );
        });
      },
    });
    await expect(page.getByRole("alert")).toHaveText(
      "Tautan ini sudah tidak berlaku.",
      { timeout: 20_000 },
    );
    const before = calls;
    // Sepuluh detik berlalu tanpa permintaan baru; hanya tombol yang meminta.
    await page.clock.runFor(10_000);
    await page.getByRole("button", { name: "Coba lagi" }).click();
    await expect.poll(() => calls).toBe(before + 1);
  });

  test("daftar ruang memberi tombol sesuai peran dan cara masuk", async ({
    page,
  }) => {
    const summary = {
      id: ROOM,
      name: "Latihan Batch 12",
      module: "ketik",
      status: "siaran",
      entry: "kode",
      participantCount: 2,
      canManage: false,
    };
    const audit = await openHermeticShell(page, {
      path: "/ruang-nonton",
      auth: { role: "agent" },
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/live-rooms",
          body: {
            success: true,
            data: [
              summary,
              {
                ...summary,
                id: ROOM.replaceAll("4", "5"),
                name: "Demo tamu",
                status: "persiapan",
                entry: "terbuka",
              },
            ],
          },
        },
      ],
    });
    const rooms = page
      .getByRole("list", { name: "Ruang terbuka" })
      .getByRole("listitem");
    await expect(rooms).toHaveCount(2, { timeout: 20_000 });
    await expect(
      rooms.first().getByRole("link", { name: "Masukkan kode" }),
    ).toBeVisible();
    await expect(
      rooms.last().getByRole("link", { name: "Tonton" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Buat ruang" })).toHaveCount(
      0,
    );
    expectHermetic(audit);
  });

  test(
    "penonton PDKT melihat email, tanda membaca, dan balasan yang sedang ditulis",
    { tag: "@hp" },
    async ({ page }, info) => {
      const room = fakeRoom({ module: "pdkt", participants: [writer(BUDI)] });
      const audit = await openHermeticShell(page, {
        path: `/ruang-nonton/${ROOM}`,
        auth: { role: "agent" },
        beforeNavigate: async (target) => {
          await mockWatch(target, room);
        },
      });
      const email = page.getByRole("article", { name: "Email konsumen" });
      await expect(email.getByText("Dari Hendra Wijaya")).toBeVisible({
        timeout: 20_000,
      });
      const budi = page.getByRole("region", { name: BUDI.nama });
      await expect(budi.getByText("Membaca email")).toBeVisible();
      await expect(
        budi.getByText("Bagian 2 dari 14, sudah 00:40"),
      ).toBeVisible();
      await expect(budi.getByText("Pertanyaan untuk penonton")).toBeVisible();
      await expect(email.locator('[aria-current="true"]')).toHaveText(
        /^Paragraf 2\./,
      );
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("pdkt-membaca.png") });
      // Email ikut bergulir ke bagian yang sedang dibaca peserta.
      room.change({ participants: [writer(BUDI, { section: 13 })] });
      await expect(email.getByText(/^Paragraf 13\./)).toBeInViewport();

      const draft = Array.from(
        { length: 40 },
        (_, index) => `Baris ${index + 1} balasan.`,
      ).join("\n");
      room.change({
        participants: [
          writer(BUDI, { step: "menulis", section: null, text: draft }),
        ],
      });
      const reply = page.getByRole("log", { name: `Balasan ${BUDI.nama}` });
      await expect(reply).toContainText("Baris 40 balasan.");
      await expect
        .poll(() =>
          reply.evaluate(
            (el) => el.scrollHeight - el.scrollTop - el.clientHeight,
          ),
        )
        .toBeLessThan(5);
      await expect(budi.getByText("120 kata")).toBeVisible();
      await expect(budi.getByText("Sedang menulis")).toBeVisible();
      await expect(budi.getByText("Pertanyaan untuk penonton")).toHaveCount(0);
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("pdkt-menulis.png") });

      // Dua peserta dengan email yang sama: emailnya tampil sekali.
      room.change({
        stage: [BUDI.id, SITI.id],
        participants: [
          writer(BUDI, { step: "jeda", section: null, text: draft }),
          writer(SITI, { step: "terkirim", section: null, text: "Selesai." }),
        ],
      });
      await expect(page.getByText("Balasan terkirim")).toBeVisible();
      await expect(
        budi.getByText("Berhenti menulis, sudah 00:40"),
      ).toBeVisible();
      // Kotak pertanyaan mengecilkan kolom; tulisan terbaru tetap terlihat.
      await expect
        .poll(() =>
          reply.evaluate(
            (el) => el.scrollHeight - el.scrollTop - el.clientHeight,
          ),
        )
        .toBeLessThan(5);
      await expect(email).toHaveCount(1);
      await page.screenshot({ path: info.outputPath("pdkt-berdua.png") });
      if (page.viewportSize()!.width < 1024) {
        // Tiga panel tidak dihimpit ke satu layar: tiap balasan terbaca, dan
        // panel terakhir dicapai dengan menggulir.
        for (const name of [BUDI.nama, SITI.nama]) {
          const panel = page.getByRole("region", { name });
          await panel.scrollIntoViewIfNeeded();
          await expect(panel.getByRole("log")).toBeInViewport();
          expect((await panel.boundingBox())!.height).toBeGreaterThanOrEqual(
            340,
          );
        }
        await noSideScroll(page);
        await page.screenshot({
          path: info.outputPath("pdkt-berdua-bawah.png"),
        });
      }
      expectHermetic(audit);
    },
  );

  test("trainer membuat ruang PDKT tanpa memilih skenario", async ({
    page,
  }, info) => {
    let sent: unknown;
    const audit = await openHermeticShell(page, {
      path: "/ruang-nonton",
      apiMocks: [...FORM_MOCKS, ...ketikMocks],
      beforeNavigate: async (target) => {
        await target.route("**/api/v1/live-rooms", (route) => {
          if (route.request().method() !== "POST") return route.fallback();
          sent = route.request().postDataJSON();
          return refuse(
            route,
            409,
            "LIVE_ROOM_PARTICIPANT_BUSY",
            "Ada peserta yang masih tampil di ruang lain.",
          );
        });
      },
    });
    await page
      .getByRole("button", { name: "Buat ruang" })
      .click({ timeout: 20_000 });
    const dialog = page.getByRole("dialog", { name: "Buat ruang nonton" });
    await dialog.getByLabel("Nama ruang").fill("Latihan email");
    await dialog.getByRole("button", { name: "PDKT" }).click();
    await expect(dialog.getByText(/lewat Penugasan di PDKT/)).toBeVisible();
    await expect(dialog.getByText("2 email belum dibalas")).toBeVisible();
    await expect(dialog.getByText("Belum ada email")).toHaveCount(4);
    await page.screenshot({ path: info.outputPath("buat-ruang-pdkt.png") });
    await dialog.getByRole("checkbox", { name: BUDI.nama }).check();
    await expect(
      dialog.getByRole("combobox", { name: /^Skenario/ }),
    ).toHaveCount(0);
    await dialog.getByRole("button", { name: "Buka ruang" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(/masih tampil/);
    expect(sent).toEqual({
      module: "pdkt",
      name: "Latihan email",
      participantIds: [BUDI.id],
      entry: "terbuka",
      guestLink: false,
      maskNames: true,
    });
    expectHermetic(audit);
  });

  test("layar peserta PDKT mengirim draf hanya selama ada ruang yang menonton", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(NOW) });
    const MAIL = "66666666-6666-4666-8666-666666666666";
    const base = mailboxItem(MAIL, "open", { simulationSubject: SUBJECT_X });
    const mail = {
      ...base,
      detail: {
        ...base.detail,
        inbound_email: {
          ...base.detail.inbound_email,
          body: PARAGRAPHS.join("\n\n"),
        },
      },
    };
    let live = false;
    const reports: ReportLivePdkt[] = [];
    const last = () => reports.at(-1)?.activity;
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1",
      auth: { role: "agent" },
      apiMocks: pdktMocks([], [mail]),
      beforeNavigate: async (target) => {
        await target.route("**/api/v1/live-rooms/activity", (route) => {
          reports.push(route.request().postDataJSON());
          return ok(route, { live });
        });
      },
    });
    const write = page.getByRole("button", { name: "Tulis balasan" });
    await expect(write).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => reports.length).toBeGreaterThan(0);
    await write.click();
    const editor = page.getByRole("textbox", { name: "Balasan Anda" });
    await editor.fill("Draf rahasia");
    await page.clock.runFor(20_000);
    await expect.poll(() => reports.length).toBeGreaterThan(1);
    // Tidak ada yang menonton: isi draf tidak pernah meninggalkan perangkat.
    expect(JSON.stringify(reports)).not.toContain("Draf rahasia");

    live = true;
    await page.clock.runFor(16_000);
    await expect
      .poll(async () => {
        await page.clock.runFor(1_600);
        return last();
      })
      .toEqual({ step: "jeda", section: null, text: "Draf rahasia" });
    await editor.fill("Yth. Bapak Hendra");
    await page.clock.runFor(1_600);
    await expect
      .poll(last)
      .toEqual({ step: "menulis", section: null, text: "Yth. Bapak Hendra" });

    // Membaca ulang email: paragraf di layar ikut dikirim.
    await page.clock.runFor(5_000);
    await page
      .getByRole("region", { name: "Email konsumen" })
      .evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect
      .poll(async () => {
        await page.clock.runFor(1_600);
        return last();
      })
      .toMatchObject({ step: "membaca-ulang", section: PARAGRAPHS.length });

    await page.getByRole("button", { name: "Kirim balasan" }).click();
    await page.clock.runFor(1_600);
    await expect.poll(() => last()?.step).toBe("memeriksa");
    expect(new Set(reports.map(({ mailboxId }) => mailboxId))).toEqual(
      new Set([MAIL]),
    );
    // Peserta tidak diberi tahu di layarnya (menu "Ruang nonton" selalu ada).
    await expect(page.getByText(/penonton|ditonton|siaran/i)).toHaveCount(0);
    expectHermetic(audit);
  });
});
