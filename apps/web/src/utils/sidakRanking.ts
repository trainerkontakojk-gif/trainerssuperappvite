import type { SidakRankedAgent, SidakRankingOrder } from "@trainers/types";
import { writeFlatExcel } from "../lib/excel-utils";

export const NO_TEAM_LABEL = "Tanpa tim";

/** Teks bila ranking tidak punya periode pembanding (tidak pernah kosong). */
export const NO_COMPARISON_LABEL = "Tanpa pembanding";

/** Urutan tabel Ranking: empat urutan angka dari API, atau nama. */
export type RankingSort = SidakRankingOrder | "name_asc" | "name_desc";

const ORDER_SENTENCE: Record<RankingSort, string> = {
  most_findings: "temuan terbanyak, lalu skor QA terendah",
  least_findings: "temuan paling sedikit, lalu skor QA tertinggi",
  highest_score: "skor QA tertinggi, lalu temuan paling sedikit",
  lowest_score: "skor QA terendah, lalu temuan terbanyak",
  name_asc: "nama A–Z",
  name_desc: "nama Z–A",
};

export const rankingSortSentence = (sort: RankingSort) =>
  `Urutan: ${ORDER_SENTENCE[sort]}.`;

/** Urutan nama tidak punya posisi yang naik atau turun. */
export const isNameSort = (sort: RankingSort) =>
  sort === "name_asc" || sort === "name_desc";

/** Naik di urutan terbaik = membaik; di urutan yang perlu perhatian = memburuk. */
export function rankChangeTone(
  sort: RankingSort,
  change: number | null | undefined,
): "ok" | "bad" | null {
  if (!change) return null;
  const bestFirst = sort === "least_findings" || sort === "highest_score";
  return change > 0 === bestFirst ? "ok" : "bad";
}

/** Baris yang tampil; `rank` dan `rankChange` mengikuti urutan yang dipilih. */
export function sortRankings(
  agents: SidakRankedAgent[],
  sort: RankingSort,
): SidakRankedAgent[] {
  if (sort === "name_asc" || sort === "name_desc") {
    const collator = new Intl.Collator("id", {
      sensitivity: "base",
      numeric: true,
    });
    const direction = sort === "name_asc" ? 1 : -1;
    return [...agents]
      .sort((a, b) => direction * collator.compare(a.nama, b.nama))
      .map((agent, index) => ({
        ...agent,
        rank: index + 1,
        rankChange: undefined,
      }));
  }
  return agents
    .map((agent) => ({
      ...agent,
      rank: agent.positions[sort].rank,
      rankChange: agent.positions[sort].change,
    }))
    .sort((a, b) => a.rank - b.rank);
}

/** Label perubahan posisi; tanpa periode pembanding ditulis apa adanya. */
export function rankChangeLabel(
  rankChange: number | null | undefined,
): string {
  if (rankChange === undefined) return NO_COMPARISON_LABEL;
  if (rankChange === null) return "Baru";
  if (rankChange > 0) return `Naik ${rankChange}`;
  if (rankChange < 0) return `Turun ${Math.abs(rankChange)}`;
  return "Tetap";
}

/** Unduh baris ranking yang tampil sebagai .xlsx, angka tetap angka. */
export async function downloadRankingXlsx(options: {
  agents: SidakRankedAgent[];
  sort: RankingSort;
  fileName: string;
}): Promise<void> {
  const rows = options.agents.map((agent) => ({
    Peringkat: agent.rank,
    Agen: agent.nama,
    Tim: agent.tim?.trim() || NO_TEAM_LABEL,
    Batch: agent.batch ?? "",
    Temuan: agent.defects,
    "Skor QA": Math.round(agent.score * 10) / 10,
    Kritikal: agent.criticalFindings ?? 0,
    ...(isNameSort(options.sort)
      ? {}
      : { "Perubahan posisi": rankChangeLabel(agent.rankChange) }),
  }));
  await writeFlatExcel("Ranking", rows, options.fileName);
}
