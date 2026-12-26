/**
 * PDKT — akses ruang simulasi menurut batas latihan (hermetic).
 *
 * Kontrak `plans/markdown/pdkt-simulation-access.md` (opsi A): batas PDKT 0
 * berarti latihan belum dibuka, jadi tombol Mulai simulasi nonaktif, daftar
 * email bersama tidak dimuat, dan tautan langsung ke ruang kembali ke landing.
 * Batas positif yang habis tetap boleh masuk; hanya email baru yang dibatasi.
 * Penolakan di API dan database dibuktikan `pdkt-practice-access-api.spec.ts`.
 */

import { expect, test, type Page } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  practiceQuotaMock,
  type ShellAudit,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  OPEN_MAIL,
  enterWorkspace,
  pdktMocks,
  workspaceMarker,
} from "./helpers/pdktFlowHarness";

const CLOSED =
  "PDKT belum dibuka untuk akun Anda. Trainer bisa membukanya dari halaman Pengguna.";
const SPENT =
  "Jatah PDKT hari ini sudah habis (3 dari 3). Bisa mulai lagi besok pukul 00.00 WIB.";

function startButton(page: Page) {
  return page.getByRole("button", { name: /^Mulai simulasi/ });
}

function heroHeading(page: Page) {
  return page.getByRole("heading", {
    level: 1,
    name: /Pahami keluhannya\.\s*Balas dengan tepat\./,
  });
}

function mailboxRequests(audit: ShellAudit) {
  return audit.mockedApi.filter((entry) =>
    entry.startsWith("GET /api/v1/pdkt/mailbox"),
  );
}

test.describe("PDKT akses latihan (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  test("batas 0: Mulai simulasi nonaktif dan email bersama tidak dimuat", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      auth: { role: "agent" },
      apiMocks: [
        practiceQuotaMock({ pdkt: { limit: 0, used: 0 } }),
        ...pdktMocks([], [OPEN_MAIL]),
      ],
    });

    await expect(heroHeading(page)).toBeVisible({ timeout: 20000 });
    await expect(page.getByText(CLOSED)).toBeVisible();
    await expect(startButton(page)).toBeDisabled();
    await expect(startButton(page)).toHaveAccessibleDescription(CLOSED);
    await expect(
      page.getByRole("button", { name: "Buka kotak masuk" }),
    ).toHaveCount(0);
    await expect(page.getByText(OPEN_MAIL.list.subject)).toHaveCount(0);
    await expect(page.getByTestId("pdkt-mailbox-status")).toHaveCount(0);
    expect(mailboxRequests(audit)).toEqual([]);
    expectHermetic(audit);
  });

  for (const link of [
    "/pdkt?ruang=1",
    `/pdkt?ruang=1&email=${OPEN_MAIL.detail.id}`,
  ]) {
    test(`batas 0: tautan langsung ${link} kembali ke landing`, async ({
      page,
    }) => {
      const audit = await openHermeticShell(page, {
        path: link,
        auth: { role: "agent" },
        apiMocks: [
          practiceQuotaMock({ pdkt: { limit: 0, used: 0 } }),
          ...pdktMocks([], [OPEN_MAIL]),
        ],
      });

      await expect(heroHeading(page)).toBeVisible({ timeout: 20000 });
      await expect(page).toHaveURL(/\/pdkt$/);
      await expect(startButton(page)).toBeDisabled();
      await expect(workspaceMarker(page)).toHaveCount(0);
      await expect(page.getByText(OPEN_MAIL.list.subject)).toHaveCount(0);
      expect(mailboxRequests(audit)).toEqual([]);
      expectHermetic(audit);
    });
  }

  test("batas habis: tetap masuk dan membuka email yang belum dibalas", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      auth: { role: "agent" },
      apiMocks: [
        practiceQuotaMock({ pdkt: { limit: 3, used: 3 } }),
        ...pdktMocks([], [OPEN_MAIL]),
      ],
    });

    await expect(heroHeading(page)).toBeVisible({ timeout: 20000 });
    // Landing hanya menjelaskan modul yang belum dibuka; sisa jatah tampil di ruang.
    await expect(page.getByText(CLOSED)).toHaveCount(0);
    await expect(startButton(page)).toBeEnabled();
    await startButton(page).click();
    await enterWorkspace(page);
    await expect(page.getByText(OPEN_MAIL.list.subject).first()).toBeVisible();
    await expect(page.getByText(SPENT)).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Email baru", exact: true }),
    ).toBeDisabled();
    expectHermetic(audit);
  });

  test("status batas gagal dimuat: tombol menunggu, lalu aktif setelah coba lagi", async ({
    page,
  }) => {
    let quotaFails = true;
    const audit = await openHermeticShell(page, {
      path: "/pdkt",
      auth: { role: "agent" },
      apiMocks: pdktMocks([], [OPEN_MAIL]),
      beforeNavigate: async () => {
        await page.route("**/api/v1/me/practice-quota", async (route) => {
          if (quotaFails) {
            await route.fulfill({
              status: 500,
              contentType: "application/json",
              body: JSON.stringify({
                success: false,
                error: { message: "Gagal" },
              }),
            });
            return;
          }
          await route.fallback();
        });
      },
    });

    await expect(heroHeading(page)).toBeVisible({ timeout: 20000 });
    const problem = page.getByText("Akses latihan PDKT belum bisa diperiksa.");
    await expect(problem).toBeVisible();
    await expect(startButton(page)).toBeDisabled();
    expect(mailboxRequests(audit)).toEqual([]);

    quotaFails = false;
    await page.getByRole("button", { name: "Coba lagi" }).first().click();
    await expect(startButton(page)).toBeEnabled();
    await expect(problem).toHaveCount(0);
    expectHermetic(audit);
  });
});
