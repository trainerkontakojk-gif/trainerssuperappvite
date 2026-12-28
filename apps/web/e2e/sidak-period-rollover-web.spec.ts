/**
 * Pergantian tahun periode QA di halaman Data & laporan SIDAK.
 *
 * Periode Januari mulai 16 Desember tahun sebelumnya (Desember tutup tanggal
 * 15 WIB). Sejak 16 Desember, tahun depan harus bisa dipilih dengan bulan
 * Januari saja, dan Januari itu ditandai berjalan. Sampai 15 Desember tahun
 * depan belum ditawarkan. Jam dikunci di tahun yang berbeda supaya tes ini
 * menjaga setiap pergantian tahun, bukan hanya 2026 ke 2027.
 *
 * Hermetik: semua /api dimock oleh harness Data & laporan, tanpa backend.
 */

import { expect, test } from "@playwright/test";
import {
  closeSelect,
  openSelect,
  pickSelect,
  selectTrigger,
} from "./helpers/pickSelect";
import {
  ALL_ROWS,
  type DataRequest,
  assertLocalDevOnlyTarget,
  expectNoApplicationTraffic,
  openReportsData,
  startAudit,
} from "./helpers/sidakReportsDataHarness";

test.describe("SIDAK Data & laporan: pergantian tahun periode", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  for (const year of [2026, 2035]) {
    const next = year + 1;

    test(`16 Desember ${year}: tahun ${next} bisa dipilih dengan Januari saja`, async ({
      page,
    }) => {
      const audit = startAudit();
      const dataRequests: DataRequest[] = [];
      // 10.00 WIB, 16 Desember.
      await openReportsData(
        page,
        audit,
        dataRequests,
        ALL_ROWS,
        undefined,
        undefined,
        undefined,
        new Date(`${year}-12-16T03:00:00.000Z`),
      );

      await pickSelect(page, "Tahun", String(next));
      const endMonth = selectTrigger(page, "Sampai bulan");
      await openSelect(endMonth);
      await expect(page.getByRole("option", { name: "Januari" })).toHaveCount(1);
      await expect(page.getByRole("option", { name: "Februari" })).toHaveCount(0);
      await closeSelect(endMonth);
      await expect(page.getByRole("status").filter({ hasText: "berjalan" })).toHaveText(
        `Data Januari ${next} masih sementara karena periodenya berjalan.`,
      );
      expect(dataRequests).toHaveLength(0);
      expectNoApplicationTraffic(audit);
    });

    test(`15 Desember ${year}: tahun ${next} belum ditawarkan`, async ({
      page,
    }) => {
      const audit = startAudit();
      const dataRequests: DataRequest[] = [];
      // 23.59 WIB, 15 Desember: Desember masih berjalan.
      await openReportsData(
        page,
        audit,
        dataRequests,
        ALL_ROWS,
        undefined,
        undefined,
        undefined,
        new Date(`${year}-12-15T16:59:00.000Z`),
      );

      const yearSelect = selectTrigger(page, "Tahun");
      await openSelect(yearSelect);
      await expect(page.getByRole("option", { name: String(year) })).toHaveCount(1);
      await expect(page.getByRole("option", { name: String(next) })).toHaveCount(0);
      await closeSelect(yearSelect);
      expect(dataRequests).toHaveLength(0);
      expectNoApplicationTraffic(audit);
    });
  }
});
