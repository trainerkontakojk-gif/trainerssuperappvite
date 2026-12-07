import { useState } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { cn } from "cn";
import { Button } from "../../../components/ui/button";
import type { TelefunHistoryLoadState } from "../hooks/useTelefunHistory";
import type { CallRecord } from "../types";
import type { TelefunLandingSummary } from "../utils/landingSummary";
import {
  TELEFUN_FIX_THRESHOLD,
  formatCallDuration,
  formatTelefunDate,
  formatTelefunScore,
  telefunScoreVerdict,
} from "../utils/reviewDisplay";

interface TelefunLandingOverviewProps {
  summary: TelefunLandingSummary;
  historyState: TelefunHistoryLoadState;
  onRetryHistory: () => void;
  onOpenSession: (record: CallRecord) => void;
  onOpenHistory: () => void;
}

type RecentFilter = "all" | "fix";

const headingClass =
  "font-display text-xl leading-7 font-bold tracking-tight text-foreground";

/** Hover hanya untuk pointer presisi; layar sentuh tidak menyisakan sorotan. */
const rowHoverClass = "transition-colors pointer-fine:hover:bg-muted/60";

function LoadProblem({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px] text-foreground"
    >
      Riwayat belum bisa dimuat.
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={onRetry}
        className="min-h-[44px]"
      >
        Coba lagi
      </Button>
    </div>
  );
}

function Muted({ children }: { children: string }) {
  return <p className="py-3 text-[13px] text-fg2">{children}</p>;
}

/** Kalimat progres: angka tebal di dalam kalimat, bukan angka besar berlabel. */
function ProgressSentence({ summary }: { summary: TelefunLandingSummary }) {
  const { callsThisMonth, average, focus, analyzing } = summary;
  return (
    <p
      data-testid="telefun-progress-summary"
      className="mt-2 max-w-[46ch] leading-7 text-fg2"
    >
      <strong className="font-semibold text-foreground tabular-nums">
        {callsThisMonth === null ? "–" : callsThisMonth}
      </strong>{" "}
      panggilan bulan ini.{" "}
      {average ? (
        <>
          Rata-rata skor{" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {formatTelefunScore(average.score)}
          </strong>{" "}
          {average.calls === 1
            ? "dari panggilan terakhir."
            : `dari ${average.calls} panggilan terakhir.`}
        </>
      ) : (
        "Belum ada skor."
      )}
      {focus && (
        <>
          {" "}
          Aspek terendah:{" "}
          <strong className="font-semibold text-warning">
            {focus.label} ({formatTelefunScore(focus.score)})
          </strong>
          .
        </>
      )}
      {analyzing > 0 && (
        <>
          {" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {analyzing}
          </strong>{" "}
          panggilan sedang dianalisis AI.
        </>
      )}
    </p>
  );
}

function AspectProfile({ summary }: { summary: TelefunLandingSummary }) {
  const { aspects, focus, aspectCalls } = summary;
  if (aspects.length === 0) {
    return (
      <Muted>
        Profil aspek suara muncul setelah ada panggilan yang dinilai AI.
      </Muted>
    );
  }
  return (
    <div>
      <div className="flex justify-between border-b border-border pb-2 text-xs text-fg3">
        <span id="telefun-aspects-title">
          Rata-rata per aspek
          {` · ${aspectCalls} panggilan`}
        </span>
        <span>0–10</span>
      </div>
      <ul
        aria-labelledby="telefun-aspects-title"
        className="mt-3 flex flex-col gap-2.5"
      >
        {aspects.map((aspect) => {
          const lowest = focus?.label === aspect.label;
          return (
            <li
              key={aspect.label}
              className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_2rem] items-center gap-3 text-[13px]"
            >
              <span className="truncate text-fg2">
                {aspect.label}
                {lowest && (
                  <span className="ml-1.5 text-xs font-semibold text-warning">
                    terendah
                  </span>
                )}
              </span>
              <span
                aria-hidden="true"
                className="h-1 overflow-hidden rounded-[2px] bg-border"
              >
                <span
                  className={cn(
                    "block h-full origin-left",
                    lowest ? "bg-warning" : "bg-module-telefun",
                  )}
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(10, aspect.score)) / 10})`,
                  }}
                />
              </span>
              <span className="text-right font-mono font-bold text-foreground tabular-nums">
                {formatTelefunScore(aspect.score)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Bagian data di bawah hero halaman awal Telefun. */
export function TelefunLandingOverview({
  summary,
  historyState,
  onRetryHistory,
  onOpenSession,
  onOpenHistory,
}: TelefunLandingOverviewProps) {
  const [filter, setFilter] = useState<RecentFilter>("all");
  const busy = historyState === "loading";
  const failed = historyState === "error";
  const { callsThisMonth, analyzing, followUps, recent } = summary;
  const latestReviewed = recent[0]?.record;
  const isNewUser =
    historyState === "ready" &&
    (callsThisMonth ?? 0) === 0 &&
    followUps.length === 0 &&
    recent.length === 0 &&
    analyzing === 0;
  const visibleRecent =
    filter === "fix"
      ? recent.filter((row) => row.score < TELEFUN_FIX_THRESHOLD)
      : recent;

  if (isNewUser) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-16 sm:px-6">
        <section
          aria-labelledby="telefun-start-title"
          className="flex flex-col gap-1.5 rounded-xl border border-border bg-surface-elevated px-7 py-6"
        >
          <h2 id="telefun-start-title" className={headingClass}>
            Belum ada latihan
          </h2>
          <p className="max-w-[64ch] text-fg2">
            Setelah panggilan pertama Anda dinilai, halaman ini menampilkan
            panggilan yang perlu ditindaklanjuti, skor rata-rata, aspek suara
            yang perlu dilatih, dan hasil telaah terbaru.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 pt-12 pb-16 sm:px-6">
      <section
        aria-labelledby="telefun-progress-title"
        className="grid gap-x-10 gap-y-6 rounded-xl border border-border bg-surface-elevated p-5 text-foreground sm:p-7 lg:grid-cols-2"
      >
        <div>
          <h2 id="telefun-progress-title" className={headingClass}>
            Progres latihan
          </h2>
          {failed ? (
            <LoadProblem onRetry={onRetryHistory} />
          ) : busy ? (
            <Muted>Memuat riwayat…</Muted>
          ) : (
            <>
              <ProgressSentence summary={summary} />
              {latestReviewed && (
                <Button
                  type="button"
                  variant="outline"
                  className="mt-5 min-h-[44px] transition-[background-color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] motion-reduce:active:scale-100"
                  onClick={() => onOpenSession(latestReviewed)}
                >
                  Buka telaah terakhir
                  <ArrowRight data-icon="inline-end" />
                </Button>
              )}
            </>
          )}
        </div>

        <div>{!busy && !failed && <AspectProfile summary={summary} />}</div>

        <section
          aria-labelledby="telefun-followup-title"
          className="border-t border-border pt-5 lg:col-span-2"
        >
          <h3
            id="telefun-followup-title"
            className="text-[13px] font-semibold text-fg2"
          >
            Perlu tindak lanjut
            {followUps.length > 0 && ` · ${followUps.length}`}
          </h3>
          {failed ? (
            <LoadProblem onRetry={onRetryHistory} />
          ) : busy ? (
            <Muted>Memuat riwayat…</Muted>
          ) : followUps.length === 0 ? (
            <Muted>
              Tidak ada analisis yang gagal atau rekaman yang hilang.
            </Muted>
          ) : (
            <ul className="mt-1 divide-y divide-border">
              {followUps.map(({ record, meta, status, tone }) => (
                <li key={record.id}>
                  <button
                    type="button"
                    onClick={() => onOpenSession(record)}
                    className={cn(
                      "group -mx-2 grid min-h-[52px] w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_1rem] items-center gap-x-4 rounded-md px-2 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto_1rem]",
                      rowHoverClass,
                    )}
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="line-clamp-2 font-semibold text-foreground">
                        {record.scenarioTitle}
                      </span>
                      <span className="truncate text-xs text-fg3">
                        {meta} · {formatTelefunDate(record.date)}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "col-start-1 text-xs whitespace-nowrap sm:col-start-2 sm:row-start-1",
                        tone === "failed"
                          ? "font-semibold text-warning"
                          : "text-fg2",
                      )}
                    >
                      {status}
                    </span>
                    <ChevronRight
                      aria-hidden="true"
                      className="col-start-2 row-span-2 row-start-1 size-4 text-fg3 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:translate-x-0.5 motion-reduce:transition-none sm:col-start-3 sm:row-span-1"
                    />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </section>

      <section
        aria-labelledby="telefun-recent-title"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="telefun-recent-title" className={headingClass}>
            Hasil telaah terbaru
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!busy && !failed && recent.length > 0 && (
              <div
                role="group"
                aria-label="Saring hasil"
                className="inline-flex rounded-lg border border-border p-[3px]"
              >
                {(
                  [
                    ["all", "Semua"],
                    ["fix", "Perbaiki dulu"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                    className={cn(
                      "min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                      filter === value
                        ? "bg-surface text-foreground"
                        : "text-fg2 pointer-fine:hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <Button
              type="button"
              variant="link"
              className="h-auto min-h-[44px] px-0 text-[13px] text-fg2 hover:text-foreground"
              onClick={onOpenHistory}
            >
              Lihat semua riwayat
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          {failed ? (
            <LoadProblem onRetry={onRetryHistory} />
          ) : busy ? (
            <Muted>Memuat riwayat…</Muted>
          ) : recent.length === 0 ? (
            <Muted>
              Belum ada hasil telaah. Selesaikan panggilan, lalu skor suaranya
              muncul di sini setelah dianalisis AI.
            </Muted>
          ) : (
            <table className="w-full border-collapse text-[13px] sm:min-w-[640px]">
              <thead>
                <tr className="border-y border-border text-left text-xs text-fg3">
                  <th className="px-2.5 py-2.5 font-medium">Skenario</th>
                  <th className="hidden px-2.5 py-2.5 font-medium sm:table-cell">
                    Peserta
                  </th>
                  <th className="hidden px-2.5 py-2.5 font-medium sm:table-cell">
                    Tanggal
                  </th>
                  <th className="hidden px-2.5 py-2.5 font-medium lg:table-cell">
                    Durasi
                  </th>
                  <th className="hidden px-2.5 py-2.5 font-medium md:table-cell">
                    Aspek terendah
                  </th>
                  <th className="px-2.5 py-2.5 text-right font-medium">Skor</th>
                </tr>
              </thead>
              <tbody className="[&>tr>td]:border-b [&>tr>td]:border-border">
                {visibleRecent.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-2.5 py-5 text-center text-fg2"
                    >
                      Tidak ada panggilan dengan skor di bawah{" "}
                      {formatTelefunScore(TELEFUN_FIX_THRESHOLD)}.
                    </td>
                  </tr>
                ) : (
                  visibleRecent.map((row) => (
                    <tr key={row.record.id} className={rowHoverClass}>
                      <td className="px-2.5 py-1">
                        <button
                          type="button"
                          onClick={() => onOpenSession(row.record)}
                          className="min-h-[44px] max-w-[42ch] py-2 text-left font-semibold text-foreground underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-fine:hover:underline"
                        >
                          <span className="line-clamp-2">
                            {row.record.scenarioTitle}
                          </span>
                        </button>
                        {/* Di HP kolom yang tersembunyi pindah ke sini. */}
                        <span
                          className={cn(
                            "block pb-2 text-xs text-fg3 md:hidden",
                            !row.lowestAspect && "sm:hidden",
                          )}
                        >
                          <span className="sm:hidden">
                            {row.participant} ·{" "}
                            {formatTelefunDate(row.record.date)}
                            {row.lowestAspect && " · "}
                          </span>
                          {row.lowestAspect}
                        </span>
                      </td>
                      <td className="hidden px-2.5 py-1 text-fg2 sm:table-cell">
                        {row.participant}
                      </td>
                      <td className="hidden px-2.5 py-1 whitespace-nowrap text-fg2 sm:table-cell">
                        {formatTelefunDate(row.record.date)}
                      </td>
                      <td className="hidden px-2.5 py-1 whitespace-nowrap text-fg2 lg:table-cell">
                        {formatCallDuration(row.record.duration)}
                      </td>
                      <td className="hidden px-2.5 py-1 text-fg2 md:table-cell">
                        {row.lowestAspect ?? "-"}
                      </td>
                      <td className="px-2.5 py-1 text-right whitespace-nowrap">
                        <span
                          className={cn(
                            "font-mono font-bold tabular-nums",
                            row.score < TELEFUN_FIX_THRESHOLD
                              ? "text-warning"
                              : "text-foreground",
                          )}
                        >
                          {formatTelefunScore(row.score)}
                        </span>
                        <span className="ml-1.5 hidden text-xs text-fg3 sm:inline">
                          {telefunScoreVerdict(row.score)}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
