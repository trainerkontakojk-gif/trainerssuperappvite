#!/usr/bin/env node
// Review dates for agent rules, review instructions, and skipped tests, so
// none of them goes stale unseen.
//
// 1. Every rule bullet in AGENTS.md ends with
//      <!-- added: YYYY-MM-DD; why: <reason or PR>; review: YYYY-MM-DD -->
//    A missing or malformed marker fails. A review date in the past only
//    warns: extend the date if the rule still helps, or delete the rule and
//    log it in docs/decisions.md.
// 2. Every unconditional skip or fixme in a test file (test.skip("title"),
//    test.skip(true, ...), test.skip(), describe.skip(...), test.fixme(...))
//    carries a comment on the same line or the line above:
//      // skip-until: YYYY-MM-DD <reason>
//    at most 90 days ahead. A missing marker or a date in the past fails, so
//    no test stays skipped forever. A conditional skip that names a missing
//    prerequisite (test.skip(!process.env.X, "needs X")) needs no marker.
// 3. Every section of REVIEW.md that holds rule bullets ends its heading with
//      <!-- tinjau ulang: YYYY-MM-DD -->
//    A missing or malformed date fails. A date in the past only warns: check
//    the section against the code, then set the date about six months ahead.
//
// Usage: node scripts/check-review-dates.mjs [--today YYYY-MM-DD]
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const todayArg = process.argv.indexOf("--today");
const today =
  todayArg > -1 ? process.argv[todayArg + 1] : new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) {
  console.error(`check-review-dates: bad --today value '${today}'`);
  process.exit(2);
}
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (d) => DATE.test(d) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const daysBetween = (a, b) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

const failures = [];
const warnings = [];
const github = !!process.env.GITHUB_ACTIONS;

// 3. REVIEW.md section dates. Checked first and reported as one warning,
// because GitHub shows at most ten warnings per step.
const SECTION_MARKER = /<!--\s*tinjau ulang:\s*(\S*)\s*-->\s*$/;
const reviewLines = readFileSync("REVIEW.md", "utf8").split("\n");
const pastSections = [];
reviewLines.forEach((text, i) => {
  if (!/^#+ /.test(text)) return;
  const rest = reviewLines.slice(i + 1);
  const next = rest.findIndex((l) => /^#+ /.test(l));
  const body = next === -1 ? rest : rest.slice(0, next);
  if (!body.some((l) => l.startsWith("- "))) return;
  const date = SECTION_MARKER.exec(text)?.[1];
  if (!date || !isRealDate(date)) {
    failures.push(
      `[review-section] REVIEW.md:${i + 1}: ${text}\n    end the heading with <!-- tinjau ulang: YYYY-MM-DD --> (about six months ahead)`,
    );
  } else if (date < today) {
    const title = text.replace(/^#+ /, "").replace(SECTION_MARKER, "").trim();
    pastSections.push({ line: i + 1, label: `${title} (${date})` });
  }
});
if (pastSections.length) {
  warnings.push({
    file: "REVIEW.md",
    line: pastSections[0].line,
    msg: `Tanggal tinjau REVIEW.md sudah lewat: ${pastSections.map((s) => s.label).join(", ")}. Cocokkan isinya dengan kode, lalu majukan tanggalnya sekitar enam bulan.`,
  });
}

// 1. AGENTS.md rule markers.
const RULE_MARKER = /<!--\s*added:\s*([^;]*?)\s*;\s*why:\s*([^;]*?)\s*;\s*review:\s*([^\s;]*?)\s*-->\s*$/;
readFileSync("AGENTS.md", "utf8")
  .split("\n")
  .forEach((text, i) => {
    if (!text.startsWith("- ")) return;
    const where = `AGENTS.md:${i + 1}`;
    const m = RULE_MARKER.exec(text);
    if (!m) {
      failures.push(
        `[rule-marker] ${where}: ${text.slice(0, 70)}...\n    end the rule with <!-- added: YYYY-MM-DD; why: <reason or PR>; review: YYYY-MM-DD --> (review about six months after added)`,
      );
      return;
    }
    const [, added, why, review] = m;
    if (!isRealDate(added) || !isRealDate(review) || !why || review <= added) {
      failures.push(
        `[rule-marker] ${where}: marker needs real dates, a reason, and a review date after the added date`,
      );
      return;
    }
    if (review < today) {
      warnings.push({
        file: "AGENTS.md",
        line: i + 1,
        msg: `review date ${review} has passed: extend it if the rule still helps, or delete the rule and log that in docs/decisions.md`,
      });
    }
  });

// 2. Skipped tests.
const ROOTS = ["apps", "packages", "scripts"];
const SKIP_DIRS = new Set(["node_modules", "dist", "build", "test-results", "playwright-report", ".turbo"]);
const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
const UNCONDITIONAL =
  /\b(?:test|it|describe)(?:\.describe)?\.(?:skip|fixme)\s*\(\s*(?:["'`]|true\b|\))|\b(?:test|it|describe)(?:\.describe)?\.fixme\s*\(/;
const SKIP_MARKER = /skip-until:\s*(\d{4}-\d{2}-\d{2})\s*[-—–:]?\s*(\S.*)?$/;

function* walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    const st = statSync(path);
    if (st.isDirectory()) yield* walk(path);
    else if (TEST_FILE.test(name)) yield path;
  }
}

for (const root of ROOTS) {
  for (const file of walk(root)) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((text, i) => {
      const marker = SKIP_MARKER.exec(text) ?? null;
      if (marker) {
        const [, until, reason] = marker;
        const where = `${file}:${i + 1}`;
        if (!isRealDate(until) || !reason?.trim()) {
          failures.push(`[skip-until] ${where}: write 'skip-until: YYYY-MM-DD <reason>'`);
        } else if (until < today) {
          failures.push(
            `[skip-until] ${where}: expired on ${until}. Fix the test or the code and remove the skip, or delete the test (deleting needs Fajar's OK)`,
          );
        } else if (daysBetween(today, until) > 90) {
          failures.push(`[skip-until] ${where}: ${until} is more than 90 days away; pick a nearer date`);
        }
      }
      if (!UNCONDITIONAL.test(text)) return;
      const hasMarker = SKIP_MARKER.test(text) || SKIP_MARKER.test(lines[i - 1] ?? "");
      if (!hasMarker) {
        failures.push(
          `[skip-until] ${file}:${i + 1}: ${text.trim()}\n    an unconditional skip or fixme needs '// skip-until: YYYY-MM-DD <reason>' on this line or the line above (at most 90 days ahead, with Fajar's OK), or a condition that names a missing prerequisite`,
        );
      }
    });
  }
}

for (const w of warnings) {
  if (github) console.log(`::warning file=${w.file},line=${w.line}::${w.msg}`);
  else console.warn(`warning: ${w.file}:${w.line}: ${w.msg}`);
}
if (failures.length) {
  console.error(`check-review-dates: ${failures.length} problem(s)\n`);
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(
  `check-review-dates: ok (${today}; ${warnings.length} warning(s) for passed review dates)`,
);
