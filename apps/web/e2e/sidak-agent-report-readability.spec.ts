/**
 * SIDAK agent report — format menu dan keterbacaan unduhan HTML dan Excel.
 *
 * Unduhan lewat menu menggunakan API dan auth sintetis. Dokumen HTML
 * kemudian dibuka secara offline dengan guard egress.
 */

import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import {
  AGENT_NAME,
  CLEAN_SESSION_TICKET,
  FORMULA_SAMPLES,
  INDICATOR_NAME,
  LONG_TEXT_AGENT_ID,
  LONG_TEXT_AGENT_NAME,
  MULTILINE_FINDING_LINES,
  REAL_TICKET,
  YEAR,
  assertLocalDevOnlyTarget,
  drainAudits,
  exportFromMenu,
  formatAudit,
  openAgentDetail,
  readReportOffline,
  startAudit,
} from "./helpers/sidakAgentReportFixture";

/** Token mentah yang tidak boleh lagi muncul di laporan manusiawi. */
const RAW_TOKENS = [
  "01/2026",
  "02/2026",
  "non_critical",
  "Layanan CALL",
  "Score Deduction",
  "NC Score",
  "CR Score",
  "backend",
  "clean session",
  "Grafik menampilkan",
];

const XLSX_SHEETS = [
  "Ringkasan",
  "Skor Bulanan",
  "Temuan",
  "Tiket",
  "Akar Masalah",
  "Tren Temuan",
  "Perbandingan",
];

async function loadWorkbook(path: string): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(path);
  return workbook;
}

function sheetRows(sheet: ExcelJS.Worksheet): unknown[][] {
  const rows: unknown[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = row.values as unknown[];
    rows.push(values.slice(1));
  });
  return rows;
}

function allCells(workbook: ExcelJS.Workbook): ExcelJS.Cell[] {
  const cells: ExcelJS.Cell[] = [];
  workbook.eachSheet((sheet) => {
    sheet.eachRow({ includeEmpty: false }, (row) => {
      row.eachCell({ includeEmpty: false }, (cell) => cells.push(cell));
    });
  });
  return cells;
}

test.describe("SIDAK agent report: keterbacaan laporan unduhan", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test.afterEach(() => {
    for (const audit of drainAudits()) console.log(formatAudit(audit));
  });

  test("Menu Unduh Laporan menawarkan lima format aktif dengan satu PDF", async ({
    page,
  }) => {
    const audit = startAudit();
    await openAgentDetail(page, audit);
    await page.getByRole("button", { name: "Unduh Laporan" }).click();
    const items = page.getByRole("menuitem");
    await expect(items).toHaveCount(5);
    const labels = (await items.allInnerTexts()).map((text) =>
      text.split("\n")[0].trim(),
    );
    expect(labels).toEqual([
      "Excel (.xlsx)",
      "HTML Interaktif",
      "HTML Statis",
      "Slide (PPTX)",
      "Slide (PDF 16:9)",
    ]);
  });

  test("Excel: workbook asli dengan sheet bernama, header beku, angka sebagai angka, dan label manusiawi", async ({
    page,
  }) => {
    const audit = startAudit();
    await openAgentDetail(page, audit);
    const file = await exportFromMenu(page, "Excel", "xlsx");

    expect(file.filename).toBe(`Laporan_Audit_${AGENT_NAME}_${YEAR}.xlsx`);
    // Zip magic `PK\x03\x04`, tanpa BOM teks.
    expect(file.bytes.subarray(0, 4).toString("latin1")).toBe("PK\u0003\u0004");

    const workbook = await loadWorkbook(file.path);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(XLSX_SHEETS);

    const summary = sheetRows(workbook.getWorksheet("Ringkasan")!);
    const summaryText = summary.flat().map(String).join("\n");
    expect(summaryText).toContain(AGENT_NAME);
    expect(summaryText).toContain("Call");
    expect(summaryText).toContain("Kesimpulan Utama");
    expect(summaryText).toContain("di bawah target 95");

    const monthly = workbook.getWorksheet("Skor Bulanan")!;
    const monthlyRows = sheetRows(monthly);
    expect(monthlyRows[0]).toEqual([
      "Bulan",
      "Skor Final",
      "Skor Non-Critical",
      "Skor Critical",
      "Sesi",
      "Temuan",
      "Status",
    ]);
    expect(monthlyRows[1].slice(0, 6)).toEqual([
      "Januari 2026",
      82,
      84,
      80,
      1,
      0,
    ]);
    expect(monthly.getRow(1).font?.bold).toBe(true);
    expect(monthly.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });

    const findings = sheetRows(workbook.getWorksheet("Temuan")!);
    expect(findings[0]).toEqual([
      "Bulan",
      "No Tiket",
      "Parameter",
      "Kategori",
      "Nilai",
      "Keterangan Nilai",
      "Ketidaksesuaian",
      "Sebaiknya",
    ]);
    const realRow = findings.find((row) => row[1] === REAL_TICKET);
    expect(realRow).toBeDefined();
    expect(realRow?.slice(0, 6)).toEqual([
      "Februari 2026",
      REAL_TICKET,
      INDICATOR_NAME,
      "Critical",
      1,
      "Tidak Sesuai",
    ]);

    const everything = allCells(workbook)
      .map((cell) => String(cell.value ?? ""))
      .join("\n");
    expect(everything).not.toContain(CLEAN_SESSION_TICKET);
    for (const token of ["01/2026", "non_critical", "Score Deduction"]) {
      expect(everything, `token mentah ${token}`).not.toContain(token);
    }
  });

  test("Excel: teks temuan berawalan pemicu formula tetap sel teks, tidak pernah formula", async ({
    page,
  }) => {
    const audit = startAudit();
    await openAgentDetail(page, audit, {
      id: LONG_TEXT_AGENT_ID,
      name: LONG_TEXT_AGENT_NAME,
    });
    const file = await exportFromMenu(page, "Excel", "xlsx-formula");
    const workbook = await loadWorkbook(file.path);

    const cells = allCells(workbook);
    const formulas = cells.filter(
      (cell) => cell.type === ExcelJS.ValueType.Formula,
    );
    expect(
      formulas.map((cell) => cell.address),
      "sel formula",
    ).toEqual([]);
    for (const sample of FORMULA_SAMPLES) {
      const match = cells.find((cell) => cell.value === sample.value);
      expect(match, `sampel ${sample.value} hilang`).toBeDefined();
      expect(match?.type).toBe(ExcelJS.ValueType.String);
    }
  });

  test("HTML Statis: kesimpulan di awal, label manusiawi, cakupan tidak berulang, dan warna perbandingan benar", async ({
    page,
    browser,
  }) => {
    const audit = startAudit();
    await openAgentDetail(page, audit);
    const file = await exportFromMenu(page, "HTML Statis", "html-readability");
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    try {
      const report = await readReportOffline(context, file);
      const doc = report.page;

      // Kesimpulan adalah seksi PERTAMA setelah identitas.
      const firstHeading = doc.locator("h2").first();
      await expect(firstHeading).toHaveText("Kesimpulan Utama");
      const highlights = doc.locator("[data-report-highlights] li");
      expect(await highlights.count()).toBeGreaterThanOrEqual(3);
      const highlightText = (await highlights.allInnerTexts()).join("\n");
      expect(highlightText).toContain("Februari 2026");
      expect(highlightText).toContain("di bawah target 95");
      expect(highlightText).toContain("Fokus coaching");

      const text = report.state.text;
      for (const token of RAW_TOKENS) {
        expect(text, `token mentah "${token}"`).not.toContain(token);
      }
      expect(text).toContain("Layanan Call");
      expect(text).toContain("Januari 2026");

      // Cakupan dinyatakan sekali di header; seksi hanya menulis cakupan yang
      // berbeda (tiket, akar masalah, perbandingan).
      expect(await doc.locator(".section-scope").count()).toBeLessThanOrEqual(
        3,
      );

      // Agen 1 temuan vs rata-rata tim 2 → lebih baik → hijau (ok), bukan merah.
      const totalRow = doc
        .locator("table", {
          has: doc.locator("caption", { hasText: "Perbandingan" }),
        })
        .locator("tr", { hasText: "Total Temuan" });
      await expect(totalRow.locator("td.tone-ok").first()).toBeVisible();
      await expect(totalRow.locator("td.tone-bad")).toHaveCount(0);

      // Grafik skor: garis target, dan tidak ada lagi tabel data per grafik.
      expect(await doc.locator("[data-target-line]").count()).toBe(3);
      expect(text).not.toContain("Data skor —");

      // Tren per parameter adalah tabel, bukan grafik spaghetti.
      await expect(
        doc.locator("caption", { hasText: "Temuan per Parameter" }),
      ).toHaveCount(1);
      expect(await doc.locator('[data-chart-figure="parameter"]').count()).toBe(
        0,
      );

      // Temuan dikelompokkan per parameter; nomor tiket tetap ada.
      const group = doc.locator(`[data-finding-group="${INDICATOR_NAME}"]`);
      await expect(group).toHaveCount(1);
      await expect(group).toContainText(REAL_TICKET);
      expect(text).not.toContain(CLEAN_SESSION_TICKET);
    } finally {
      await context.close();
    }
  });

  test("Catatan temuan multi-baris tetap terbaca di HTML dan Excel", async ({
    page,
    browser,
  }) => {
    const audit = startAudit();
    await openAgentDetail(page, audit, {
      id: LONG_TEXT_AGENT_ID,
      name: LONG_TEXT_AGENT_NAME,
    });
    const [firstLine, secondBlock] = MULTILINE_FINDING_LINES;
    const [secondLine] = secondBlock.split("\n");

    // HTML: baris baru tampil sebagai baris baru.
    const html = await exportFromMenu(page, "HTML Statis", "multibaris-html");
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    try {
      const report = await readReportOffline(context, html);
      const cell = report.page.locator("dd", { hasText: firstLine });
      await expect(cell).toHaveCount(1);
      const rendered = await cell.innerText();
      expect(rendered).toContain(`${firstLine}\n${secondLine}`);
    } finally {
      await context.close();
    }

    // Excel: teks asli tersimpan utuh, termasuk pemisah barisnya.
    const xlsx = await exportFromMenu(page, "Excel", "multibaris-xlsx");
    const workbook = await loadWorkbook(xlsx.path);
    // Format XML xlsx menyimpan pemisah baris sebagai `\n`; isi barisnya utuh.
    const original = MULTILINE_FINDING_LINES.join("\n");
    expect(
      allCells(workbook).some((cell) => cell.value === original),
      "catatan multi-baris tidak tersimpan utuh di Excel",
    ).toBe(true);
  });
});
