import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import {
  ANNOTATED_ROW,
  FAILED_ROW,
  PENDING_ROW,
  REVIEWED_ROW,
  recordingMock,
  serveRecording,
  telefunMocks,
  type TelefunRow,
} from "./helpers/telefunFixtures";
import {
  capturePrintedReview,
  finishPrint,
  printCalls,
  squash,
  stubPrint,
} from "./helpers/reviewPrint";

const id = REVIEWED_ROW.id;
const annotatedRow = {
  ...ANNOTATED_ROW,
  messages: (
    ANNOTATED_ROW.messages as Array<{
      speaker: string;
      text: string;
      startMs: number;
    }>
  ).map((entry, index) =>
    index === 0 ? { ...entry, text: `${entry.text}\nMohon bantu 😀` } : entry,
  ),
  simulationSubject: {
    type: "participant",
    participantId: "33000000-0000-4000-8000-000000000001",
    displayName: "Sinta Maharani",
    batchName: "Batch 7",
    team: "Tim B",
  },
};
const notes: ApiMock[] = [
  {
    method: "GET",
    path: `/api/v1/telefun/annotations/${id}`,
    body: {
      success: true,
      data: [
        {
          id: "n1",
          session_id: id,
          user_id: "user-1",
          timestamp_ms: 36000,
          category: "improvement_area",
          moment: "long_pause",
          text: "Catatan trainer: ganti eee dengan jeda.",
          is_manual: true,
          created_at: REVIEWED_ROW.created_at,
        },
      ],
    },
  },
  {
    method: "GET",
    path: `/api/v1/telefun/coaching-summary/${id}`,
    body: {
      success: true,
      data: {
        id: "s1",
        session_id: id,
        user_id: "user-1",
        recommendations: [{ text: "Latihan memberi estimasi.", priority: 5 }],
        generated_at: REVIEWED_ROW.created_at,
      },
    },
  },
];
async function open(
  page: Page,
  row: TelefunRow = annotatedRow,
  extra: ApiMock[] = notes,
) {
  return openHermeticShell(page, {
    path: `/telefun?sesi=${row.id}&tahap=telaah`,
    waitForUrl: /\/telefun/,
    apiMocks: [
      ...telefunMocks([row]),
      recordingMock(row.id),
      {
        method: "GET",
        path: `/api/v1/telefun/history/${row.id}`,
        body: { success: true, data: row },
      },
      ...extra,
    ],
    beforeNavigate: (p) => serveRecording(p),
  });
}
async function printReview(page: Page) {
  const result = page.getByRole("region", { name: "Hasil telaah" });
  await expect(result.getByTestId("telefun-voice-score")).toHaveText("7,6", {
    timeout: 20_000,
  });
  const button = page.getByRole("button", { name: "Unduh PDF" });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await button.boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await stubPrint(page);
  await button.click();
  await expect.poll(async () => (await printCalls(page)).length).toBe(1);
  return { result, call: (await printCalls(page))[0] };
}
test.beforeAll(async () => {
  await assertLocalDevOnlyTargetAt(APP_ORIGIN);
});
test("PDF Telefun mencetak tampilan telaah, catatan trainer, dan transkrip lengkap", async ({
  page,
}) => {
  const audit = await open(page);
  expect(audit.mockedApi.some((x) => x.includes("/telefun/annotations/"))).toBe(
    false,
  );
  // Read the title once the review has loaded and set it, not mid-route.
  await expect(
    page
      .getByRole("region", { name: "Hasil telaah" })
      .getByTestId("telefun-voice-score"),
  ).toHaveText("7,6", { timeout: 20_000 });
  const title = await page.title();
  const { call } = await printReview(page);
  expect(call).toEqual({
    title: `telefun_telaah_${id}`,
    rooted: true,
    dark: false,
  });
  // Catatan trainer dimuat dulu supaya ikut tercetak.
  expect(audit.mockedApi.some((x) => x.includes("/telefun/annotations/"))).toBe(
    true,
  );
  const { pages, text } = await capturePrintedReview(page, "telefun-telaah");
  expect(pages.length).toBeGreaterThanOrEqual(2);
  const printed = squash(text);
  for (const part of [
    "Telaah Telefun",
    "Sinta Maharani",
    "Batch 7",
    "7,6",
    "Perbaiki dulu",
    "Pertanyaan konsumen",
    "Sudah baik",
    "Catatan trainer",
    "Catatan trainer: ganti eee dengan jeda.",
    "Latihan memberi estimasi.",
    "Kecepatan bicara",
    "klaim asuransi saya ditolak",
    "Terus saya harus ngapain sekarang?",
  ])
    expect(printed).toContain(squash(part));
  for (const chrome of [
    "Latihan lagi",
    "Sembunyikan telaah",
    "Unduh transkrip",
    "Tambah catatan",
    "Telaah ulang",
  ])
    expect(printed).not.toContain(squash(chrome));
  await finishPrint(page);
  expect(await page.title()).toBe(title);
  expectHermetic(audit);
});
test("telaah yang disembunyikan tetap tercetak", async ({ page }) => {
  const audit = await open(page);
  await expect(page.getByTestId("telefun-voice-score")).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Sembunyikan telaah" }).click();
  await stubPrint(page);
  await page.getByRole("button", { name: "Unduh PDF" }).click();
  await expect.poll(async () => (await printCalls(page)).length).toBe(1);
  const { text } = await capturePrintedReview(page, "telefun-tersembunyi");
  expect(squash(text)).toContain(
    squash("Catatan trainer: ganti eee dengan jeda."),
  );
  await finishPrint(page);
  expectHermetic(audit);
});
test("telaah lama tanpa anotasi tetap menyajikan penjelasan jujur", async ({
  page,
}) => {
  const audit = await open(page, REVIEWED_ROW);
  await printReview(page);
  const { text } = await capturePrintedReview(page, "telefun-lama");
  expect(squash(text)).toContain(squash("Belum tersedia"));
  await finishPrint(page);
  expectHermetic(audit);
});
for (const row of [
  PENDING_ROW,
  { ...PENDING_ROW, scoring_status: "processing" as const },
  FAILED_ROW,
])
  test(`status ${row.scoring_status} tidak bisa diunduh`, async ({ page }) => {
    const audit = await open(page, row, []);
    const result = page.getByRole("region", { name: "Hasil telaah" });
    await expect(result).toBeVisible();
    await expect(
      result.getByText(
        row.scoring_status === "pending"
          ? "Menunggu analisis"
          : row.scoring_status === "processing"
            ? "Sedang dianalisis"
            : "Analisis belum berhasil",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 20_000 });
    await expect(result).not.toContainText("Skor suara");
    const button = page.getByRole("button", { name: "Unduh PDF" });
    if (await button.count()) await expect(button).toBeDisabled();
    expectHermetic(audit);
  });
test("gagal memuat catatan membatalkan cetak dan tombol pulih", async ({
  page,
}) => {
  const failing = notes.map((n, i) =>
    i === 0
      ? {
          ...n,
          status: 500,
          body: { success: false, error: { message: "sentinel" } },
        }
      : n,
  );
  const audit = await open(page, ANNOTATED_ROW, failing);
  await expect(page.getByTestId("telefun-voice-score")).toBeVisible({
    timeout: 20_000,
  });
  await stubPrint(page);
  const button = page.getByRole("button", { name: "Unduh PDF" });
  await button.click();
  await expect(
    page.getByText("Catatan trainer belum bisa dimuat. Coba lagi."),
  ).toBeVisible();
  await expect(button).toBeEnabled();
  expect(await printCalls(page)).toEqual([]);
  expectHermetic(audit);
});

test("panggilan lama yang hanya memiliki skor tetap dapat dicetak secara jujur", async ({
  page,
}) => {
  const audit = await open(page, { ...REVIEWED_ROW, voice_assessment: null });
  await printReview(page);
  const { text } = await capturePrintedReview(page, "telefun-skor-saja");
  expect(squash(text)).toContain(
    squash("Rincian per aspek tidak tersimpan untuk panggilan lama ini."),
  );
  await finishPrint(page);
  expectHermetic(audit);
});

test("cetak dibatalkan bila telaah ulang dimulai saat catatan dimuat", async ({
  page,
}) => {
  const audit = await open(page);
  await expect(page.getByTestId("telefun-voice-score")).toBeVisible({
    timeout: 20_000,
  });
  let releaseNotes: (() => void) | undefined;
  let releaseRerun: (() => void) | undefined;
  let noteRequested = false;
  await page.route(`**/api/v1/telefun/annotations/${id}`, async (route) => {
    noteRequested = true;
    await new Promise<void>((resolve) => {
      releaseNotes = resolve;
    });
    await route.fallback();
  });
  await page.route(`**/api/v1/telefun/score/${id}/rerun`, async (route) => {
    await new Promise<void>((resolve) => {
      releaseRerun = resolve;
    });
    await route.fulfill({ status: 500, json: { success: false } });
  });
  await stubPrint(page);
  try {
    await page.getByRole("button", { name: "Unduh PDF" }).click();
    await expect.poll(() => noteRequested).toBe(true);
    await page
      .getByRole("region", { name: "Hasil telaah" })
      .getByRole("button", { name: "Telaah ulang" })
      .click();
    await page
      .getByRole("dialog", { name: "Telaah ulang panggilan ini?" })
      .getByRole("button", { name: "Telaah ulang" })
      .click();
    await expect(
      page.getByRole("status", { name: "Telaah ulang berjalan" }),
    ).toBeVisible();
    releaseNotes?.();
    await expect(
      page.getByText("Catatan trainer: ganti eee dengan jeda."),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Unduh PDF" }),
    ).toBeDisabled();
    expect(await printCalls(page)).toEqual([]);
    expectHermetic(audit);
  } finally {
    releaseNotes?.();
    releaseRerun?.();
  }
});
