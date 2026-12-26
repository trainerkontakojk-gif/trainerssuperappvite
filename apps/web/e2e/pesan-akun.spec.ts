import { expect, test, type Page } from "@playwright/test";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import { E2E_SUPABASE_URL } from "./helpers/e2eTargets";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

/**
 * Pesan akun untuk manusia dan satu aturan kata sandi (hermetic). Kontrak:
 * plans/markdown/teks-prioritas-copywriting.md. Aturan baru hanya berlaku saat
 * kata sandi dibuat (daftar, ganti, atur ulang); masuk tetap menerima kata
 * sandi lama yang lebih pendek.
 */

const RULE = "Kata sandi minimal 8 karakter, dengan 1 huruf besar dan 1 angka.";

/** Supabase menjawab `status` untuk `path`; mengembalikan isi tiap request. */
async function mockAuth(
  page: Page,
  method: string,
  path: string,
  status: number,
  body: Record<string, unknown>,
) {
  const requests: Record<string, unknown>[] = [];
  await page.route(`${E2E_SUPABASE_URL}${path}**`, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    requests.push(route.request().postDataJSON() ?? {});
    await route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  return requests;
}

async function openLogin(page: Page) {
  const audit = await openHermeticShell(page, { path: "/", auth: false });
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Masuk", exact: true })
    .click();
  return { audit, dialog: page.getByRole("dialog") };
}

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

test(
  "masuk: kata sandi lama 6 karakter tetap dikirim, dan penolakannya berbahasa Indonesia",
  { tag: "@hp" },
  async ({ page }) => {
    const { audit, dialog } = await openLogin(page);
    const requests = await mockAuth(page, "POST", "/auth/v1/token", 400, {
      error_code: "invalid_credentials",
      msg: "Invalid login credentials",
    });
    await dialog.getByLabel("Email").fill("lama@example.invalid");
    await dialog.getByLabel("Kata sandi").fill("abcdef");
    await dialog.getByRole("button", { name: "Masuk sekarang" }).click();

    await expect(
      dialog.getByText("Email atau kata sandi tidak cocok."),
    ).toBeVisible();
    await expect(dialog.getByText("Invalid login credentials")).toHaveCount(0);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ password: "abcdef" });
    expectHermetic(audit);
  },
);

test("masuk: galat yang tidak dikenal tidak menampilkan teks mentah", async ({
  page,
}) => {
  const { audit, dialog } = await openLogin(page);
  await mockAuth(page, "POST", "/auth/v1/token", 400, {
    error_code: "unexpected_failure",
    msg: "Database error querying schema",
  });
  await dialog.getByLabel("Email").fill("lama@example.invalid");
  await dialog.getByLabel("Kata sandi").fill("abcdef");
  await dialog.getByRole("button", { name: "Masuk sekarang" }).click();

  await expect(
    dialog.getByText("Belum bisa masuk. Silakan coba lagi."),
  ).toBeVisible();
  await expect(dialog.getByText(/Database error/)).toHaveCount(0);
  expectHermetic(audit);
});

test("ajukan akses: kata sandi yang belum memenuhi aturan tidak dikirim", async ({
  page,
}) => {
  const { audit, dialog } = await openLogin(page);
  const requests = await mockAuth(page, "POST", "/auth/v1/signup", 429, {
    error_code: "over_email_send_rate_limit",
    msg: "email rate limit exceeded",
  });
  await dialog
    .getByRole("button", { name: "Belum punya akun? Ajukan akses" })
    .click();
  await expect(dialog.getByLabel("Kata sandi")).toHaveAccessibleDescription(
    "Minimal 8 karakter, dengan 1 huruf besar dan 1 angka.",
  );
  await dialog.getByLabel("Email").fill("baru@example.invalid");
  await dialog.getByLabel("Kata sandi").fill("abcdef1");
  await dialog.getByRole("button", { name: "Ajukan akses" }).click();
  await expect(dialog.getByText(RULE)).toBeVisible();
  expect(requests).toEqual([]);

  await dialog.getByLabel("Kata sandi").fill("Abcdefg1");
  await dialog.getByRole("button", { name: "Ajukan akses" }).click();
  await expect(
    dialog.getByText("Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi."),
  ).toBeVisible();
  expect(requests).toHaveLength(1);
  expectHermetic(audit);
});

test(
  "pengaturan akun: ganti kata sandi memakai aturan yang sama dan pesan yang jelas",
  { tag: "@hp" },
  async ({ page }) => {
    const audit = await openHermeticShell(page, { path: "/account" });
    const requests = await mockAuth(page, "PUT", "/auth/v1/user", 422, {
      error_code: "same_password",
      msg: "New password should be different from the old password.",
    });
    const next = page.getByLabel("Kata sandi baru");
    const confirm = page.getByLabel("Konfirmasi kata sandi");
    const save = page.getByRole("button", { name: "Perbarui kata sandi" });
    await expect(page.getByText("Gunakan minimal 6 karakter")).toHaveCount(0);

    for (const weak of ["Abcdef1", "abcdefg1", "Abcdefgh"]) {
      await next.fill(weak);
      await confirm.fill(weak);
      await save.click();
      await expect(page.getByText(RULE)).toBeVisible();
    }
    expect(requests).toEqual([]);

    await next.fill("Abcdefg1");
    await confirm.fill("Abcdefg1");
    await save.click();
    await expect(
      page.getByText("Kata sandi baru harus berbeda dari kata sandi lama."),
    ).toBeVisible();
    expect(requests).toHaveLength(1);
    expectHermetic(audit);
  },
);

test("atur ulang kata sandi: galat server berbahasa Indonesia", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, { path: "/reset-password" });
  await mockAuth(page, "PUT", "/auth/v1/user", 422, {
    error_code: "weak_password",
    msg: "Password should be at least 10 characters.",
  });
  await page.getByLabel("Kata sandi baru").fill("abcdefg1");
  await page.getByLabel("Konfirmasi kata sandi").fill("abcdefg1");
  await page.getByRole("button", { name: "Simpan kata sandi baru" }).click();
  await expect(page.getByText(RULE)).toBeVisible();

  await page.getByLabel("Kata sandi baru").fill("Abcdefg1");
  await page.getByLabel("Konfirmasi kata sandi").fill("Abcdefg1");
  await page.getByRole("button", { name: "Simpan kata sandi baru" }).click();
  await expect(
    page.getByText("Kata sandi terlalu lemah. Pakai kata sandi yang lebih panjang."),
  ).toBeVisible();
  await expect(page.getByText(/should be at least/)).toHaveCount(0);
  expectHermetic(audit);
});
