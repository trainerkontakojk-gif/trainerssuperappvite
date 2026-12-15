import { expect, test } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";

const id = "123e4567-e89b-12d3-a456-426614174000";

// Telefun dan KETIK membuka layar Telaah:
// practice-staff-history-telefun-review.spec.ts, practice-staff-history-ketik-review.spec.ts.
for (const [module, role, owner] of [["pdkt", "trainer", "admin"]] as const) {
  test(`${role} can open staff history in ${module}`, async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: `/${module}/history?cakupan=staf&q=Latihan`,
      auth: { role },
      apiMocks: [
        {
          method: "GET",
          path: new RegExp(`^/api/v1/practice/history/${module}\\?`),
          body: {
            success: true,
            data: {
              items: [
                {
                  id,
                  scenario_title: "Latihan bersama",
                  actor_name: "Rekan",
                  actor_role: owner,
                  subject_name: "Peserta A",
                  score: 90,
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
          path: `/api/v1/practice/history/${module}/${id}`,
          body: {
            success: true,
            data: {
              module,
              user_email: "rekan@local.test",
              user_role: owner,
              header: { scenario_title: "Latihan bersama" },
              review_status: "not_started",
              session: { messages: [] },
              emails: [],
            },
          },
        },
      ],
    });
    await expect(
      page.getByRole("heading", { name: "Riwayat Admin & Trainer" }),
    ).toBeVisible();
    const actorCell = page
      .getByRole("row", { name: /Latihan bersama/ })
      .getByRole("cell")
      .nth(1);
    await expect(actorCell).toContainText("Rekan");
    await expect(actorCell).toContainText(
      owner === "admin" ? "Admin" : "Trainer",
    );
    await expect(
      page.getByRole("link", { name: "Latihan bersama" }),
    ).toHaveAttribute("href", /q=Latihan.*sesi=/);
    await page.getByRole("link", { name: "Latihan bersama" }).click();
    await expect(page.getByText("Hanya baca", { exact: true })).toBeVisible();
    await expect(page.getByText(`rekan@local.test (${owner})`)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /hapus|telaah ulang/i }),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Kembali ke riwayat" }).click();
    await expect(page.getByRole("searchbox")).toHaveValue("Latihan");
    expectHermetic(audit);
  });
}
