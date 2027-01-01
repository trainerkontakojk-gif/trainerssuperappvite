import { reviewAction } from "./helpers/reviewActions";
import { expect, test } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import { EVALUATED_HISTORY, MAIL_AT } from "./helpers/pdktFlowHarness";

/**
 * Tab Riwayat "Admin & Trainer" membuka sesi PDKT di layar Telaah yang sama
 * dengan riwayat sendiri (email konsumen, balasan, skor, unduh PDF), lewat
 * jalur staf `/practice/history/pdkt/:id/sesi`, dan hanya-baca.
 */
const id = "123e4567-e89b-12d3-a456-426614174000";
const subject = "Transaksi gagal sesi staf";

test("trainer membuka sesi PDKT rekan di layar Telaah hanya-baca", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: "/pdkt/history?cakupan=staf&q=Latihan",
    auth: { role: "trainer" },
    apiMocks: [
      {
        method: "GET",
        path: /^\/api\/v1\/practice\/history\/pdkt\?/,
        body: {
          success: true,
          data: {
            items: [
              {
                id,
                scenario_title: "Latihan bersama",
                actor_name: "Rekan",
                actor_role: "admin",
                subject_name: "Peserta A",
                score: 85,
                review_status: "completed",
              },
            ],
            page: 1,
            pageSize: 25,
            total: 1,
          },
        },
      },
      {
        method: "GET",
        path: `/api/v1/practice/history/pdkt/${id}/sesi`,
        body: {
          success: true,
          data: {
            id,
            user_id: "admin-1",
            user_email: null,
            user_role: "admin",
            timestamp: MAIL_AT,
            config: {
              scenarios: [{ id: "s1" }],
              identity: {
                name: "Rina",
                email: "rina@local.test",
                city: "Bandung",
                bodyName: "Rina",
              },
            },
            emails: [
              {
                id: "inbound",
                from: "rina@local.test",
                to: "",
                subject,
                body: "Saldo terpotong tetapi transaksi gagal.",
                timestamp: MAIL_AT,
                isAgent: false,
              },
              {
                id: "reply",
                from: "agent@local.test",
                to: "rina@local.test",
                subject: `Re: ${subject}`,
                body: "Terima kasih, kami cek transaksinya.",
                timestamp: MAIL_AT,
                isAgent: true,
              },
            ],
            evaluation: EVALUATED_HISTORY[0].evaluation,
            evaluation_status: "completed",
            evaluation_error: null,
            time_taken: 225,
            simulationSubject: null,
          },
        },
      },
    ],
  });

  const actorCell = page
    .getByRole("row", { name: /Latihan bersama/ })
    .getByRole("cell")
    .nth(1);
  await expect(actorCell).toContainText("Rekan");
  await expect(actorCell).toContainText("Admin");
  const sessionLink = page.getByRole("link", { name: "Latihan bersama" });
  await expect(sessionLink).toHaveAttribute("href", /q=Latihan.*sesi=/);
  await sessionLink.click();

  await expect(
    page.getByText("Balasan untuk Rina", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Hanya baca", { exact: true })).toBeVisible();
  await page
    .getByRole("button", { name: "Email konsumen", exact: true })
    .click();
  await expect(
    page.getByText("Saldo terpotong tetapi transaksi gagal.").first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Balasan Anda", exact: true }).click();
  await expect(
    page.getByText("Terima kasih, kami cek transaksinya.").first(),
  ).toBeVisible();
  const summary = page.getByRole("region", { name: "Ringkasan skor" });
  await expect(summary.getByTestId("pdkt-review-score")).toHaveText("85");
  await expect(
    page.getByRole("region", { name: "Perbaiki ini dulu" }),
  ).toContainText("Sebut kanal pengaduan resmi.");
  await expect(await reviewAction(page, "Unduh PDF")).toBeEnabled();
  await expect(await reviewAction(page, "Hapus email")).toHaveCount(0);
  await expect(await reviewAction(page, "Telaah ulang")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: /Latihan lagi|Buat email baru|Telaah ulang|Mulai telaah|Coba lagi|Hapus/,
    }),
  ).toHaveCount(0);
  // Telaah ini belum lengkap: kekurangannya disebut, tanpa saran yang tidak
  // bisa dijalankan pembaca.
  const incomplete = page.getByRole("region", {
    name: "Telaah lama tanpa penanda",
  });
  await expect(incomplete).toContainText("AI belum menandai kalimat");
  await expect(incomplete).not.toContainText(/telaah ulang/i);
  const breakdown = page.getByRole("list", { name: "Skor per aspek" });
  await expect(breakdown).toContainText("belum tersedia untuk aspek ini.");
  await expect(breakdown).not.toContainText(/telaah ulang/i);

  await page.screenshot({
    path: test.info().outputPath("pdkt-telaah-hanya-baca.png"),
    fullPage: true,
  });

  await page
    .getByRole("button", { name: "Kembali ke riwayat" })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Riwayat Admin & Trainer" }),
  ).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveValue("Latihan");
  expectHermetic(audit);
});
