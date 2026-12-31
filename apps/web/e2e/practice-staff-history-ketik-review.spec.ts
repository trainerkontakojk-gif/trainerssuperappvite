import { reviewAction } from "./helpers/reviewActions";
import { expect, test } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import {
  OLDER_REVIEWED,
  REVIEWED_SESSION,
  REVIEW_DETAIL,
} from "./helpers/ketikFlowHarness";

/**
 * Tab Riwayat "Admin & Trainer" membuka sesi KETIK di layar Telaah yang sama
 * dengan riwayat sendiri (transkrip, putar ulang, unduh transkrip/PDF, hasil
 * telaah), lewat jalur staf `/practice/history/ketik/:id/*`, dan hanya-baca.
 */
const id = "123e4567-e89b-12d3-a456-426614174098";
const session = {
  ...REVIEWED_SESSION,
  id,
  previousFinalScore: OLDER_REVIEWED.finalScore,
};

test("admin membuka sesi KETIK rekan di layar Telaah hanya-baca", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: "/ketik/history?cakupan=staf",
    auth: { role: "admin" },
    apiMocks: [
      {
        method: "GET",
        path: /^\/api\/v1\/practice\/history\/ketik\?/,
        body: {
          success: true,
          data: {
            items: [
              {
                id,
                scenario_title: session.scenarioTitle,
                actor_name: "Rekan",
                actor_role: "trainer",
                subject_name: "Sinta",
                score: 82,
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
        path: `/api/v1/practice/history/ketik/${id}/sesi`,
        body: { success: true, data: session },
      },
      {
        method: "GET",
        path: `/api/v1/practice/history/ketik/${id}/telaah`,
        body: {
          success: true,
          data: {
            status: "completed",
            resultReady: true,
            previousKept: false,
            scores: REVIEW_DETAIL.scores,
            rerunsLeft: null,
            detail: { ...REVIEW_DETAIL, sessionId: id },
          },
        },
      },
    ],
  });

  await page.getByRole("link", { name: session.scenarioTitle }).click();

  const transcript = page.getByRole("region", { name: "Percakapan" });
  await expect(transcript).toContainText("Tagihan saya dobel.", {
    timeout: 20_000,
  });
  await expect(page.getByText("Hanya baca", { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Hasil telaah" })
      .getByTestId("ketik-final-score"),
  ).toHaveText("82");
  await expect(await reviewAction(page, "Unduh transkrip")).toBeEnabled();
  await expect(await reviewAction(page, "Unduh PDF")).toBeEnabled();
  await expect(await reviewAction(page, "Putar ulang chat")).toBeVisible();
  await expect(await reviewAction(page, "Telaah ulang")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", {
      name: /Latihan lagi|Telaah ulang|Mulai telaah|Hapus/,
    }),
  ).toHaveCount(0);

  await page.screenshot({
    path: test.info().outputPath("ketik-telaah-hanya-baca.png"),
  });

  await page.getByRole("button", { name: "Kembali ke riwayat" }).click();
  await expect(
    page.getByRole("heading", { name: "Riwayat Admin & Trainer" }),
  ).toBeVisible();
  expectHermetic(audit);
});
