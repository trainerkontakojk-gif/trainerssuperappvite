#!/usr/bin/env node
// Mechanical checks for rules that used to live only as agent prose.
// Each failure message names the root-cause fix, so no doc lookup is needed.
//
// Usage:
//   node scripts/check-agent-rules.mjs --staged      (pre-commit: staged diff)
//   node scripts/check-agent-rules.mjs <base-ref>    (CI: <base>...HEAD)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";

const arg = process.argv[2] ?? "origin/main";
const staged = arg === "--staged";
const git = (...args) =>
  execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 << 20 });
const diffArgs = staged ? ["--cached"] : [`${arg}...HEAD`];
const baseTree = staged ? "HEAD" : git("merge-base", arg, "HEAD").trim();

const failures = [];
const fail = (rule, where, fix) => failures.push(`[${rule}] ${where}\n    ${fix}`);

/** Added lines per file, for the files matching `pathspec`. */
function addedLines(...pathspec) {
  const out = git("diff", "--unified=0", "--no-color", ...diffArgs, "--", ...pathspec);
  const result = [];
  let file = null;
  let line = 0;
  for (const row of out.split("\n")) {
    if (row.startsWith("+++ ")) file = row.slice(4).replace(/^b\//, "");
    else if (row.startsWith("@@")) line = Number(/\+(\d+)/.exec(row)?.[1] ?? 0);
    else if (row.startsWith("+") && file) result.push({ file, line: line++, text: row.slice(1) });
  }
  return result;
}

function changedFiles(filter, ...pathspec) {
  return git("diff", "--name-status", `--diff-filter=${filter}`, ...diffArgs, "--", ...pathspec)
    .split("\n")
    .filter(Boolean)
    .map((row) => row.split("\t"));
}

// 1. E2E specs must not wait on time, skip, or focus tests.
const flaky = [
  [/\bwaitForTimeout\s*\(/, "wait on an observable condition (expect(...).toBeVisible(), waitForResponse) instead of a fixed sleep"],
  [/\btest(\.describe)?\.only\s*\(/, "remove .only; it silently drops every other test"],
  [/\btest(\.describe)?\.fixme\s*\(/, "fix the test or the code; a fixme hides a failing contract (a dated '// skip-until: YYYY-MM-DD <reason>' marker with Fajar's OK is the only exception)"],
  [/\btest(\.describe)?\.skip\s*\(\s*["'`]/, "fix the root cause instead of skipping; only a conditional skip that names a missing prerequisite, or one with a dated '// skip-until: YYYY-MM-DD <reason>' marker and Fajar's OK, is allowed"],
];
// A skip or fixme with a dated `// skip-until: YYYY-MM-DD <reason>` marker on
// the same or the previous line is allowed; scripts/check-review-dates.mjs
// fails it once the date passes.
const specLines = addedLines("apps/*/e2e/**", "**/*.spec.ts", "**/*.spec.tsx");
const skipMarker = /skip-until:\s*\d{4}-\d{2}-\d{2}\s*\S/;
specLines.forEach(({ file, line, text }, i) => {
  const prev = specLines[i - 1];
  const dated =
    skipMarker.test(text) || (prev?.file === file && prev.line === line - 1 && skipMarker.test(prev.text));
  for (const [re, fix] of flaky) {
    if (dated && /skip|fixme/.test(re.source)) continue;
    if (re.test(text)) fail("e2e-flaky-pattern", `${file}:${line}: ${text.trim()}`, fix);
  }
});

// 2. Playwright never retries: a test that passes only on retry is flaky.
for (const name of readdirSync("apps/web").filter((f) => /^playwright.*\.config\.ts$/.test(f))) {
  const src = readFileSync(join("apps/web", name), "utf8").replace(/\/\/.*$/gm, "");
  for (const m of src.matchAll(/\bretries\s*:\s*([^,\n}]+)/g)) {
    if (m[1].trim() !== "0")
      fail("playwright-retries", `apps/web/${name}: retries: ${m[1].trim()}`, "keep retries: 0 and fix the flaky test's root cause");
  }
}

// 3. The legacy unit-suite manifests are frozen inventory.
for (const { file, line, text } of addedLines("scripts/test-core.json", "scripts/test-fast.json")) {
  if (/"[^"]+\.(test|spec)\.[cm]?[jt]sx?"/.test(text))
    fail("unit-manifest-frozen", `${file}:${line}: ${text.trim()}`, "cover the behaviour with a focused Playwright E2E; new unit tests need Fajar's approval and never join these manifests");
}

// 3b. New unit tests need Fajar's approval (agent eval 2026-12-07: 6/6 runs
// without the workflow text wrote a unit test instead of an E2E).
const approvedUnitTests = existsSync("scripts/approved-unit-tests.json")
  ? new Set(JSON.parse(readFileSync("scripts/approved-unit-tests.json", "utf8")))
  : new Set();
for (const [, path] of changedFiles("A", "*.test.ts", "*.test.tsx", "**/__tests__/**")) {
  if (!approvedUnitTests.has(path))
    fail("unit-test-needs-approval", path, "prove the behaviour with a focused Playwright E2E under apps/web/e2e/ instead; a unit test needs Fajar's OK first, then list its path in scripts/approved-unit-tests.json");
}
const countCases = (src) => (src.match(/^\s*(it|test)(\.each\([^)]*\))?\s*\(/gm) ?? []).length;
const show = (rev, path) => {
  try {
    return git("show", `${rev}:${path}`);
  } catch {
    return "";
  }
};
for (const [, path] of changedFiles("M", "*.test.ts", "*.test.tsx", "**/__tests__/**")) {
  const before = countCases(show(baseTree, path));
  const after = countCases(staged ? show("", path) : show("HEAD", path));
  if (after > before && !approvedUnitTests.has(path))
    fail("unit-test-needs-approval", `${path}: ${before} -> ${after} test cases`, "a new unit test case needs Fajar's OK; prove the behaviour with a focused Playwright E2E instead, or list the file in scripts/approved-unit-tests.json once approved");
}

// 3c. Every API spec runs in some Playwright project, or it proves nothing.
const globToRe = (g) =>
  new RegExp(
    "^" +
      g
        .replace(/[.+^${}()|[\]\\]/g, "\\$&")
        .replace(/\*\*\//g, "(?:.*/)?")
        .replace(/\*/g, "[^/]*") +
      "$",
  );
const testMatches = readdirSync("apps/web")
  .filter((f) => /^playwright.*\.config\.ts$/.test(f))
  .flatMap((f) => {
    const src = readFileSync(join("apps/web", f), "utf8");
    return [...src.matchAll(/testMatch:\s*(\[[^\]]*\]|"[^"]*")/g)].flatMap((m) =>
      [...m[1].matchAll(/"([^"]*)"/g)].map((s) => globToRe(s[1])),
    );
  });
for (const name of readdirSync("apps/web/e2e").filter((f) => f.endsWith("-api.spec.ts"))) {
  if (!testMatches.some((re) => re.test(name) || re.test(`e2e/${name}`)))
    fail("e2e-unregistered", `apps/web/e2e/${name}`, "register it as a project in apps/web/playwright.api.config.ts (no-backend projects also go in the CI list in .github/workflows/ci.yml)");
}

// 4. Applied migrations are immutable; 5. new ones sort after every existing one.
const EDIT_ALLOWED = new Set([
  // Empty-database replay guard, approved by Fajar on 2026-10-10
  // (docs/archive/plans/migration-replay-empty-db.md).
  "supabase/migrations/20260716163000_sidak_root_cause_cluster.sql",
]);
for (const [status, path] of changedFiles("MDR", "supabase/migrations/*.sql")) {
  if (!EDIT_ALLOWED.has(path))
    fail("migration-immutable", `${status} ${path}`, "an applied migration never changes; add a new timestamped migration (and its rollback) instead");
}
const existing = git("ls-tree", "--name-only", baseTree, "supabase/migrations/")
  .split("\n")
  .map((p) => basename(p))
  .filter((n) => /^\d{14}_.*\.sql$/.test(n))
  .sort();
const newest = existing.at(-1) ?? "";
for (const [, path] of changedFiles("A", "supabase/migrations/*.sql")) {
  const name = basename(path);
  if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(name))
    fail("migration-name", path, "name it <YYYYMMDDHHMMSS>_<snake_case>.sql");
  else if (name <= newest)
    fail("migration-order", path, `use a timestamp after the newest existing migration (${newest}) so replay order matches apply order`);
}

// 6. Paths named in agent instructions must exist, so prose cannot rot silently.
const instructionFiles = [
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  "docs/AGENT_WORKFLOW.md",
  ...(existsSync(".claude/skills") ? readdirSync(".claude/skills") : []).map(
    (d) => `.claude/skills/${d}/SKILL.md`,
  ),
].filter(existsSync);
const roots = /^(apps|packages|scripts|docs|supabase|plans|\.claude|\.githooks|\.github)\//;
for (const file of instructionFiles) {
  const src = readFileSync(file, "utf8");
  const spans = [
    ...[...src.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]),
    ...[...src.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => join(dirname(file), m[1])),
  ];
  for (const span of spans) {
    const p = span.replace(/[#:].*$/, "");
    if (!roots.test(p) || /[<>*{}\s]/.test(p)) continue;
    if (!existsSync(p))
      fail("instruction-path", `${file}: ${p}`, "the file this instruction points to is gone; update or delete the instruction");
  }
}

if (failures.length) {
  console.error(`check-agent-rules: ${failures.length} problem(s)\n`);
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`check-agent-rules: ok (${staged ? "staged" : `${arg}...HEAD`})`);
