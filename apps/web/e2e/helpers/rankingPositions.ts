import type { PhotoFrameValue, SidakRankingOrder, SidakRankingPosition } from "@trainers/types";

type Row = { nama: string; defects: number; score: number; rank?: number; rankChange?: number | null; foto_url?: string | null; photo_frame?: PhotoFrameValue | null };

const COMPARE: Record<SidakRankingOrder, (a: Row, b: Row) => number> = {
  most_findings: (a, b) => b.defects - a.defects || a.score - b.score,
  least_findings: (a, b) => a.defects - b.defects || b.score - a.score,
  highest_score: (a, b) => b.score - a.score || a.defects - b.defects,
  lowest_score: (a, b) => a.score - b.score || b.defects - a.defects,
};

/**
 * Melengkapi baris contoh `/sidak/ranking` dengan `positions` seperti kiriman
 * API. Tanpa `changes`, perubahan di urutan bawaan memakai `rankChange` baris
 * dan urutan lain "Tetap" (atau tanpa pembanding bila `rankChange` kosong).
 */
export function withPositions<T extends Row>(
  rows: T[],
  changes: Partial<Record<SidakRankingOrder, Record<string, number | null>>> = {},
) {
  const result = rows.map((row) => ({
    ...row,
    foto_url: row.foto_url ?? null,
    photo_frame: row.photo_frame ?? null,
    positions: {} as Record<SidakRankingOrder, SidakRankingPosition>,
  }));
  for (const order of Object.keys(COMPARE) as SidakRankingOrder[]) {
    [...result]
      .sort((a, b) => COMPARE[order](a, b) || a.nama.localeCompare(b.nama, "id"))
      .forEach((row, index) => {
        const fallback =
          order === "most_findings" || row.rankChange == null ? row.rankChange : 0;
        const change = changes[order]?.[row.nama];
        row.positions[order] = {
          rank: index + 1,
          change: change === undefined ? fallback : change,
        };
      });
  }
  return result.map((row) => ({
    ...row,
    rank: row.positions.most_findings.rank,
    rankChange: row.positions.most_findings.change,
  }));
}
