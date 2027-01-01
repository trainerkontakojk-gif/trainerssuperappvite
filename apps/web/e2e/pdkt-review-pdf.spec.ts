import { reviewAction } from "./helpers/reviewActions";
import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import {
  capturePrintedReview,
  finishPrint,
  printCalls,
  squash,
  stubPrint,
} from "./helpers/reviewPrint";

const MAIL_AT = "2026-09-15T08:00:00.000Z";
const HISTORY_ID = "pdkt-pdf-history-1";
const MAIL_ID = "pdkt-pdf-mail-1";
const PIXEL_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const inboundBody =
  "Saldo terpotong tetapi transaksi gagal.\n\nKapan saldo kembali? Mohon nomor tiket. 😀";
const reply =
  "Terima kasih, kami cek transaksinya.\nKami kabari paling lambat 2 hari kerja.";
const matchedQuote = "kami cek transaksinya";
const start = reply.indexOf(matchedQuote);
const evaluation = {
  score: 85,
  feedback: "Jawaban relevan dan jelas.",
  typos: [],
  clarityIssues: [],
  contentGaps: ["Belum menyebut kanal pengaduan resmi"],
  scoreBreakdown: {
    recipientDirectionScore: 90,
    normativeResponseScore: 70,
    clarityScore: 85,
    typoScore: 88,
    templateComplianceScore: 82,
  },
  consumerPoints: [
    {
      quote: "Kapan saldo kembali?",
      summary: "Waktu pengembalian saldo",
      status: "partial",
      reason: "Belum ada batas waktu.",
      start: inboundBody.indexOf("Kapan"),
      end: inboundBody.indexOf("Kapan") + "Kapan saldo kembali?".length,
      replyQuote: "kami",
      replyEnd: start + 4,
    },
    {
      quote: "Saldo terpotong tetapi transaksi gagal.",
      summary: "Transaksi gagal",
      status: "answered",
      reason: null,
      start: 0,
      end: "Saldo terpotong tetapi transaksi gagal.".length,
      replyQuote: "kami",
      replyEnd: start + 4,
    },
    {
      quote: "Mohon nomor tiket.",
      summary: "Nomor tiket pengaduan",
      status: "unanswered",
      reason: "Nomor tiket belum diberikan.",
      start: inboundBody.indexOf("Mohon"),
      end: inboundBody.indexOf("Mohon") + "Mohon nomor tiket.".length,
      replyQuote: null,
      replyEnd: null,
    },
  ],
  annotations: [
    {
      quote: matchedQuote,
      dimension: "normative",
      note: "Tambahkan pengantar sebelum masuk ke topik transaksi.",
      kind: "transition",
      example: "Selanjutnya, terkait transaksi Ibu, …",
      start,
      end: start + matchedQuote.length,
    },
  ],
  edu: {
    dimensionTips: { normative: "Tuliskan batas waktu tindak lanjut." },
    dimensionExplanations: {
      clarity: {
        reason: "Pembuka jelas tetapi kalimat tindak lanjut terlalu panjang.",
        quote: matchedQuote,
      },
    },
    actionItems: [
      {
        dimension: "normative",
        text: "Sebut kanal pengaduan resmi.",
        example: "Silakan hubungi 157.",
        quote: matchedQuote,
        priorityRank: 1,
      },
      { dimension: "clarity", text: "Pecah kalimat pembuka.", priorityRank: 2 },
    ],
    suggestedRewrite: {
      subject: "Re: Transaksi gagal",
      body: "Terima kasih, kami cek transaksi Ibu dalam 2 hari kerja.",
      highlights: ["dalam 2 hari kerja"],
    },
  },
  expectedAnswerAlignment: {
    category: "Hampir sesuai",
    reason: "Solusi benar tetapi tanpa batas waktu.",
  },
};
const mailDetail = {
  id: MAIL_ID,
  user_id: "user-1",
  status: "replied",
  created_at: MAIL_AT,
  last_activity_at: MAIL_AT,
  replied_at: "2026-09-15T08:20:00.000Z",
  sender_name: "Rina",
  sender_email: "rina@local.test",
  subject: "Transaksi gagal",
  snippet: inboundBody,
  history_id: HISTORY_ID,
  time_taken: 225,
  permissions: { can_delete: true },
  // Pembuat email berbeda dari pembalas: PDF mencetak pembalas.
  created_by_user: {
    id: "trainer-1",
    full_name: "Siti Pembuat",
    role: "Trainer",
    is_current_user: false,
  },
  simulationSubject: {
    type: "participant",
    participantId: "11111111-1111-4111-8111-111111111111",
    displayName: "Budi Pembalas",
    batchName: "Batch 9",
    team: "Tim Delta",
  },
  inbound_email: {
    id: "msg-1",
    from: "rina@local.test",
    to: "ojk@kontak157.go.id",
    subject: "Transaksi gagal",
    body: inboundBody,
    timestamp: MAIL_AT,
    isAgent: false,
    attachments: [PIXEL_PNG],
  },
  emails_thread: [
    {
      id: "reply-1",
      from: "agent@local.test",
      to: "rina@local.test",
      subject: "Re: Transaksi gagal",
      body: reply,
      timestamp: "2026-09-15T08:20:00.000Z",
      isAgent: true,
    },
  ],
};
type Status = "completed" | "processing" | "failed";
function mocks(status: Status = "completed"): ApiMock[] {
  const done = status === "completed";
  const history = {
    id: HISTORY_ID,
    timestamp: MAIL_AT,
    config: null,
    emails: [{ subject: mailDetail.subject }],
    evaluation: done ? evaluation : null,
    evaluationStatus: status,
    evaluation_status: status,
  };
  const {
    inbound_email: _inbound,
    emails_thread: _thread,
    ...listItem
  } = mailDetail;
  return [
    {
      method: "GET",
      path: `/api/v1/pdkt/mailbox/${MAIL_ID}`,
      body: { success: true, data: mailDetail },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/mailbox",
      body: { success: true, data: [listItem] },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/history",
      body: { success: true, data: [history] },
    },
    {
      method: "GET",
      path: `/api/v1/pdkt/history/eval/${HISTORY_ID}`,
      body: {
        success: true,
        data: {
          evaluation_status: status,
          evaluation: done ? evaluation : null,
          evaluation_error: null,
        },
      },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/settings",
      body: { success: true, data: null },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/scenarios",
      body: { success: true, data: [] },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/consumer-types",
      body: { success: true, data: [] },
    },
    {
      method: "GET",
      path: "/api/v1/ai/usage/summary",
      body: { success: true, data: null },
    },
  ];
}
async function open(page: Page, status: Status = "completed") {
  return openHermeticShell(page, {
    path: `/pdkt?ruang=1&sesi=${HISTORY_ID}&dari=riwayat`,
    apiMocks: mocks(status),
  });
}
const pdfButton = (page: Page) => reviewAction(page, "Unduh PDF");
async function printReview(page: Page) {
  await expect(
    page
      .getByRole("region", { name: "Ringkasan skor" })
      .getByTestId("pdkt-review-score"),
  ).toHaveText("85", { timeout: 20_000 });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    const box = await (await pdfButton(page)).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(44);
    expect(box?.height).toBeGreaterThanOrEqual(44);
  }
  await stubPrint(page);
  await (await pdfButton(page)).click();
  await expect.poll(async () => (await printCalls(page)).length).toBe(1);
  return (await printCalls(page))[0];
}
test.beforeAll(async () => {
  await assertLocalDevOnlyTargetAt(APP_ORIGIN);
});
test("PDF PDKT mencetak tampilan telaah, email konsumen, dan balasan peserta", async ({
  page,
}) => {
  const audit = await open(page);
  const rewrite = page.locator("h3", { hasText: /^Contoh balasan$/ });
  await expect(rewrite).toHaveCount(1);
  await expect(rewrite).toBeHidden();
  const title = await page.title();
  expect(await printReview(page)).toEqual({
    title: `pdkt_telaah_${HISTORY_ID}`,
    rooted: true,
    dark: false,
  });
  const { pages, text } = await capturePrintedReview(page, "pdkt-telaah");
  expect(pages.length).toBeGreaterThanOrEqual(2);
  const printed = squash(text);
  for (const part of [
    "Telaah PDKT",
    "Budi Pembalas",
    "Batch 9",
    "Balasan untuk Rina",
    "Transaksi gagal",
    "Hampir sesuai",
    "Solusi benar tetapi tanpa batas waktu.",
    "Jawaban relevan dan jelas.",
    "Sebut kanal pengaduan resmi.",
    "Email konsumen",
    "Saldo terpotong tetapi transaksi gagal.",
    "Kapan saldo kembali?",
    "Terima kasih, kami cek transaksinya.",
    "Kami kabari paling lambat 2 hari kerja.",
    "Tambahkan pengantar sebelum masuk ke topik transaksi.",
    "1 temuan lain",
    "Kalimat yang lebih tepat",
    "Pembuka jelas tetapi kalimat tindak lanjut terlalu panjang.",
    "Nomor tiket belum diberikan.",
    "Belum menyebut kanal pengaduan resmi",
    // Tab contoh balasan yang tidak aktif juga tercetak.
    "Terima kasih, kami cek transaksi Ibu dalam 2 hari kerja.",
  ])
    expect(printed).toContain(squash(part));
  // Pembalas yang dipilih, bukan pembuat email.
  expect(printed).not.toContain("SitiPembuat");
  for (const chrome of ["Unduh PDF", "Kembali ke kotak masuk", "Hapus email"])
    expect(printed).not.toContain(squash(chrome));
  await finishPrint(page);
  expect(await page.title()).toBe(title);
  await expect(rewrite).toBeHidden();
  expectHermetic(audit);
});
for (const status of ["processing", "failed"] as const) {
  test(`telaah ${status} tidak bisa diunduh`, async ({ page }) => {
    const audit = await open(page, status);
    await expect(
      page.getByText("Balasan untuk Rina", { exact: true }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(await pdfButton(page)).toBeDisabled();
    expectHermetic(audit);
  });
}
