# PDF telaah simulasi = tampilan aplikasi (KETIK, PDKT, Telefun)

Lane C (web-only, three modules, no API/schema change). Requested by Fajar on 2026-12-07.

## Requirement

- "Unduh PDF" on the KETIK, PDKT, and Telefun review stages produces a PDF that looks like the review screen, not a separately drawn jsPDF layout.
- Chosen approach (Fajar): print stylesheet. The button opens the browser print dialog; the user saves as PDF. Text stays selectable.
- The printout contains the whole review: score, every section (including closed `<details>`), the full transcript or email pair, and for Telefun the trainer notes. App chrome (sidebar, stage header buttons, jump nav, audio player) does not print. Scroll panes do not clip.
- Prints in the light theme with backgrounds kept; the default file name stays `<module>_telaah_<id>`.
- The button stays disabled while the review is not complete, as before.

## Design

- `apps/web/src/lib/printReviewPage.ts`: `printReviewPage(root, fileName)` marks `root` with `data-print-root`, opens closed `<details>` inside it, switches off `.dark`, sets `document.title` to the file name, calls `window.print()`, and restores everything on `afterprint`.
- `apps/web/src/index.css` `@media print`: when a `[data-print-root]` exists, hide every element that is neither the root, inside it, nor an ancestor of it; release ancestors' height/overflow/position; release scroll panes and `max-h-*` inside the root; keep backgrounds with `print-color-adjust: exact`; A4 `@page`.
- Each stage marks print-only noise with Tailwind `print:hidden` and shows the hidden review pane before printing.
- Telefun: the trainer notes load lazily. Printing goes through an explicit `idle | preparing` reducer: open + load the notes, print once both requests settle and the annotator has mounted; a load failure shows the existing error and does not print.
- Remove the jsPDF review generators (`sessionReviewPdf.ts`, `ketikReviewPdf.ts`, `pdktReviewPdf.ts`, `telefunReviewPdf.ts`, `useKetikReviewPdf.ts`) and their download E2E specs, replaced by print E2E specs.

## Tasklist

1. RED: print E2E per module — stub `window.print`, click "Unduh PDF", assert it was called with the expected title, then `page.pdf()` under print media and read back: review + transcript text present, closed-section text present, chrome text ("Latihan lagi") absent.
2. GREEN: helper, CSS, per-stage wiring.
3. Remove superseded jsPDF review code and specs.
4. Web typecheck + lint, focused E2E, thermo-nuclear review.
