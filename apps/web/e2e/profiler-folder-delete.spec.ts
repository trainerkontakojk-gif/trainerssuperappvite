import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  formatAudit,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import { PROFILER_MOCKS, SOLO_TEAM_ID } from "./helpers/profilerMocks";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Hapus folder (keputusan Fajar 2026-12-09): folder yang masih berisi peserta,
 * termasuk tim yang subfoldernya berisi, tidak menawarkan tombol hapus. Folder
 * kosong dihapus lewat konfirmasi; penolakan backend (409) tampil di dialog.
 * Fixture: Tim Call › Batch Pagi (2 peserta), Tim Email (kosong).
 */

const deleteOk: ApiMock = {
  method: "DELETE",
  path: `/api/v1/profiler/folders/${SOLO_TEAM_ID}`,
  body: { success: true, data: null },
};
const deleteRejected: ApiMock = {
  method: "DELETE",
  path: `/api/v1/profiler/folders/${SOLO_TEAM_ID}`,
  status: 409,
  body: {
    success: false,
    error: {
      code: "FOLDER_NOT_EMPTY",
      message:
        "Folder ini masih berisi 1 peserta. Pindahkan atau hapus pesertanya dulu, lalu hapus lagi.",
    },
  },
};

function collectDeletes(page: Page) {
  const deletes: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "DELETE")
      deletes.push(new URL(request.url()).pathname);
  });
  return deletes;
}

async function openDelete(page: Page, folder: string) {
  await page
    .getByRole("button", { name: "Kelola folder" })
    .click({ timeout: 20000 });
  const drawer = page.getByRole("dialog", { name: "Kelola folder" });
  await drawer.getByRole("button", { name: `Aksi ${folder}` }).click();
  await page.getByRole("menuitem", { name: "Hapus" }).click();
}

test.describe("Profiler: hapus folder (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("folder dan tim berisi peserta tidak bisa dihapus", async ({ page }) => {
    const deletes = collectDeletes(page);
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: [deleteOk, ...PROFILER_MOCKS],
    });

    for (const [folder, text] of [
      ["Batch Pagi", "Batch Pagi masih berisi 2 peserta"],
      ["Tim Call", "Tim Call dan subfoldernya masih berisi 2 peserta"],
    ] as const) {
      await openDelete(page, folder);
      const dialog = page.getByRole("dialog", {
        name: "Folder belum bisa dihapus",
      });
      await expect(dialog).toContainText(text);
      await expect(
        dialog.getByRole("button", { name: "Ya, hapus" }),
      ).toHaveCount(0);
      await dialog.getByRole("button", { name: "Mengerti" }).click();
      await expect(dialog).toHaveCount(0);
    }
    expect(deletes).toEqual([]);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("folder kosong dihapus lewat konfirmasi", async ({ page }) => {
    const deletes = collectDeletes(page);
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: [deleteOk, ...PROFILER_MOCKS],
    });
    await openDelete(page, "Tim Email");
    const dialog = page.getByRole("dialog", { name: "Hapus folder?" });
    await expect(dialog).toContainText("Tim Email kosong");
    await dialog.getByRole("button", { name: "Ya, hapus" }).click();
    await expect(dialog).toHaveCount(0);
    expect(deletes).toEqual([`/api/v1/profiler/folders/${SOLO_TEAM_ID}`]);
    await expect(
      page
        .getByRole("navigation", { name: "Pilih tim" })
        .getByRole("button", { name: /^Tim Email/ }),
    ).toHaveCount(0);

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });

  test("penolakan backend tampil di dialog dan folder tetap ada", async ({
    page,
  }) => {
    const audit = await openHermeticShell(page, {
      path: "/profiler?batch=Batch%20Pagi",
      apiMocks: [deleteRejected, ...PROFILER_MOCKS],
    });
    await openDelete(page, "Tim Email");
    const dialog = page.getByRole("dialog", { name: "Hapus folder?" });
    await dialog.getByRole("button", { name: "Ya, hapus" }).click();
    await expect(dialog.getByRole("alert")).toContainText(
      "masih berisi 1 peserta",
    );
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Pilih tim" })
        .getByRole("button", { name: /^Tim Email/ }),
    ).toBeVisible();

    console.log("[audit]", formatAudit(audit));
    expectHermetic(audit);
  });
});
