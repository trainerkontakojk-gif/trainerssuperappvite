import { Link } from "@tanstack/react-router";
import { ChevronRight, Minus, TrendingDown, TrendingUp } from "lucide-react";
import { formatWibDay, type AgentDirectoryPeriodEntry } from "@trainers/types";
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

interface AgentCardProps {
  agent: AgentDirectoryPeriodEntry;
  month: number;
  yearLabel: string;
}

export default function AgentCard({ agent, month, yearLabel }: AgentCardProps) {
  const agentName = titleize(agent.nama);
  const score = agent.avgScore;
  const historical = agent.previousAuditScore;
  const trendMonth = agent.trendMonth;
  const delta = agent.trendValue;
  const TrendIcon =
    delta === null || delta === 0
      ? Minus
      : delta > 0
        ? TrendingUp
        : TrendingDown;
  const auditLabel = agent.hasAuditHistory ? MONTHS[month - 1] : yearLabel;

  return (
    <Link
      to="/sidak/agents/$id"
      params={{ id: agent.id }}
      aria-label={`Lihat detail audit ${agentName}`}
      className="group flex h-full cursor-pointer flex-col rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/50 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <PersonPhoto
            size="md"
            name={agent.nama}
            src={agent.foto_url}
            personId={agent.id}
            frame={agent.photo_frame}
            alt=""
            lazy
          />

          <div className="min-w-0">
            <p
              title={agentName}
              className="truncate text-label font-semibold leading-[18px] text-foreground transition-colors group-hover:text-primary"
            >
              {agentName}
            </p>
            <div className="mt-1 flex min-w-0 flex-col gap-0.5 text-caption font-medium text-muted-foreground">
              {agent.lastWorkingDate && (
                <span>Hari terakhir {formatWibDay(agent.lastWorkingDate)}</span>
              )}
              <span className="truncate">Tim: {titleize(agent.tim)}</span>
              {agent.batch ? (
                <span className="truncate">Batch: {titleize(agent.batch)}</span>
              ) : null}
            </div>
          </div>
        </div>

        <ChevronRight
          aria-hidden="true"
          className="mt-0.5 size-5 shrink-0 text-muted-foreground transition-colors group-hover:text-primary"
        />
      </div>

      <div className="mt-4 border-t border-border pt-3">
        {score === null ? (
          <>
            <p className="text-label font-semibold text-muted-foreground">
              {agent.hasAuditRecord
                ? "Skor belum tersedia"
                : `Belum ada catatan audit ${auditLabel}`}
            </p>
            {historical ? (
              <p className="mt-1 text-caption text-muted-foreground">
                Terakhir {MONTHS_SHORT[historical.month - 1]} ·{" "}
                {SCORE.format(historical.score)}%
              </p>
            ) : null}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <div className="min-w-0">
              <p className="text-caption font-semibold text-muted-foreground">
                Skor audit
              </p>
              <p
                className={cn(
                  "mt-1 text-xl font-bold leading-6 tabular-nums",
                  SIDAK_SCORE_TEXT[sidakScoreTone(score)],
                )}
              >
                {SCORE.format(score)}%
              </p>
            </div>
            <div className="min-w-0">
              <p className="text-caption font-semibold text-muted-foreground">
                Status audit
              </p>
              <p
                className={cn(
                  "mt-1 break-words text-label font-semibold",
                  SIDAK_SCORE_TEXT[sidakScoreTone(score)],
                )}
              >
                {agent.findingsCount === 0 && score === 100
                  ? "Bersih · 0 temuan"
                  : sidakScoreLabel(score)}
              </p>
              {delta !== null && trendMonth !== null ? (
                <p className="mt-2 flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
                  <TrendIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span>
                    {delta > 0 ? "+" : ""}
                    {SCORE.format(delta)} poin vs {MONTHS_SHORT[trendMonth - 1]}
                  </span>
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>
    </Link>
  );
}
