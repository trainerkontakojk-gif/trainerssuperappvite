/**
 * Akun yang belum disetujui tidak bisa membuka halaman aplikasi (hermetic).
 *
 * Kontrak `docs/auth-rbac.md` dan `plans/markdown/web-route-active-account.md`:
 * akun `pending` selalu berakhir di `/waiting-approval`, juga lewat tautan
 * langsung atau refresh; status lama `approved` tetap dianggap aktif.
 * API menolak akun yang sama (`auth.ts`), jadi guard ini menjaga web tetap jujur.
 */

import { expect, test } from "@playwright/test";
import { APP_ORIGIN, openHermeticShell } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { pdktMocks } from "./helpers/pdktFlowHarness";

test.describe("Guard akun belum aktif (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  for (const path of [
    "/pdkt",
    "/pdkt?ruang=1",
    "/ketik",
    "/telefun",
    "/dashboard",
  ]) {
    test(`akun pending ke ${path} diarahkan ke /waiting-approval`, async ({
      page,
    }) => {
      await openHermeticShell(page, {
        path,
        auth: { role: "trainer", status: "pending" },
        waitForUrl: /\/waiting-approval$/,
      });
      await expect(page).toHaveURL(/\/waiting-approval$/);
    });
  }

  test("status lama approved tetap bisa membuka PDKT", async ({ page }) => {
    await openHermeticShell(page, {
      path: "/pdkt",
      auth: { role: "trainer", status: "approved" },
      apiMocks: pdktMocks([]),
    });
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /Pahami keluhannya\.\s*Balas dengan tepat\./,
      }),
    ).toBeVisible({ timeout: 20000 });
    await expect(page).toHaveURL(/\/pdkt$/);
  });
});
