import { expect, test } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { AI_TASK_DEFINITIONS, TELEFUN_LIVE_MODELS } from "@trainers/types";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Halaman Monitoring -> Model `/monitoring/model`.
 * Memverifikasi:
 * 1. Trainer melihat tab Model, daftar tugas sistem beserta model yang aktif.
 * 2. Mengubah model untuk tugas (contoh: Prediksi Dashboard SIDAK ke Gemini 3.5 Flash Lite).
 * 3. Memverifikasi badge kustom dan riwayat perubahan.
 * 4. Mengembalikan model ke bawaan sistem (revert).
 */

const INITIAL_MODELS = [
  {
    task: "ketik_review",
    label: "Review KETIK (Utama)",
    description: "Evaluasi coaching simulasi percakapan teks KETIK.",
    modelId: "gemini-3.8-flash",
    source: "code",
    codeDefault: "gemini-3.8-flash",
    eligible: [
      { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", provider: "gemini", hasPricing: true },
      { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite", provider: "gemini", hasPricing: true },
      { id: "gemini-helium", name: "Gemini Helium", provider: "gemini", hasPricing: true },
    ],
    updatedBy: null,
    updatedAt: null,
  },
  {
    task: "sidak_forecast",
    label: "Prediksi Dashboard SIDAK",
    description: "Narasi ringkasan forecast dan insight performa SIDAK.",
    modelId: "gemini-3.8-flash",
    source: "code",
    codeDefault: "gemini-3.8-flash",
    eligible: [
      { id: "gemini-3.8-flash", name: "Gemini 3.8 Flash", provider: "gemini", hasPricing: true },
      { id: "gemini-3.5-flash-lite", name: "Gemini 3.5 Flash Lite", provider: "gemini", hasPricing: true },
      { id: "gemini-4-neon", name: "Gemini 4 Neon", provider: "gemini", hasPricing: false },
    ],
    updatedBy: null,
    updatedAt: null,
  },
];

const INITIAL_AUDIT = [
  {
    id: "a1",
    task: "ketik_review",
    oldModelId: null,
    newModelId: "gemini-3.8-flash",
    changedBy: null,
    changedByName: "Sistem",
    changedAt: "2026-11-01T08:00:00.000Z",
  },
];

test.beforeEach(async () => {
  await assertLocalDevOnlyTarget();
});

test("Model terbaru tampil dulu; trainer can change and revert a model policy", async ({
  page,
}) => {
  const modelsState = JSON.parse(JSON.stringify(INITIAL_MODELS));
  const auditState = JSON.parse(JSON.stringify(INITIAL_AUDIT));

  const mocks: ApiMock[] = [
    {
      path: "/api/v1/ai/monitoring/models",
      method: "GET",
      body: { success: true, data: { items: modelsState } },
    },
    {
      path: "/api/v1/ai/monitoring/models/audit",
      method: "GET",
      body: { success: true, data: { items: auditState } },
    },
    {
      path: "/api/v1/ai/monitoring/thinking",
      method: "GET",
      body: { success: true, data: { items: [], models: [] } },
    },
    {
      path: "/api/v1/ai/monitoring/thinking/audit",
      method: "GET",
      body: { success: true, data: { items: [] } },
    },
    {
      path: "/api/v1/ai/monitoring/models/sidak_forecast",
      method: "PUT",
      body: { success: true, data: null },
    },
    {
      path: "/api/v1/ai/monitoring/models/sidak_forecast",
      method: "DELETE",
      body: { success: true, data: null },
    },
  ];

  const audit = await openHermeticShell(page, {
    path: "/monitoring/model",
    apiMocks: mocks,
  });

  // Verify tab Model is active
  await expect(page.getByRole("tab", { name: "Model" })).toBeVisible();
  await expect(page.getByText("Model AI per tugas")).toBeVisible();
  await expect(page.getByText("Prediksi Dashboard SIDAK")).toBeVisible();

  // Change model for sidak_forecast
  const sidakRow = page.locator("tr", { hasText: "Prediksi Dashboard SIDAK" });
  await sidakRow.getByRole("button", { name: "Ubah" }).click();

  // Dialog should open
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.getByText("Ubah model: Prediksi Dashboard SIDAK")).toBeVisible();

  const modelChoices = page.getByRole("radiogroup", { name: "Pilih model AI" });
  await expect(modelChoices.locator("label")).toHaveText([
    "Gemini 4 Neon",
    "Gemini 3.8 Flash",
    "Gemini 3.5 Flash Lite",
  ]);
  await expect(modelChoices.getByRole("radio", { name: "Gemini 4 Neon" })).toBeDisabled();
  await expect(modelChoices.getByRole("radio", { name: "Gemini 3.8 Flash" })).toBeChecked();

  // Select Gemini 3.5 Flash Lite
  await page.locator("label", { hasText: "Gemini 3.5 Flash Lite" }).click();

  // Setup mock for updated state
  modelsState[1].modelId = "gemini-3.5-flash-lite";
  modelsState[1].source = "policy";
  modelsState[1].updatedAt = "2026-11-13T10:00:00.000Z";

  auditState.unshift({
    id: "a2",
    task: "sidak_forecast",
    oldModelId: "gemini-3.8-flash",
    newModelId: "gemini-3.5-flash-lite",
    changedBy: "trainer-1",
    changedByName: "Trainer Test",
    changedAt: "2026-11-13T10:00:00.000Z",
  });

  // Click Simpan
  await page.getByRole("button", { name: "Simpan perubahan" }).click();

  // Verify updated state in table
  await expect(page.locator("tr", { hasText: "Prediksi Dashboard SIDAK" }).getByText("Diubah 13 Nov 2026 · bawaan gemini-3.8-flash")).toBeVisible();
  // Riwayat menyebut nama tugas, bukan kodenya.
  await expect(page.getByRole("cell", { name: "sidak_forecast", exact: true })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Sumber" })).toHaveCount(0);
  await expect(page.locator("tr", { hasText: "Prediksi Dashboard SIDAK" }).getByRole("button", { name: "Pakai bawaan" })).toBeVisible();

  // Now revert back to default
  await page.locator("tr", { hasText: "Prediksi Dashboard SIDAK" }).getByRole("button", { name: "Pakai bawaan" }).click();

  // Confirm dialog
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await expect(page.getByText("Kembalikan ke bawaan sistem?")).toBeVisible();

  modelsState[1].modelId = "gemini-3.8-flash";
  modelsState[1].source = "code";
  modelsState[1].updatedAt = null;

  await page.getByRole("button", { name: "Kembalikan" }).click();

  // Verify back to default
  await expect(page.locator("tr", { hasText: "Prediksi Dashboard SIDAK" }).getByText("Bawaan sistem")).toBeVisible();

  expectHermetic(audit);
});

test("Monitoring sets thinking level for Simulasi suara Telefun", async ({
  page,
}) => {
  const item = {
    scope: "telefun_live",
    label: "Simulasi suara Telefun",
    description: "Berlaku untuk panggilan baru yang memakai Gemini 4 Live.",
    codeDefault: null,
    thinkingLevel: null as string | null,
    source: "code",
    updatedBy: null,
    updatedAt: null,
  };
  const thinkingPath = "/api/v1/ai/monitoring/thinking";
  const audit = await openHermeticShell(page, {
    path: "/monitoring/model",
    apiMocks: [
      {
        method: "GET",
        path: "/api/v1/ai/monitoring/models",
        body: { success: true, data: { items: [] } },
      },
      {
        method: "GET",
        path: "/api/v1/ai/monitoring/models/audit",
        body: { success: true, data: { items: [] } },
      },
      {
        method: "GET",
        path: thinkingPath,
        body: {
          success: true,
          data: {
            items: [item],
            models: [
              {
                id: "gemini-4-live",
                name: "Gemini 4 Live",
                realtime: true,
                supportedLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
              },
              {
                id: "gemini-3.8-flash",
                name: "Gemini 3.8 Flash",
                supportedLevels: ["LOW", "MEDIUM", "HIGH"],
              },
            ],
          },
        },
      },
      {
        method: "GET",
        path: thinkingPath + "/audit",
        body: { success: true, data: { items: [] } },
      },
      {
        method: "PUT",
        path: thinkingPath + "/telefun_live",
        body: { success: true, data: null },
      },
    ],
  });

  const row = page.getByRole("row", { name: /Simulasi suara Telefun/ });
  await row.getByRole("button", { name: "Ubah" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "High", exact: true }).check();
  await expect(
    dialog.getByText("gemini-4-live", { exact: false }),
  ).toBeVisible();
  await expect(
    dialog.getByText("gemini-3.8-flash", { exact: false }),
  ).toHaveCount(0);

  const save = page.waitForRequest(
    (request) =>
      request.method() === "PUT" &&
      new URL(request.url()).pathname === thinkingPath + "/telefun_live",
  );
  item.thinkingLevel = "HIGH";
  item.source = "policy";
  await dialog.getByRole("button", { name: "Simpan perubahan" }).click();
  expect((await save).postDataJSON()).toEqual({ thinkingLevel: "HIGH" });
  await expect(row.getByRole("cell").nth(1)).toContainText("High");
  expectHermetic(audit);
});

test(
  "Penilaian PDKT dan thinking level OpenAI tampil di layar",
  { tag: "@hp" },
  async ({ page }, testInfo) => {
    const get = (path: string, data: unknown): ApiMock => ({
      path: `/api/v1/ai/monitoring/${path}`,
      method: "GET",
      body: { success: true, data },
    });
    const audit = await openHermeticShell(page, {
      path: "/monitoring/model",
      apiMocks: [
        get("models", {
          items: [
            {
              ...INITIAL_MODELS[0],
              task: "pdkt_evaluation",
              label: AI_TASK_DEFINITIONS.pdkt_evaluation.label,
              description: AI_TASK_DEFINITIONS.pdkt_evaluation.description,
              eligible: [
                {
                  id: "gpt-6.1-terra",
                  name: "GPT 6.1 Terra",
                  provider: "openai",
                  hasPricing: true,
                },
              ],
            },
          ],
        }),
        get("models/audit", { items: [] }),
        get("thinking", {
          items: [],
          models: [
            {
              id: "gpt-6.1-terra",
              name: "GPT 6.1 Terra",
              supportedLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
            },
          ],
        }),
        get("thinking/audit", { items: [] }),
      ],
    });
    const row = page.locator("tr", { hasText: "Penilaian PDKT" });
    await expect(row).toContainText(
      "penilaian mengikuti model yang dipilih di pengaturan PDKT",
    );
    await page.getByRole("button", { name: "Tentang tingkat berpikir" }).click();
    await expect(
      page.getByText("Makin tinggi, makin teliti", { exact: false }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    const levels = page.getByText("gpt-6.1-terra: MINIMAL, LOW, MEDIUM, HIGH");
    await expect(levels).toBeHidden();
    await page.getByText("Tingkat yang didukung tiap model").click();
    await expect(levels).toBeVisible();
    // Tombol terlihat utuh tanpa menggeser tabel ke samping.
    const change = row.getByRole("button", { name: "Ubah" });
    await change.scrollIntoViewIfNeeded();
    await expect(change).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath("model.png"), fullPage: true });
    await change.click();
    await expect(page.getByRole("radio", { name: "GPT 6.1 Terra" })).toBeEnabled();
    expectHermetic(audit);
  },
);

test("trainer memilih model panggilan Telefun sebagai bawaan semua user", {
  tag: "@hp",
}, async ({ page }) => {
  const path = "/api/v1/ai/monitoring/models";
  const { label, description, codeDefault } = AI_TASK_DEFINITIONS.telefun_live;
  const audit = await openHermeticShell(page, {
    path: "/monitoring/model",
    waitForUrl: /\/monitoring\/model/,
    apiMocks: [
      {
        method: "GET",
        path,
        body: {
          success: true,
          data: {
            items: [
              {
                task: "telefun_live",
                label,
                description,
                modelId: codeDefault,
                source: "code",
                codeDefault,
                eligible: TELEFUN_LIVE_MODELS.map(({ id, name, provider }) => ({
                  id,
                  name,
                  provider,
                  hasPricing: true,
                })),
                updatedBy: null,
                updatedAt: null,
              },
            ],
          },
        },
      },
      {
        method: "GET",
        path: `${path}/audit`,
        body: { success: true, data: { items: [] } },
      },
      {
        method: "GET",
        path: "/api/v1/ai/monitoring/thinking",
        body: { success: true, data: { items: [], models: [] } },
      },
      {
        method: "GET",
        path: "/api/v1/ai/monitoring/thinking/audit",
        body: { success: true, data: { items: [] } },
      },
      {
        method: "PUT",
        path: `${path}/telefun_live`,
        body: { success: true, data: null },
      },
    ],
  });

  await page
    .getByRole("row", { name: /Panggilan Telefun/ })
    .getByRole("button", { name: "Ubah" })
    .click();
  const dialog = page.getByRole("dialog", { name: /Panggilan Telefun/ });
  await expect(
    dialog.getByText(/Menjadi model bawaan semua user/),
  ).toBeVisible();
  await dialog.getByRole("radio", { name: "Gemini 4 Live" }).check();
  const saved = page.waitForRequest((request) => request.method() === "PUT");
  await dialog.getByRole("button", { name: "Simpan perubahan" }).click();
  expect((await saved).postDataJSON()).toEqual({ modelId: "gemini-4-live" });
  await expect(dialog).toBeHidden();
  expectHermetic(audit);
});
