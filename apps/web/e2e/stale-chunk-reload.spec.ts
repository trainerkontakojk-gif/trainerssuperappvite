import { expect, test, type Page } from "@playwright/test";

// After a redeploy, a tab still running the previous build asks for lazy
// chunks whose hashed files no longer exist and the server answers 404. The
// app must reload once onto the new build, and must not reload in a loop when
// a chunk of the current build is genuinely missing.

const LANDING_CHUNK = /\/assets\/landing-[\w-]+\.js$/;

test.beforeEach(async ({ page }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL;
  if (typeof baseURL !== "string") {
    throw new Error("Stale chunk E2E requires an explicit local baseURL");
  }
  const allowedOrigin = new URL(baseURL).origin;
  await page.route("**/*", async (route) => {
    if (new URL(route.request().url()).origin !== allowedOrigin) {
      await route.abort();
      return;
    }
    await route.fallback();
  });
});

/** Counts full document loads; client-side route changes do not count. */
function countDocumentLoads(page: Page) {
  let loads = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      loads += 1;
    }
  });
  return () => loads;
}

/**
 * Answers 404 for the landing chunk (both its modulepreload and its import)
 * while the page is on one of its first `staleDocuments` document loads.
 */
async function failLandingChunk(
  page: Page,
  documentLoads: () => number,
  staleDocuments: number,
) {
  await page.route(LANDING_CHUNK, async (route) => {
    if (documentLoads() <= staleDocuments) {
      await route.fulfill({ status: 404, body: "Not Found" });
      return;
    }
    await route.fallback();
  });
}

test("a missing lazy chunk from an old build reloads the page once", async ({
  page,
}) => {
  const documentLoads = countDocumentLoads(page);
  await failLandingChunk(page, documentLoads, 1);

  await page.goto("/");

  await expect(page.locator("#hero-title")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Halaman gagal ditampilkan" }),
  ).toHaveCount(0);
  expect(documentLoads()).toBe(2);
});

test("a chunk missing from the current build does not reload in a loop", async ({
  page,
}) => {
  const documentLoads = countDocumentLoads(page);
  await failLandingChunk(page, documentLoads, Number.POSITIVE_INFINITY);

  await page.goto("/");

  await expect(
    page.getByRole("heading", { name: "Halaman gagal ditampilkan" }),
  ).toBeVisible();
  // Pesan galat asli (bahasa Inggris, alamat berkas) tidak tampil.
  await expect(page.getByText(/dynamically imported|assets\//)).toHaveCount(0);
  await expect(page.locator("#hero-title")).toHaveCount(0);
  expect(documentLoads()).toBe(2);

  await page.getByRole("button", { name: "Muat ulang halaman" }).click();
  await expect.poll(documentLoads).toBe(3);
});
