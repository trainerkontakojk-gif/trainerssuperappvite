import { reviewAction } from "./helpers/reviewActions";
import { expect, test } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import {
  REVIEWED_ROW,
  recordingMock,
  serveRecording,
  telefunMocks,
} from "./helpers/telefunFixtures";

/**
 * Tab Riwayat "Admin & Trainer" membuka sesi Telefun di layar Telaah yang sama
 * dengan "Semua panggilan" (rekaman + unduh, transkrip, unduh transkrip/PDF),
 * tetapi hanya-baca: tidak ada aksi yang mengubah sesi rekan.
 */
const row = { ...REVIEWED_ROW, id: "123e4567-e89b-12d3-a456-426614174099" };

test("trainer membuka sesi Telefun rekan di layar Telaah hanya-baca", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: "/telefun/history?cakupan=staf",
    auth: { role: "trainer" },
    beforeNavigate: (p) => serveRecording(p),
    apiMocks: [
      ...telefunMocks([]),
      {
        method: "GET",
        path: /^\/api\/v1\/practice\/history\/telefun\?/,
        body: {
          success: true,
          data: {
            items: [
              {
                id: row.id,
                scenario_title: row.scenario_title,
                actor_name: "Rekan",
                actor_role: "admin",
                subject_name: "Sinta Maharani",
                score: 7.6,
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
        path: `/api/v1/telefun/history/${row.id}`,
        body: { success: true, data: row },
      },
      recordingMock(row.id),
      {
        method: "GET",
        path: `/api/v1/telefun/annotations/${row.id}`,
        body: {
          success: true,
          data: [
            {
              id: "n1",
              session_id: row.id,
              user_id: "user-2",
              timestamp_ms: 36000,
              category: "improvement_area",
              moment: "long_pause",
              text: "Catatan dari rekan trainer.",
              is_manual: true,
              created_at: row.created_at,
            },
          ],
        },
      },
      {
        method: "GET",
        path: `/api/v1/telefun/coaching-summary/${row.id}`,
        body: { success: true, data: null },
      },
    ],
  });

  await page.getByRole("link", { name: row.scenario_title! }).click();

  const transcript = page.getByRole("region", {
    name: /Rekaman dan transkrip/,
  });
  await expect(transcript).toContainText(
    "Halo, saya mau tanya, kok klaim asuransi saya ditolak?",
    { timeout: 20_000 },
  );
  await expect(page.getByText("Hanya baca", { exact: true })).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Hasil telaah" })
      .getByTestId("telefun-voice-score"),
  ).toHaveText("7,6");
  await expect(await reviewAction(page, "Unduh transkrip")).toBeEnabled();
  await expect(await reviewAction(page, "Unduh PDF")).toBeEnabled();
  await expect(await reviewAction(page, "Telaah ulang")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("button", { name: "Unduh rekaman" }),
  ).toBeEnabled();

  await page
    .getByRole("button", { name: /Catatan trainer/ })
    .first()
    .click();
  await expect(page.getByText("Catatan dari rekan trainer.")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Tambah catatan" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", {
      name: /Latihan lagi|Telaah ulang|Hapus|Mulai telaah|Telaah ulang/,
    }),
  ).toHaveCount(0);

  await page.screenshot({
    path: test.info().outputPath("telaah-hanya-baca.png"),
  });

  await page.getByRole("button", { name: "Kembali ke riwayat" }).click();
  await expect(
    page.getByRole("heading", { name: "Riwayat Admin & Trainer" }),
  ).toBeVisible();
  expectHermetic(audit);
});
