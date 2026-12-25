import type {
  SidakRankingOrder,
  SidakRankingPosition,
  TopAgentData,
} from "@trainers/types";

const collator = new Intl.Collator("id", {
  sensitivity: "base",
  numeric: true,
});

type AgentComparator = (left: TopAgentData, right: TopAgentData) => number;

// Nama bukan ukuran kinerja; ID menjadi penjamin terakhir untuk nama identik.
const compareIdentity: AgentComparator = (left, right) =>
  collator.compare(left.nama, right.nama) ||
  (left.agentId < right.agentId ? -1 : left.agentId > right.agentId ? 1 : 0);

/** Quickview dan slide agen: kinerja terbaik berada di atas; identitas tetap A–Z. */
export const compareLeastFindings: AgentComparator = (left, right) =>
  left.defects - right.defects ||
  right.score - left.score ||
  compareIdentity(left, right);

/** Temuan kritikal sengaja tidak ikut menentukan urutan (Fajar, 25 Des 2026). */
const ORDER_COMPARATORS: Record<SidakRankingOrder, AgentComparator> = {
  // Prioritas coaching: yang paling perlu perhatian berada di atas.
  most_findings: (left, right) =>
    right.defects - left.defects ||
    left.score - right.score ||
    compareIdentity(left, right),
  least_findings: compareLeastFindings,
  highest_score: (left, right) =>
    right.score - left.score ||
    left.defects - right.defects ||
    compareIdentity(left, right),
  lowest_score: (left, right) =>
    left.score - right.score ||
    right.defects - left.defects ||
    compareIdentity(left, right),
};

/** Nomor unik berurutan, tanpa memutasi urutan sumber. */
export function assignRanks(
  agents: TopAgentData[],
  compare: AgentComparator,
): Map<string, number> {
  return new Map(
    [...agents].sort(compare).map((agent, index) => [agent.agentId, index + 1]),
  );
}

/**
 * Nomor dan perubahan posisi tiap agen untuk setiap urutan Ranking. Tanpa
 * `previous`, `change` kosong; agen yang tidak ada di `previous` mendapat `null`.
 */
export function rankPositions(
  current: TopAgentData[],
  previous?: TopAgentData[],
): Map<string, Record<SidakRankingOrder, SidakRankingPosition>> {
  const positionsFor = (order: SidakRankingOrder) => {
    const compare = ORDER_COMPARATORS[order];
    const now = assignRanks(current, compare);
    const before = previous && assignRanks(previous, compare);
    return (agentId: string): SidakRankingPosition => {
      const rank = now.get(agentId)!;
      if (!before) return { rank };
      const previousRank = before.get(agentId);
      return {
        rank,
        change: previousRank === undefined ? null : previousRank - rank,
      };
    };
  };
  const most = positionsFor("most_findings");
  const least = positionsFor("least_findings");
  const highest = positionsFor("highest_score");
  const lowest = positionsFor("lowest_score");
  return new Map(
    current.map(({ agentId }) => [
      agentId,
      {
        most_findings: most(agentId),
        least_findings: least(agentId),
        highest_score: highest(agentId),
        lowest_score: lowest(agentId),
      },
    ]),
  );
}
