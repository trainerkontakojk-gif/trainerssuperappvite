/**
 * Penugasan melekat ke peserta resmi (hermetic):
 * plans/markdown/penugasan-peserta-resmi.md. Aturan servernya diuji di
 * simulation-assignments-api.spec.ts; di sini hanya layar dan permintaannya.
 */
import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import { base as ketikMocks } from "./helpers/ketikServerChatHarness";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  COMPANY_SCENARIO,
  mailboxItem,
  OJK_SCENARIO,
  pdktMocks,
  SAVED_SETTINGS,
} from "./helpers/pdktFlowHarness";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { telefunMocks } from "./helpers/telefunFixtures";

const BUDI = {
  id: "11111111-1111-4111-8111-111111111111",
  nama: "Budi Santoso",
  tim: "Tim Call",
  batch_name: "Batch 12",
};
const SITI = {
  id: "22222222-2222-4222-8222-222222222222",
  nama: "Siti Aminah",
  tim: "Tim Chat",
  batch_name: "Batch 13",
};
const API = "**/api/v1/simulation-assignments";
const [firstScenario, secondScenario] = DEFAULT_KETIK_SETTINGS.scenarios;

const participants: ApiMock = {
  method: "GET",
  path: "/api/v1/simulation-assignments/participants",
  body: { success: true, data: [BUDI, SITI] },
};
const pickerOptions: ApiMock = {
  method: "GET",
  path: "/api/v1/profiler/peserta/options",
  body: { success: true, data: [BUDI] },
};
const assignedStatus = (assigned: boolean): ApiMock => ({
  method: "GET",
  path: /\/simulation-assignments\/(ketik|telefun)\/status/,
  body: { success: true, data: { assigned } },
});

/** What creating an email needs: settings with a character, and an identity. */
const pdktCreateMocks = (
  mailbox: readonly ReturnType<typeof mailboxItem>[] = [],
): ApiMock[] => [
  {
    method: "GET",
    path: "/api/v1/pdkt/settings",
    body: {
      success: true,
      data: {
        ...SAVED_SETTINGS,
        consumerTypes: [{ id: "ramah", name: "Ramah", description: "Sopan." }],
      },
    },
  },
  {
    method: "POST",
    path: "/api/v1/pdkt/generate-identity",
    body: {
      success: true,
      data: { name: "Rina", email: "rina@local.test", city: "Bandung" },
    },
  },
  ...pdktMocks([], mailbox).filter(
    (mock) => mock.path !== "/api/v1/pdkt/settings",
  ),
];
const mailFor = (
  id: string,
  person: typeof BUDI,
  status: "open" | "replied" = "open",
) =>
  mailboxItem(id, status, {
    simulationSubject: {
      type: "participant",
      participantId: person.id,
      displayName: person.nama,
      batchName: person.batch_name,
      team: person.tim,
    },
  });

async function openPdktAssignment(page: Page) {
  await page.getByRole("button", { name: "Penugasan", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Penugasan PDKT" });
  await expect(
    dialog.getByRole("list", { name: "Peserta" }).getByRole("listitem"),
  ).toHaveCount(2);
  return dialog;
}

async function noSideScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

async function pickBudi(page: Page) {
  const picker = page.getByRole("dialog", { name: "Mulai Simulasi" });
  await picker.getByRole("radio", { name: /Peserta resmi/ }).check();
  await picker.getByLabel("Cari peserta (min. 2 huruf)").fill("Budi");
  await picker.getByRole("button", { name: /Budi Santoso/ }).click();
  return picker;
}

test.describe("Penugasan ke peserta resmi (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  test(
    "trainer menugaskan skenario KETIK ke peserta, lalu melepasnya",
    { tag: "@hp" },
    async ({ page }, info) => {
      const audit = await openHermeticShell(page, {
        path: "/ketik",
        apiMocks: [participants, ...ketikMocks],
      });
      let rows: unknown[] = [
        {
          participantId: BUDI.id,
          scenarios: [{ id: firstScenario.id, title: firstScenario.title }],
          assignedAt: "2026-12-24T03:00:00.000Z",
        },
      ];
      const sent: unknown[] = [];
      await page.route(`${API}/ketik`, async (route) => {
        if (route.request().method() === "PUT") {
          sent.push(route.request().postDataJSON());
          await route.fulfill({ json: { success: true, data: null } });
        } else await route.fulfill({ json: { success: true, data: rows } });
      });
      await page.route(`${API}/ketik/remove`, async (route) => {
        sent.push(route.request().postDataJSON());
        rows = [];
        await route.fulfill({ json: { success: true, data: null } });
      });

      await page
        .getByRole("button", { name: "Penugasan", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Penugasan KETIK" });
      const people = dialog.getByRole("list", { name: "Peserta" });
      const scenarios = dialog.getByRole("list", { name: "Skenario" });
      await expect(people.getByRole("listitem")).toHaveCount(2);
      await expect(people.getByRole("listitem").nth(1)).toContainText(
        "Belum ada",
      );

      // Satu peserta yang sudah ditugaskan: skenarionya langsung tercentang.
      await people.getByRole("checkbox", { name: /Budi Santoso/ }).check();
      await expect(
        scenarios.getByRole("checkbox", { name: firstScenario.title }),
      ).toBeChecked();
      await people.getByRole("checkbox", { name: /Siti Aminah/ }).check();
      await scenarios
        .getByRole("checkbox", { name: secondScenario.title })
        .check();
      await noSideScroll(page);
      if (await page.evaluate(() => matchMedia("(any-pointer: coarse)").matches))
        // Di bawah 16px iPhone memperbesar halaman saat isian diketuk.
        await expect(
          dialog.getByRole("searchbox", { name: "Cari peserta" }),
        ).toHaveCSS("font-size", "16px");
      await page.screenshot({ path: info.outputPath("penugasan.png") });
      await dialog
        .getByRole("button", { name: "Tugaskan ke 2 peserta" })
        .click();
      await expect(dialog.getByRole("status")).toHaveText(
        "Penugasan tersimpan.",
      );
      expect(sent).toEqual([
        {
          participantIds: [BUDI.id, SITI.id],
          scenarioIds: [firstScenario.id, secondScenario.id],
        },
      ]);

      // Siti belum punya penugasan, jadi hanya Budi yang disebut terdampak.
      const confirm = page.getByRole("dialog", {
        name: "Lepas penugasan 1 peserta?",
      });
      await dialog.getByRole("button", { name: "Lepas penugasan" }).click();
      await expect(confirm).toBeVisible();
      await page.screenshot({ path: info.outputPath("lepas.png") });
      await confirm.getByRole("button", { name: "Batal" }).click();
      await expect(confirm).toBeHidden();
      expect(sent).toHaveLength(1);

      await people.getByRole("checkbox", { name: /Siti Aminah/ }).uncheck();
      await dialog.getByRole("button", { name: "Lepas penugasan" }).click();
      await confirm.getByRole("button", { name: "Lepas penugasan" }).click();
      await expect(dialog.getByRole("status")).toHaveText("Penugasan dilepas.");
      expect(sent[1]).toEqual({ participantIds: [BUDI.id] });
      await expect(people.getByRole("listitem").first()).toContainText(
        "Belum ada",
      );

      // Penugasan ke akun user yang lama tetap bisa dibuka.
      await expect(
        dialog.getByRole("button", { name: "Ke akun user" }),
      ).toBeEnabled();
      expectHermetic(audit);
    },
  );

  test("dialog Penugasan yang gagal dimuat bisa dicoba lagi", async ({
    page,
  }) => {
    await openHermeticShell(page, {
      path: "/ketik",
      apiMocks: [...ketikMocks],
    });
    let healthy = false;
    await page.route(`${API}/participants`, (route) =>
      healthy
        ? route.fulfill({ json: { success: true, data: [BUDI] } })
        : route.fulfill({
            status: 500,
            json: {
              success: false,
              error: { code: "X", message: "Penugasan belum bisa dimuat." },
            },
          }),
    );
    await page.getByRole("button", { name: "Penugasan", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Penugasan KETIK" });
    await expect(dialog.getByRole("alert")).toContainText(
      "Penugasan belum bisa dimuat.",
    );
    healthy = true;
    await dialog.getByRole("button", { name: "Coba lagi" }).click();
    await expect(
      dialog.getByRole("checkbox", { name: /Budi Santoso/ }),
    ).toBeVisible();
  });

  test(
    "pemilih peserta memberi tahu skenario sudah siap tanpa judulnya",
    { tag: "@hp" },
    async ({ page }, info) => {
      const audit = await openHermeticShell(page, {
        path: "/ketik",
        apiMocks: [assignedStatus(true), pickerOptions, ...ketikMocks],
      });
      await page
        .getByRole("button", { name: /^Mulai simulasi/ })
        .first()
        .click();
      const picker = await pickBudi(page);
      await expect(
        picker.getByText("Skenario sudah disiapkan trainer"),
      ).toBeVisible();
      await expect(picker.getByText(firstScenario.title)).toHaveCount(0);
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("pemilih.png") });
      expectHermetic(audit);
    },
  );

  test("agen tertaut bisa mulai KETIK dari penugasan pesertanya", async ({
    page,
  }) => {
    const noAccountAssignment: ApiMock = {
      method: "GET",
      path: "/api/v1/ketik/assignments/self",
      body: {
        success: true,
        data: { assignment: null, recipientSettingsVersion: "a" },
      },
    };
    await openHermeticShell(page, {
      path: "/ketik",
      auth: { role: "agent" },
      apiMocks: [assignedStatus(false), noAccountAssignment, ...ketikMocks],
    });
    const start = page.getByRole("button", { name: /^Mulai simulasi/ }).first();
    await expect(page.getByText(/^Belum ada penugasan\./)).toBeVisible();
    await expect(start).toBeDisabled();

    await page.unrouteAll({ behavior: "ignoreErrors" });
    const audit = await openHermeticShell(page, {
      path: "/ketik",
      auth: { role: "agent" },
      apiMocks: [assignedStatus(true), noAccountAssignment, ...ketikMocks],
    });
    await expect(page.getByText(/^Skenario sudah ditugaskan\./)).toBeVisible();
    await expect(start).toBeEnabled();
    expectHermetic(audit);
  });

  test("panggilan Telefun memakai skenario yang ditugaskan, dan tidak dimulai bila penugasan gagal diperiksa", async ({
    page,
  }) => {
    await openHermeticShell(page, {
      path: "/telefun",
      auth: { role: "agent" },
      waitForUrl: /\/telefun/,
      apiMocks: telefunMocks([]),
    });
    let healthy = false;
    await page.route(`${API}/telefun/configuration`, (route) =>
      healthy
        ? route.fulfill({
            json: {
              success: true,
              data: {
                scenarios: [
                  {
                    id: "tugas-1",
                    title: "Skenario Titipan Trainer",
                    instruction: "Tanya status SLIK.",
                    isActive: true,
                    category: "SLIK",
                  },
                ],
                consumerTypes: [
                  {
                    id: "sabar",
                    name: "Sabar Titipan",
                    gender: "female",
                    description: "Tenang.",
                  },
                ],
                preferredConsumerTypeId: "sabar",
                maxCallDuration: 7,
                responsePacingMode: "realistic",
                telefunModelId: "gemini-3.1-flash-live-preview",
              },
            },
          })
        : route.fulfill({
            status: 500,
            json: { success: false, error: { code: "X", message: "gagal" } },
          }),
    );
    const created: Record<string, unknown>[] = [];
    await page.route("**/api/v1/telefun/sessions", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      created.push(route.request().postDataJSON());
      // Cukup permintaannya; panggilan suara diuji di telefun-call.spec.ts.
      await route.fulfill({
        status: 500,
        json: { success: false, error: { code: "X", message: "stop" } },
      });
    });
    const start = page.getByRole("button", { name: /^Mulai simulasi/ });
    await start.click();
    await expect(
      page.getByText(/Penugasan belum bisa diperiksa, jadi panggilan belum/),
    ).toBeVisible();
    expect(created).toEqual([]);

    healthy = true;
    await start.click();
    await expect.poll(() => created.length).toBe(1);
    expect(created[0]).toMatchObject({
      scenario_title: "Skenario Titipan Trainer",
      persona_config: { consumerType: "Sabar Titipan" },
      configured_duration: 420,
      simulationSubject: { type: "self" },
    });
  });

  test("trainer menugaskan skenario Telefun beserta pengaturannya", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/telefun",
      waitForUrl: /\/telefun/,
      apiMocks: [participants, ...telefunMocks([])],
    });
    let body: Record<string, any> | null = null;
    await page.route(`${API}/telefun`, async (route) => {
      if (route.request().method() === "PUT") {
        body = route.request().postDataJSON();
        await route.fulfill({ json: { success: true, data: null } });
      } else await route.fulfill({ json: { success: true, data: [] } });
    });
    await page.getByRole("button", { name: "Penugasan", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Penugasan Telefun" });
    await dialog.getByRole("checkbox", { name: /Siti Aminah/ }).check();
    await dialog
      .getByRole("list", { name: "Skenario" })
      .getByRole("checkbox")
      .first()
      .check();
    await dialog.getByRole("button", { name: "Tugaskan ke 1 peserta" }).click();
    await expect(dialog.getByRole("status")).toHaveText("Penugasan tersimpan.");
    expect(body!.participantIds).toEqual([SITI.id]);
    expect(body!.configuration.scenarios).toHaveLength(1);
    expect(body!.configuration.scenarios[0].isActive).toBe(true);
    expect(body!.configuration).not.toHaveProperty("identitySettings");
    expectHermetic(audit);
  });

  test(
    "peserta PDKT hanya membuka emailnya; email lain terkunci",
    { tag: "@hp" },
    async ({ page }, info) => {
      const mine = mailboxItem("mail-budi", "open");
      const audit = await openHermeticShell(page, {
        path: "/pdkt",
        apiMocks: [
          pickerOptions,
          {
            method: "GET",
            path: "/api/v1/pdkt/mailbox/locked",
            body: {
              success: true,
              data: [
                { id: "mail-siti", participantName: SITI.nama },
                { id: "mail-lama", participantName: null },
              ],
            },
          },
          ...pdktMocks([], [mine]),
        ],
      });
      await page
        .getByRole("button", { name: /^Mulai simulasi/ })
        .first()
        .click();
      const picker = await pickBudi(page);
      await expect(
        picker.getByText("Hanya email Anda yang terbuka"),
      ).toBeVisible();
      await picker.getByRole("button", { name: "Mulai", exact: true }).click();

      const inbox = page.getByRole("complementary", { name: "Kotak masuk" });
      const locked = inbox.getByRole("region", { name: "Bukan untuk Anda" });
      await expect(locked).toContainText(`Email untuk ${SITI.nama}`);
      await expect(locked).toContainText("Email tanpa peserta");
      await expect(locked.getByRole("button")).toHaveCount(0);
      await expect(locked.getByRole("link")).toHaveCount(0);
      expect(audit.mockedApi).toContain(
        `GET /api/v1/pdkt/mailbox?peserta=${BUDI.id}`,
      );
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("kotak-masuk.png") });

      await inbox.getByRole("button", { name: /Transaksi gagal/ }).click();
      await expect
        .poll(() => audit.mockedApi)
        .toContain(`GET /api/v1/pdkt/mailbox/mail-budi?peserta=${BUDI.id}`);
      if (info.project.name === "hp") await page.goBack();

      await expect(page.getByText(/^Peserta: Budi Santoso/)).toBeVisible();
      await page.getByRole("button", { name: "Ganti peserta" }).click();
      const again = page.getByRole("dialog", { name: "Mulai Simulasi" });
      await again.getByRole("button", { name: "Mulai", exact: true }).click();
      await expect(page.getByText(/^Peserta: Diri sendiri/)).toBeVisible();
      await expect(locked).toHaveCount(0);
      expectHermetic(audit);
    },
  );

  test(
    "trainer membuat satu email PDKT untuk beberapa peserta",
    { tag: "@hp" },
    async ({ page }, info) => {
      const audit = await openHermeticShell(page, {
        path: "/pdkt?ruang=1",
        waitForUrl: /\/pdkt/,
        apiMocks: [participants, ...pdktCreateMocks()],
      });
      let body: Record<string, any> | null = null;
      await page.route("**/api/v1/pdkt/session/create", async (route) => {
        body = route.request().postDataJSON();
        await route.fulfill({
          json: {
            success: true,
            data: { id: "baru", createdCount: 1, failedNames: [SITI.nama] },
          },
        });
      });
      await page
        .getByRole("button", { name: "Email baru", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Buat email baru" });
      await dialog.getByRole("checkbox", { name: /Budi Santoso/ }).check();
      await dialog.getByRole("checkbox", { name: /Siti Aminah/ }).check();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("email-baru.png") });
      await dialog
        .getByRole("button", { name: "Buat untuk 2 peserta" })
        .click();
      await expect(
        page.getByText(`1 email dibuat. Belum berhasil untuk ${SITI.nama}.`),
      ).toBeVisible();
      expect(body!.participantIds).toEqual([BUDI.id, SITI.id]);
      expect(body).not.toHaveProperty("simulationSubject");
      expectHermetic(audit);
    },
  );

  test(
    "trainer membuat email PDKT dari menu Penugasan tanpa memulai simulasi",
    { tag: "@hp" },
    async ({ page }, info) => {
      const audit = await openHermeticShell(page, {
        path: "/pdkt",
        apiMocks: [participants, ...pdktCreateMocks()],
      });
      // Email yang sudah dibalas tidak ikut dihitung.
      let mailbox = [
        mailFor("a", BUDI),
        mailFor("b", BUDI),
        mailFor("c", SITI, "replied"),
      ];
      await page.route("**/api/v1/pdkt/mailbox", (route) =>
        route.fulfill({
          json: { success: true, data: mailbox.map(({ list }) => list) },
        }),
      );
      let body: Record<string, any> | null = null;
      await page.route("**/api/v1/pdkt/session/create", async (route) => {
        body = route.request().postDataJSON();
        mailbox = [...mailbox, mailFor("d", BUDI), mailFor("e", SITI)];
        await route.fulfill({
          json: {
            success: true,
            data: { id: "d", createdCount: 2, failedNames: [] },
          },
        });
      });

      const dialog = await openPdktAssignment(page);
      const people = dialog.getByRole("list", { name: "Peserta" });
      const budi = people.getByRole("listitem").filter({ hasText: BUDI.nama });
      const siti = people.getByRole("listitem").filter({ hasText: SITI.nama });
      await expect(budi).toContainText("2 belum dibalas");
      await expect(siti).toContainText("Belum ada");
      await expect(
        dialog.getByRole("button", { name: "Buat email", exact: true }),
      ).toBeDisabled();

      await budi.getByRole("checkbox").check();
      await siti.getByRole("checkbox").check();
      // Satu skenario sekali buat.
      await dialog.getByRole("radio", { name: OJK_SCENARIO.title }).check();
      await expect(
        dialog.getByRole("radio", { name: COMPANY_SCENARIO.title }),
      ).not.toBeChecked();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("penugasan-pdkt.png") });
      await dialog
        .getByRole("button", { name: "Buat untuk 2 peserta" })
        .click();

      await expect(dialog.getByRole("status")).toHaveText(
        "Email dibuat untuk 2 peserta.",
      );
      await expect(budi).toContainText("3 belum dibalas");
      await expect(siti).toContainText("1 belum dibalas");
      await expect(budi.getByRole("checkbox")).not.toBeChecked();
      expect(body!.participantIds).toEqual([BUDI.id, SITI.id]);
      expect(body!.scenarioId).toBe(OJK_SCENARIO.id);
      await page.screenshot({ path: info.outputPath("pdkt-dibuat.png") });
      await dialog.getByRole("button", { name: "Tutup" }).click();
      await expect(dialog).toBeHidden();
      await expect(page).toHaveURL(/\/pdkt$/);
      expectHermetic(audit);
    },
  );

  test("email PDKT yang gagal tersimpan bisa disimpan lagi tanpa dibuat ulang", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      apiMocks: [participants, ...pdktCreateMocks()],
    });
    const creates: Record<string, any>[] = [];
    await page.route("**/api/v1/pdkt/session/create", async (route) => {
      creates.push(route.request().postDataJSON());
      await route.fulfill({
        status: 503,
        json: {
          success: false,
          error: {
            code: "SERVICE_UNAVAILABLE",
            message: "raw database error",
            details: {
              retryable: true,
              retryDraft: {
                token: "draf-1",
                inbound_email: mailFor("a", BUDI).detail.inbound_email,
              },
            },
          },
        },
      });
    });
    const saves: unknown[] = [];
    await page.route("**/api/v1/pdkt/mailbox/batch", async (route) => {
      saves.push(route.request().postDataJSON());
      await route.fulfill({ json: { success: true, data: "a" } });
    });

    const dialog = await openPdktAssignment(page);
    const budi = dialog.getByRole("checkbox", { name: /Budi Santoso/ });
    await budi.check();
    await dialog.getByRole("button", { name: "Buat untuk 1 peserta" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "Email sudah dibuat, tetapi belum tersimpan. Pilih Simpan lagi.",
    );
    await expect(budi).toBeDisabled();
    await dialog.getByRole("button", { name: "Simpan lagi" }).click();
    await expect(dialog.getByRole("status")).toHaveText(
      "Email dibuat untuk 1 peserta.",
    );
    expect(creates).toHaveLength(1);
    expect(creates[0].simulationSubject).toEqual({
      type: "participant",
      participantId: BUDI.id,
    });
    expect(saves).toEqual([{ mailboxDraftToken: "draf-1" }]);
    expectHermetic(audit);
  });

  test("agen tidak melihat menu Penugasan di PDKT", async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      auth: { role: "agent" },
      apiMocks: pdktCreateMocks(),
    });
    await expect(
      page.getByRole("button", { name: "Pengaturan", exact: true }),
    ).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Penugasan", exact: true }),
    ).toHaveCount(0);
    expectHermetic(audit);
  });

  test(
    "akun pemantau membaca email peserta tanpa tombol balas",
    { tag: "@hp" },
    async ({ page }, info) => {
      const watched = mailboxItem("mail-siti", "open", {
        permissions: { can_delete: false, can_reply: false },
        simulationSubject: {
          type: "participant",
          participantId: SITI.id,
          displayName: SITI.nama,
          batchName: SITI.batch_name,
          team: SITI.tim,
        },
      });
      const audit = await openHermeticShell(page, {
        path: "/pdkt?ruang=1&email=mail-siti",
        auth: { role: "agent" },
        apiMocks: pdktMocks([], [watched]),
      });
      const pane = page.getByRole("region", { name: "Detail email" });
      const inbox = page.getByRole("complementary", { name: "Kotak masuk" });
      await expect(pane.or(inbox).first()).toBeVisible({ timeout: 20000 });
      if (!(await pane.isVisible()))
        await inbox.getByRole("button", { name: /Transaksi gagal/ }).click();
      await expect(pane).toContainText("Saldo terpotong");
      await expect(pane).toContainText(
        `Email ini untuk ${SITI.nama}. Akun Anda hanya bisa membacanya.`,
      );
      await expect(
        pane.getByRole("button", { name: /Tulis balasan|Tanggapi|Hapus/ }),
      ).toHaveCount(0);
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("pantau.png") });
      expectHermetic(audit);
    },
  );

  test(
    "trainer memberi dan mencabut izin pantau di halaman pengguna",
    { tag: "@hp" },
    async ({ page }, info) => {
      const userId = "33333333-3333-4333-8333-333333333333";
      const audit = await openHermeticShell(page, {
        path: `/dashboard/users/${userId}`,
      });
      let monitor = false;
      const sent: unknown[] = [];
      const users = `**/api/v1/admin/users/${userId}`;
      await page.route(users, (route) =>
        route.fulfill({
          json: {
            success: true,
            data: {
              user: {
                id: userId,
                email: "qa@local.test",
                full_name: "Tim QA",
                role: "agent",
                status: "active",
                is_deleted: false,
                created_at: "2026-09-01T03:00:00.000Z",
                active_until: null,
                last_sign_in_at: null,
              },
              peserta: null,
              ketik_assignment: null,
              leader_access: [],
              pdkt_monitor: monitor,
              history: [],
              practice_limits: [],
            },
          },
        }),
      );
      await page.route(`${users}/pdkt-monitor`, async (route) => {
        const body = route.request().postDataJSON();
        sent.push(body);
        monitor = body.enabled;
        await route.fulfill({ json: { success: true, data: null } });
      });
      await page.reload();

      const panel = page.getByRole("region", { name: "Pantau email PDKT" });
      await panel.getByRole("button", { name: "Izinkan" }).click();
      await expect(panel).toContainText("bisa membaca semua email PDKT");
      await panel.scrollIntoViewIfNeeded();
      await noSideScroll(page);
      await page.screenshot({ path: info.outputPath("izin-pantau.png") });
      await panel.getByRole("button", { name: "Cabut izin" }).click();
      await expect(
        panel.getByRole("button", { name: "Izinkan" }),
      ).toBeVisible();
      expect(sent).toEqual([{ enabled: true }, { enabled: false }]);
      expectHermetic(audit);
    },
  );
});
