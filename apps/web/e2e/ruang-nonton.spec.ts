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
  type LiveRoomView,
} from "@trainers/types";
import { base as ketikMocks } from "./helpers/ketikServerChatHarness";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

const ROOM = "44444444-4444-4444-8444-444444444444";
const TOKEN = "a".repeat(32);
const NOW = "2026-12-25T03:00:00.000Z";
const [scenario] = DEFAULT_KETIK_SETTINGS.scenarios;
const PEOPLE = ["Budi Santoso", "Siti Aminah", "Rina Wati", "Dedi", "Eka"].map(
  (nama, index) => ({
    id: `${index + 1}1111111-1111-4111-8111-111111111111`,
    nama,
    tim: "Tim Chat",
    batch_name: "Batch 12",
  }),
);
const [BUDI, SITI] = PEOPLE;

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
  ...over,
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
        apiMocks: [
          {
            method: "GET",
            path: "/api/v1/live-rooms",
            body: { success: true, data: [] },
          },
          {
            method: "GET",
            path: "/api/v1/simulation-assignments/participants",
            body: { success: true, data: PEOPLE },
          },
          ...ketikMocks,
        ],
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
      await dialog.getByRole("combobox", { name: "Skenario KETIK" }).click();
      await page.getByRole("option", { name: scenario.title }).click();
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
      await dialog.getByRole("radio", { name: /Pakai kode/ }).check();
      await dialog.getByRole("checkbox", { name: /Buat tautan tamu/ }).check();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("buat-ruang.png") });
      await open.click();
      await expect(page).toHaveURL(new RegExp(`/${ROOM}/kendali$`));
      expect(sent.shift()).toEqual({
        name: "Latihan Batch 12",
        scenarioId: scenario.id,
        participantIds: [BUDI.id, SITI.id],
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
});
