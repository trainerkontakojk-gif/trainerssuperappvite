import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import base from "./playwright.config";
import { E2E_WEB_SERVER_ENV } from "./e2e/helpers/e2eTargets";

/**
 * CI run of the hermetic browser specs (`web-e2e-hermetic` in ci.yml): every
 * /api is mocked, so no backend, database, or secret is involved.
 *
 * Faster than playwright.config.ts for three reasons, measured in
 * docs/catatan-teknis/ci-cepat.md: the pages come from a bundled build instead
 * of the Vite dev server, tests run side by side, and no trace is recorded.
 * Each test mocks its own page, so order and neighbours do not matter.
 *
 * Desktop specs: the list in e2e/hermetic-specs.txt. Phone: every @hp test,
 * found by its tag, so a new one joins without a list.
 */
const e2eDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "e2e");

const desktopSpecs = readFileSync(
  path.join(e2eDir, "hermetic-specs.txt"),
  "utf8",
)
  .split("\n")
  .map((line) => line.replace(/#.*/, "").trim())
  .filter(Boolean);

const specFiles = readdirSync(e2eDir).filter((name) =>
  name.endsWith(".spec.ts"),
);
const missing = desktopSpecs.filter((name) => !specFiles.includes(name));
if (missing.length > 0)
  throw new Error(
    `e2e/hermetic-specs.txt names missing specs: ${missing.join(", ")}`,
  );

// Only files that mention @hp are loaded: some real-backend specs read
// apps/api/.env.integration on load, and that file does not exist in CI.
const phoneSpecs = specFiles.filter(
  (name) =>
    !/-(api|real-backend)\.spec\.ts$/.test(name) &&
    readFileSync(path.join(e2eDir, name), "utf8").includes("@hp"),
);

const specsFor: Record<string, string[]> = {
  chromium: desktopSpecs,
  hp: phoneSpecs,
};

export default defineConfig({
  ...base,
  fullyParallel: true,
  // Tes ini mengimpor file sumber (/src/...), yang tidak ada di hasil build.
  grepInvert: /@dev-server/,
  workers: 4,
  use: { ...base.use, trace: "off" },
  projects: base.projects!.map((project) => ({
    ...project,
    testMatch: specsFor[project.name!]!.map((name) => `**/${name}`),
  })),
  webServer: {
    ...(base.webServer as Exclude<
      typeof base.webServer,
      unknown[] | undefined
    >),
    command: "pnpm --filter @trainers/web run e2e:serve-build",
    env: E2E_WEB_SERVER_ENV,
  },
});
