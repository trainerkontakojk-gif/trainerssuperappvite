import { useMemo } from "react";
import type { RootCauseResult } from "@trainers/types";
import { Button } from "@/components/ui/button";
import { notify } from "../../lib/toast";
import TopTicketsCard from "./TopTicketsCard";
import RootCauseCard from "./RootCauseCard";
import { ScoreSourceInfoTip } from "./ScoreSourceInfoTip";
import { SidakStatusText } from "./SidakStatusText";
import { topTicketLabel } from "./rootCauseTicketUtils";
import {
  SIDAK_QA_TARGET,
  describeScoreChange,
  formatSidakScore,
  sidakScoreLabel,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";
import { isSidakRunningPeriod } from "../../utils/sidakRunningPeriod";

interface TicketItem {
  no_tiket: string;
  scoreDeduction: number;
  findingCount: number;
  heaviestParam: string;
  isSamplingQa?: boolean;
}

interface FindingItem {
  month: number;
  year: number;
  indicatorName: string;
  nilai: number;
}

interface Props {
  /** Judul bulan terpilih, mis. "Juni 2026". */
  monthTitle: string;
  month: number;
  year: number;
  finalScore: number;
  sessionCount: number;
  findingsCount: number;
  previousScore: number | null;
  /** Nama bulan pembanding, mis. "Mei". */
  previousMonthName?: string;
  /** Semua temuan cakupan ini; yang dihitung hanya milik bulan terpilih. */
  findings: FindingItem[];
  tickets: TicketItem[];
  causes: RootCauseResult[];
  /** Rentang akar masalah, mis. "Jan–Jun 2026". */
  rootCauseMonthLabel?: string;
  /** Membuka tiket di tab Temuan. */
  onTicketSelect?: (ticketKey: string) => void;
}

/** Nilai 3 = sesuai; di bawahnya dihitung sebagai temuan. */
const COMPLIANT_NILAI = 3;

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Satu blok untuk bulan terpilih di grafik: skor dan statusnya sekali,
 * parameter yang paling sering muncul, tiket pengurang terbesar, dan akar
 * masalah. "Salin bahan coaching" menyalin isi yang sama sebagai teks. Skor
 * periode berjalan tidak dinilai dan tidak dibandingkan karena belum final.
 */
export default function AgentAuditDossier({
  monthTitle,
  month,
  year,
  finalScore,
  sessionCount,
  findingsCount,
  previousScore,
  previousMonthName,
  findings,
  tickets,
  causes,
  rootCauseMonthLabel,
  onTicketSelect,
}: Props) {
  const isRunning = isSidakRunningPeriod({ month, year });
  const tone = isRunning ? "warn" : sidakScoreTone(finalScore);
  const status = isRunning
    ? "Berjalan, belum final"
    : sidakScoreLabel(finalScore);
  const change =
    previousScore !== null && previousMonthName
      ? describeScoreChange(finalScore - previousScore, previousMonthName)
      : "belum ada bulan pembanding";

  const frequent = useMemo(() => {
    const monthFindings = findings.filter(
      (finding) =>
        finding.month === month &&
        finding.year === year &&
        finding.nilai < COMPLIANT_NILAI,
    );
    const counts = new Map<string, number>();
    for (const finding of monthFindings) {
      counts.set(
        finding.indicatorName,
        (counts.get(finding.indicatorName) ?? 0) + 1,
      );
    }
    const [top] = [...counts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"),
    );
    return top
      ? { name: top[0], count: top[1], total: monthFindings.length }
      : null;
  }, [findings, month, year]);

  const copyBrief = async () => {
    const cause = causes[0] ?? null;
    const lines = [
      `Bahan coaching ${monthTitle}`,
      isRunning
        ? `Skor sementara ${formatSidakScore(finalScore)}% (periode berjalan, belum final, target ${SIDAK_QA_TARGET}%).`
        : `Skor ${formatSidakScore(finalScore)}% (${status}, target ${SIDAK_QA_TARGET}%). ${capitalize(change)}.`,
      frequent
        ? `Paling sering: ${frequent.name} (${frequent.count} dari ${frequent.total} temuan).`
        : "Tidak ada temuan bulan ini.",
      ...(cause ? [`Pola: ${cause.label}. ${cause.recommendation}`] : []),
      ...tickets.map(
        (ticket) =>
          `${topTicketLabel(ticket)}: −${formatSidakScore(ticket.scoreDeduction)} poin, ${ticket.heaviestParam}`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      notify.success("Bahan coaching disalin.");
    } catch {
      notify.error("Bahan coaching tidak bisa disalin di browser ini.");
    }
  };

  return (
    <section
      aria-label={`Detail ${monthTitle}`}
      className="flex min-w-0 flex-col gap-4 border-t border-border pt-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex items-center gap-1">
            <h2 className="font-display text-h2 font-bold tracking-tight text-foreground">
              {monthTitle}
            </h2>
            <ScoreSourceInfoTip />
          </div>
          <p className="text-label tabular-nums text-fg2">
            <span className="font-semibold text-foreground">
              {formatSidakScore(finalScore)}%
            </span>
            {" · "}
            <SidakStatusText tone={tone}>{status}</SidakStatusText>
            {`${isRunning ? "" : ` · ${change}`} · ${sessionCount} sesi audit, ${findingsCount} temuan`}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={() => void copyBrief()}
          className="h-9 any-pointer-coarse:min-h-[44px]"
        >
          Salin bahan coaching
        </Button>
      </div>

      <p className="text-body text-fg2">
        {frequent ? (
          <>
            Paling sering muncul:{" "}
            <span className="font-semibold text-foreground">
              {frequent.name}
            </span>
            , {frequent.count} dari {frequent.total} temuan.
          </>
        ) : (
          "Belum ada temuan di bulan ini."
        )}
      </p>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-8">
        <TopTicketsCard tickets={tickets} onTicketSelect={onTicketSelect} />
        <RootCauseCard causes={causes} monthLabel={rootCauseMonthLabel} />
      </div>
    </section>
  );
}
