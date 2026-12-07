import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import {
  openHermeticShell,
  expectHermetic,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  capturePrintedReview,
  finishPrint,
  printCalls,
  squash,
  stubPrint,
} from "./helpers/reviewPrint";

const id = "33000000-0000-4000-8000-000000000001";
const date = "2026-10-20T02:00:00.000Z";
const messages = [
  {
    id: "m1",
    sender: "consumer",
    text: "Tagihan saya dobel.\nMohon cek 😀",
    timestamp: date,
  },
  {
    id: "m2",
    sender: "agent",
    text: "Baik Bu, saya cek tagihn Ibu.",
    timestamp: date,
  },
  { id: "m3", sender: "consumer", text: "Tolong cepat ya.", timestamp: date },
  { id: "sys", sender: "system", text: "Sesi berlanjut.", timestamp: date },
  {
    id: "img",
    sender: "consumer",
    text: "Bukti transaksi [SEND_IMAGE:0]",
    timestamp: date,
  },
  ...Array.from({ length: 28 }, (_, i) => ({
    id: `extra${i}`,
    sender: i % 2 ? "agent" : "consumer",
    text: `Pesan tambahan ${i} untuk lampiran percakapan.`,
    timestamp: date,
  })),
];
const session = {
  id,
  date,
  scenarioTitle: "Tagihan ganda",
  consumerName: "Bu Rina",
  transcriptProvenance: "legacy",
  reviewStatus: "completed",
  finalScore: 82,
  empathyScore: 80,
  probingScore: 64,
  resolutionScore: 78,
  typoScore: 90,
  complianceScore: 85,
  previousFinalScore: 76,
  simulationSubject: {
    type: "participant",
    participantId: "p1",
    displayName: "Andi Peserta",
    batchName: "Batch 12",
    team: "Tim Alpha",
  },
  messages,
  attachments: [{ index: 0, src: "/sample.png", alt: "Bukti tagihan" }],
};
const scores = {
  final: 82,
  empathy: 80,
  probing: 64,
  resolution: 78,
  typo: 90,
  compliance: 85,
};
const education = {
  caseCore: "Tagihan tertagih dua kali.",
  dimensionGuidance: [
    {
      key: "probing",
      label: "Probing",
      score: 64,
      verdict: "Cukup",
      priorityRank: 1,
      source: "transcript",
      evidence: [{ messageId: "m2", quote: "saya cek" }],
      diagnosis: "Kurang menggali.",
      howToFix: "Tanyakan rincian.",
      exampleRewrite: "Kapan transaksi?",
    },
    {
      key: "typo",
      label: "Ejaan",
      score: 90,
      verdict: "Baik",
      priorityRank: 2,
      source: "transcript",
      evidence: [{ messageId: "m2", quote: "Baik Bu" }],
      diagnosis: "Ejaan rapi di hampir semua pesan.",
      howToFix: "Pertahankan.",
      exampleRewrite: null,
    },
  ],
  overallNextSteps: ["Konfirmasi data sebelum solusi."],
  typosEnriched: [
    {
      messageId: "m2",
      originalWord: "tagihn",
      correctedWord: "tagihan",
      severity: "minor",
      whyWrong: "Huruf a tertinggal.",
    },
  ],
  consumerPoints: [
    {
      messageId: "m1",
      quote: "Tagihan saya dobel",
      summary: "Tagihan ganda",
      status: "partial",
      reason: "Belum menjelaskan penyebab.",
      answerMessageId: "m2",
      answerQuote: "saya cek tagihn Ibu",
    },
    {
      messageId: "m3",
      quote: "Tolong cepat ya",
      summary: "Penanganan cepat",
      status: "unanswered",
      reason: "Tidak ada estimasi.",
      answerMessageId: null,
      answerQuote: null,
    },
  ],
  agentNotes: [
    {
      messageId: "m2",
      quote: "saya cek tagihn Ibu",
      dimension: "resolution",
      verdict: "fix",
      note: "Belum ada estimasi.",
      example: "Saya kabari dalam 10 menit.",
    },
    {
      messageId: "m2",
      quote: "saya cek",
      dimension: "probing",
      verdict: "fix",
      note: "Belum menggali.",
      example: "Kapan transaksi terjadi?",
    },
    {
      messageId: "m2",
      quote: "Baik Bu",
      dimension: "empathy",
      verdict: "good",
      note: "Sapaan sopan.",
      example: null,
    },
  ],
  verification: {
    status: "unconfirmed",
    missedBeforeMessageId: "m2",
    fields: [
      {
        field: "email",
        value: "a@gnail.com",
        reason: "Domain mirip gmail.com",
        status: "unconfirmed",
        agentMessageId: "m2",
        agentQuote: "saya cek",
      },
    ],
  },
};
function mocks(
  status = "completed",
  legacy = false,
  participantName = "Andi Peserta",
): ApiMock[] {
  const detail = {
    sessionId: id,
    scores,
    typos: [
      {
        id: "t1",
        sessionId: id,
        messageId: "m2",
        originalWord: "tagihn",
        correctedWord: "tagihan",
        severity: "minor",
      },
    ],
    review: {
      id: "r1",
      sessionId: id,
      aiSummary: "Agen empatik, verifikasi terlambat.",
      strengths: ["Menyapa dengan nama"],
      weaknesses: ["Verifikasi terlambat"],
      coachingFocus: ["Verifikasi identitas di awal"],
      createdAt: date,
      education: legacy ? { dimensionGuidance: [] } : education,
    },
  };
  return [
    {
      method: "GET",
      path: "/api/v1/ketik/settings",
      body: { success: true, data: DEFAULT_KETIK_SETTINGS },
    },
    {
      method: "GET",
      path: "/api/v1/ketik/assignments/self",
      body: {
        success: true,
        data: { assignment: null, recipientSettingsVersion: "absent" },
      },
    },
    {
      method: "GET",
      path: "/api/v1/ketik/history/summary",
      body: {
        success: true,
        data: {
          sessionsThisMonth: 1,
          reviewing: 0,
          average: null,
          focus: null,
          aspects: [],
          recent: [],
          followUps: [],
        },
      },
    },
    {
      method: "GET",
      path: `/api/v1/ketik/history/${id}`,
      body: {
        success: true,
        data: {
          ...session,
          simulationSubject: {
            ...session.simulationSubject,
            displayName: participantName,
          },
          reviewStatus: status === "failed-kept" ? "completed" : status,
        },
      },
    },
    {
      method: "GET",
      path: `/api/v1/ketik/review/${id}`,
      body: { success: true, data: detail },
    },
    {
      method: "GET",
      path: `/api/v1/ketik/review/status/${id}`,
      body: {
        success: true,
        data: {
          status: status === "failed-kept" ? "failed" : status,
          resultReady: status === "completed" || status === "failed-kept",
          scores:
            status === "completed" || status === "failed-kept" ? scores : null,
          previousKept: status === "failed-kept",
        },
      },
    },
  ];
}
async function open(
  page: Page,
  status = "completed",
  legacy = false,
  participantName = "Andi Peserta",
) {
  return openHermeticShell(page, {
    path: `/ketik?sesi=${id}&tahap=telaah`,
    auth: { role: "agent" },
    apiMocks: mocks(status, legacy, participantName),
  });
}
async function printReview(page: Page) {
  const result = page.getByRole("region", { name: "Hasil telaah" });
  await expect(result.getByTestId("ketik-final-score")).toHaveText("82", {
    timeout: 20_000,
  });
  const button = page.getByRole("button", { name: "Unduh PDF" });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(44);
    expect(box?.width).toBeGreaterThanOrEqual(44);
  }
  await stubPrint(page);
  await button.click();
  await expect.poll(async () => (await printCalls(page)).length).toBe(1);
  return { result, call: (await printCalls(page))[0] };
}
test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});
test("PDF sesi mencetak tampilan telaah dan percakapan seperti di aplikasi", async ({
  page,
}) => {
  const audit = await open(page);
  // Bagian alasan skor yang tertutup tetap harus ikut tercetak.
  await expect(
    page.locator("details", { hasText: "Ejaan rapi di hampir semua pesan." }),
  ).not.toHaveAttribute("open", "");
  const title = await page.title();
  const { call, result } = await printReview(page);
  expect(call).toEqual({
    title: `ketik_telaah_${id}`,
    rooted: true,
    dark: false,
  });
  const { pages, text } = await capturePrintedReview(page, "ketik-telaah");
  expect(pages.length).toBeGreaterThanOrEqual(2);
  const printed = squash(text);
  for (const value of [
    "Andi Peserta",
    "Tagihan ganda",
    "Agen empatik, verifikasi terlambat.",
    "Perbaiki dulu",
    "Pertanyaan konsumen",
    "Verifikasi data",
    "Sudah baik",
    "Langkah berikutnya",
    "Konfirmasi data sebelum solusi.",
    "Ejaan rapi di hampir semua pesan.",
    "Percakapan",
    "Tagihan saya dobel.",
    "Baik Bu, saya cek tagihn Ibu.",
    "Pesan tambahan 27 untuk lampiran percakapan.",
  ])
    expect(printed).toContain(squash(value));
  // Kontrol aplikasi tidak ikut tercetak.
  for (const chrome of [
    "Latihan lagi",
    "Putar ulang chat",
    "Sembunyikan telaah",
    "Unduh transkrip",
    "Lompat ke bagian",
  ])
    expect(printed).not.toContain(squash(chrome));
  // Seluruh percakapan tercetak, tidak terpotong panel gulir.
  expect(printed.indexOf(squash("Pesan tambahan 0 untuk"))).toBeLessThan(
    printed.indexOf(squash("Pesan tambahan 27 untuk")),
  );
  await finishPrint(page);
  expect(await page.title()).toBe(title);
  await expect(
    page.locator("details", { hasText: "Ejaan rapi di hampir semua pesan." }),
  ).not.toHaveAttribute("open", "");
  await expect(result.getByTestId("ketik-final-score")).toHaveText("82");
  expectHermetic(audit);
});
test("telaah yang disembunyikan tetap tercetak dalam tema terang", async ({
  page,
}) => {
  const audit = await open(page);
  await expect(page.getByTestId("ketik-final-score")).toHaveText("82", {
    timeout: 20_000,
  });
  await page.getByRole("button", { name: "Sembunyikan telaah" }).click();
  await expect(page.getByRole("region", { name: "Hasil telaah" })).toBeHidden();
  await page.evaluate(() => document.documentElement.classList.add("dark"));
  await stubPrint(page);
  await page.getByRole("button", { name: "Unduh PDF" }).click();
  await expect.poll(async () => (await printCalls(page)).length).toBe(1);
  expect((await printCalls(page))[0].dark).toBe(false);
  const { text } = await capturePrintedReview(page, "ketik-telaah-tersembunyi");
  expect(squash(text)).toContain(squash("Agen empatik, verifikasi terlambat."));
  await finishPrint(page);
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  expectHermetic(audit);
});
test("telaah lama tetap dicetak dengan penjelasan yang jujur", async ({
  page,
}) => {
  const audit = await open(page, "completed", true);
  await printReview(page);
  const { text } = await capturePrintedReview(page, "ketik-telaah-lama");
  expect(squash(text)).toContain(squash("Agen empatik, verifikasi terlambat."));
  await finishPrint(page);
  expectHermetic(audit);
});
for (const status of ["pending", "processing", "failed"])
  test(`telaah ${status} tidak dapat diunduh`, async ({ page }) => {
    const audit = await open(page, status);
    await expect(
      page.getByRole("region", { name: "Hasil telaah" }),
    ).toBeVisible();
    await expect(
      page.getByText(
        status === "pending"
          ? "Belum ditelaah"
          : status === "processing"
            ? "Sedang ditelaah AI"
            : "Telaah belum berhasil",
        { exact: true },
      ),
    ).toBeVisible({ timeout: 20_000 });
    const button = page.getByRole("button", { name: "Unduh PDF" });
    if (await button.count()) await expect(button).toBeDisabled();
    expectHermetic(audit);
  });
test("unduhan nonaktif selama telaah ulang berjalan", async ({ page }) => {
  const audit = await open(page);
  await expect(page.getByTestId("ketik-final-score")).toHaveText("82", {
    timeout: 20_000,
  });
  let release: (() => void) | undefined;
  let started = false;
  await page.route("**/api/v1/ketik/review", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    started = true;
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await route.fulfill({
      status: 202,
      json: { success: true, data: { status: "queued" } },
    });
  });
  try {
    const button = page.getByRole("button", { name: "Unduh PDF" });
    await expect(button).toBeEnabled();
    await page
      .getByRole("region", { name: "Hasil telaah" })
      .getByRole("button", { name: "Telaah ulang" })
      .click();
    await page
      .getByRole("dialog", { name: "Telaah ulang sesi ini?" })
      .getByRole("button", { name: "Telaah ulang" })
      .click();
    await expect.poll(() => started).toBe(true);
    await expect(button).toBeDisabled();
    await expect(
      page.getByRole("region", { name: "Hasil telaah" }),
    ).toContainText("Memeriksa permintaan telaah");
    expectHermetic(audit);
  } finally {
    release?.();
  }
});

test("hasil lama yang dipertahankan setelah telaah ulang gagal tidak dapat diunduh", async ({
  page,
}) => {
  const audit = await open(page, "failed-kept");
  const result = page.getByRole("region", { name: "Hasil telaah" });
  await expect(result.getByTestId("ketik-final-score")).toHaveText("82", {
    timeout: 20_000,
  });
  await expect(result).toContainText("Hasil sebelumnya tetap ditampilkan");
  await expect(page.getByRole("button", { name: "Unduh PDF" })).toBeDisabled();
  expectHermetic(audit);
});

test("unduhan menunggu hasil telaah selesai dimuat", async ({ page }) => {
  let release: (() => void) | undefined;
  let requested = false;
  const audit = await openHermeticShell(page, {
    path: `/ketik?sesi=${id}&tahap=telaah`,
    auth: { role: "agent" },
    apiMocks: mocks(),
    beforeNavigate: async (target) => {
      await target.route(`**/api/v1/ketik/review/${id}`, async (route) => {
        requested = true;
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        await route.fallback();
      });
    },
  });
  try {
    await expect.poll(() => requested, { timeout: 20_000 }).toBe(true);
    const result = page.getByRole("region", { name: "Hasil telaah" });
    await expect(result).toContainText("Memuat hasil telaah");
    const button = page.getByRole("button", { name: "Unduh PDF" });
    await expect(button).toBeDisabled();
    release?.();
    await expect(result.getByTestId("ketik-final-score")).toHaveText("82");
    await expect(button).toBeEnabled();
    expectHermetic(audit);
  } finally {
    release?.();
  }
});
