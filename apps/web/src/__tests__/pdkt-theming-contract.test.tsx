import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// EmailComposer became ReplyComposer + PdktReplyStage in the Oct 2026 stage
// redesign (#61), and the history modal became the PDKT history page (#63).
const targets = [
  "src/routes/pdkt/components/CreateEmailModal.tsx",
  "src/routes/pdkt/components/ReplyComposer.tsx",
  "src/routes/pdkt/components/PdktReplyStage.tsx",
];

describe("PDKT theme contract", () => {
  it("does not use light-only neutral surfaces, borders, or text", () => {
    const lightOnlyNeutral =
      /\b(?:bg|border|text)-(?:white|gray-(?:50|100|200|300|400|500|800|900))\b/;

    for (const relativePath of targets) {
      const source = readFileSync(resolve(process.cwd(), relativePath), "utf8");
      expect(source, relativePath).not.toMatch(lightOnlyNeutral);
    }
  });

  it("uses the shared Dialog primitive for modal backdrops", () => {
    const createModal = readFileSync(
      resolve(process.cwd(), targets[0]),
      "utf8",
    );

    expect(createModal).toContain("<DialogContent");
  });

  it("uses readable light and dark text variants for semantic statuses", () => {
    const inaccessibleStatusText =
      /\btext-(?:amber|blue|emerald|red|rose|sky)-500\b/;

    for (const relativePath of targets) {
      const source = readFileSync(resolve(process.cwd(), relativePath), "utf8");
      expect(source, relativePath).not.toMatch(inaccessibleStatusText);
    }
  });

  it("uses semantic surface and border tokens in every target", () => {
    const semanticSurface = /\bbg-(?:card|background|surface-[a-z-]+)\b/;

    for (const relativePath of targets) {
      const source = readFileSync(resolve(process.cwd(), relativePath), "utf8");
      expect(source, `${relativePath}: surface`).toMatch(semanticSurface);
      expect(source, `${relativePath}: border-border`).toContain(
        "border-border",
      );
    }
  });
});
