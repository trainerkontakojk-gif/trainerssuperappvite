import type { AgentComparisonTable } from "@trainers/types";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Props {
  comparisonTable?: AgentComparisonTable;
  embedded?: boolean;
}

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

function formatNumber(value: number): string {
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 2,
  }).format(value);
}

function calculateDeltaPercent(
  agentCount: number,
  average: number,
): number | null {
  if (average === 0) {
    if (agentCount === 0) return 0;
    return null;
  }
  return ((agentCount - average) / average) * 100;
}

function formatDeltaPercent(value: number | null): string {
  if (value === null) return "n/a";
  const rounded = Math.round(value * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) return "0%";
  const formatted = new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 1,
  }).format(Math.abs(rounded));
  return `${rounded > 0 ? "+" : "-"}${formatted}%`;
}

function deltaTone(value: number | null): string {
  // Positive delta means the agent has MORE findings than the average
  // (worse quality), so use the attention tone.
  if (value === null) return "text-fg2";
  if (value > 0) return "text-destructive-text";
  if (value < 0) return "text-success";
  return "text-fg2";
}

export default function AgentComparisonTable({
  comparisonTable,
  embedded = false,
}: Props) {
  if (!comparisonTable) return null;

  const hasComparison = comparisonTable.rows.some((r) => r.key !== "total");

  if (!hasComparison) {
    return (
      <p
        className={cn(
          "text-body text-fg2",
          embedded && "mt-8 border-t border-border pt-6",
        )}
      >
        Belum ada data pembanding untuk periode ini
      </p>
    );
  }

  const { scope, rows } = comparisonTable;
  const startLabel = MONTHS_SHORT[(scope.startMonth ?? 1) - 1];
  const endLabel = MONTHS_SHORT[(scope.endMonth ?? 12) - 1];
  const totalRow = rows.find((r) => r.key === "total");

  const scopeLine = `${startLabel}-${endLabel} ${scope.year} • Layanan ${
    scope.serviceLabel || scope.serviceType
  } • ${scope.teamLabel} • ${
    totalRow?.teamAgentCount ?? 0
  } agen tim / ${totalRow?.serviceAgentCount ?? 0} agen layanan sama`;

  const headClass =
    "whitespace-nowrap px-3 py-2 text-right text-caption font-medium text-muted-foreground";
  const numClass = "whitespace-nowrap px-3 py-2 text-right tabular-nums";

  return (
    <section
      aria-labelledby="agent-comparison-title"
      className={cn(
        "flex min-w-0 flex-col gap-2",
        embedded
          ? "mt-8 border-t border-border pt-6"
          : "rounded-xl border border-border bg-surface p-4 sm:p-6",
      )}
    >
      <h3
        id="agent-comparison-title"
        className="font-display text-h3 font-bold tracking-tight text-foreground"
      >
        Perbandingan temuan
      </h3>
      <p className="text-label text-fg2">{scopeLine}</p>
      <p className="text-caption text-muted-foreground">
        Persen membandingkan temuan agen dengan rata-rata satu agen. +40% berarti
        agen punya 40% lebih banyak temuan; merah lebih banyak, hijau lebih
        sedikit.
      </p>
      <div
        role="region"
        aria-label="Gulir tabel perbandingan temuan"
        tabIndex={0}
        className="mt-1 min-w-0 overflow-x-auto rounded-xl border border-border focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <Table className="w-full min-w-[36rem] text-body">
          <TableCaption className="sr-only">
            Perbandingan temuan agen dengan rata-rata tim dan layanan yang sama
          </TableCaption>
          <TableHeader>
            <TableRow className="border-b border-border hover:bg-transparent">
              <TableHead
                scope="col"
                className="whitespace-nowrap px-3 py-2 text-left text-caption font-medium text-muted-foreground"
              >
                Parameter
              </TableHead>
              <TableHead scope="col" className={headClass}>
                Agen ini
              </TableHead>
              <TableHead scope="col" className={headClass}>
                Rata-rata tim
              </TableHead>
              <TableHead scope="col" className={headClass}>
                Rata-rata layanan
              </TableHead>
              <TableHead scope="col" className={headClass}>
                % vs tim
              </TableHead>
              <TableHead scope="col" className={headClass}>
                % vs layanan
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              const deltaTeam = calculateDeltaPercent(
                row.agentCount,
                row.teamAverage,
              );
              const deltaService = calculateDeltaPercent(
                row.agentCount,
                row.serviceAverage,
              );
              const isTotal = row.key === "total";
              return (
                <TableRow
                  key={row.key}
                  className={cn(
                    "border-b border-border last:border-0 even:bg-muted/50 hover:bg-transparent",
                    isTotal && "font-semibold",
                  )}
                >
                  <TableCell className="min-w-[10rem] whitespace-normal px-3 py-2 text-foreground">
                    {row.label}
                  </TableCell>
                  <TableCell className={cn(numClass, "text-foreground")}>
                    {row.agentCount}
                  </TableCell>
                  <TableCell className={cn(numClass, "text-fg2")}>
                    {formatNumber(row.teamAverage)}
                  </TableCell>
                  <TableCell className={cn(numClass, "text-fg2")}>
                    {formatNumber(row.serviceAverage)}
                  </TableCell>
                  <TableCell className={cn(numClass, deltaTone(deltaTeam))}>
                    {formatDeltaPercent(deltaTeam)}
                  </TableCell>
                  <TableCell className={cn(numClass, deltaTone(deltaService))}>
                    {formatDeltaPercent(deltaService)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
