import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { formatWibDay, type AgentDirectoryPeriodEntry } from "@trainers/types";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { PersonPhoto } from "@/components/ui/person-photo";
import { titleize } from "../../lib/humanize";
import {
  SIDAK_SCORE_TEXT,
  sidakScoreLabel,
  sidakScoreTone,
} from "../../utils/sidakScoreStatus";
import { MONTHS } from "./sidak-input.constants";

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

const SCORE = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** Kolom desktop, sama untuk kepala, baris, dan kerangka muat. */
const COLUMNS =
  "lg:grid-cols-[minmax(0,2fr)_1fr_1fr_5rem_minmax(0,1.5fr)_6rem_1.25rem]";
const ROW_GRID = `grid min-h-[60px] grid-cols-[minmax(0,1fr)_auto_1.25rem] items-center gap-x-4 px-2 py-2.5 ${COLUMNS}`;

function auditStatus(
  agent: AgentDirectoryPeriodEntry,
  month: number,
  yearLabel: string,
): string {
  if (agent.avgScore === null) {
    if (agent.hasAuditRecord) return "Skor belum tersedia";
    return `Belum ada audit ${agent.hasAuditHistory ? MONTHS[month - 1] : yearLabel}`;
  }
  return agent.findingsCount === 0 && agent.avgScore === 100
    ? "Tanpa temuan"
    : sidakScoreLabel(agent.avgScore);
}

function changeText(agent: AgentDirectoryPeriodEntry): string {
  const { trendValue, trendMonth } = agent;
  if (trendValue === null || trendMonth === null) return "";
  if (trendValue === 0) return "tetap";
  return `${trendValue > 0 ? "+" : "−"}${SCORE.format(Math.abs(trendValue))} poin`;
}

/** Satu agen: baris tabel di desktop, baris ringkas di HP. Seluruhnya tautan. */
function AgentRow({
  agent,
  month,
  yearLabel,
}: {
  agent: AgentDirectoryPeriodEntry;
  month: number;
  yearLabel: string;
}) {
  const agentName = titleize(agent.nama);
  const team = titleize(agent.tim);
  const batch = agent.batch ? titleize(agent.batch) : "";
  const score = agent.avgScore;
  const scoreText = score === null ? "–" : `${SCORE.format(score)}%`;
  const previous = score === null ? agent.previousAuditScore : null;

  return (
    <Link
      to="/sidak/agents/$id"
      params={{ id: agent.id }}
      aria-label={`Lihat detail audit ${agentName}`}
      className={cn(
        ROW_GRID,
        "transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
      )}
    >
      <span className="flex min-w-0 items-center gap-3">
        <PersonPhoto
          size="md"
          name={agent.nama}
          src={agent.foto_url}
          personId={agent.id}
          frame={agent.photo_frame}
          alt=""
          lazy
        />
        <span className="min-w-0">
          <span
            title={agentName}
            className="block truncate text-label font-semibold text-foreground"
          >
            {agentName}
          </span>
          {agent.lastWorkingDate ? (
            <span className="block text-caption text-muted-foreground">
              Hari terakhir {formatWibDay(agent.lastWorkingDate)}
            </span>
          ) : null}
          <span className="block truncate text-caption text-muted-foreground lg:hidden">
            {batch ? `${team}, ${batch}` : team}
          </span>
        </span>
      </span>
      <span className="truncate text-label text-fg2 max-lg:hidden">{team}</span>
      <span className="truncate text-label text-fg2 max-lg:hidden">
        {batch}
      </span>
      <span className="text-right text-body font-semibold tabular-nums max-lg:hidden">
        {scoreText}
      </span>
      <span className="flex flex-col items-end lg:items-start lg:pl-4">
        <span className="text-body font-semibold tabular-nums lg:hidden">
          {scoreText}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-2 text-caption lg:text-label",
            score === null
              ? "text-muted-foreground"
              : SIDAK_SCORE_TEXT[sidakScoreTone(score)],
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full",
              score === null ? "border border-current" : "bg-current",
            )}
          />
          {auditStatus(agent, month, yearLabel)}
        </span>
        {previous ? (
          <span className="text-caption text-muted-foreground tabular-nums">
            Terakhir {MONTHS_SHORT[previous.month - 1]}{" "}
            {SCORE.format(previous.score)}%
          </span>
        ) : null}
      </span>
      <span className="text-right text-label text-fg2 tabular-nums max-lg:hidden">
        {changeText(agent)}
      </span>
      <ChevronRight
        aria-hidden="true"
        className="size-5 text-muted-foreground"
      />
    </Link>
  );
}

export default function AgentList({
  agents,
  month,
  yearLabel,
}: {
  agents: readonly AgentDirectoryPeriodEntry[];
  month: number;
  yearLabel: string;
}) {
  return (
    <section aria-label="Daftar agen">
      <div
        aria-hidden="true"
        className={cn(
          "hidden gap-x-4 border-b border-border px-2 pb-2 text-caption text-muted-foreground lg:grid",
          COLUMNS,
        )}
      >
        <span>Agen</span>
        <span>Tim</span>
        <span>Batch</span>
        <span className="text-right">Skor</span>
        <span className="pl-4">Status</span>
        <span className="text-right">Perubahan</span>
        <span />
      </div>
      <div className="divide-y divide-border">
        {agents.map((agent) => (
          <AgentRow
            key={agent.id}
            agent={agent}
            month={month}
            yearLabel={yearLabel}
          />
        ))}
      </div>
    </section>
  );
}

export function AgentListSkeleton() {
  return (
    <div
      role="status"
      aria-label="Memuat daftar agen"
      className="divide-y divide-border"
    >
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className={ROW_GRID}>
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-4 w-32 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-4 w-20 motion-reduce:animate-none max-lg:hidden" />
          <Skeleton className="h-4 w-20 motion-reduce:animate-none max-lg:hidden" />
          <Skeleton className="ml-auto h-4 w-12 motion-reduce:animate-none" />
          <Skeleton className="ml-4 h-4 w-28 motion-reduce:animate-none max-lg:hidden" />
        </div>
      ))}
    </div>
  );
}
