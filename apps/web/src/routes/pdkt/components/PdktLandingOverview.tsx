import { useState } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../../../components/ui/button";
import {
  LandingLoadProblem,
  LandingMuted,
  ResultFilter,
  ResultsTableScroller,
  landingChevronClass,
  landingHeadingClass,
  landingPressClass,
  landingRowHoverClass,
  type ResultFilterValue,
} from "../../../components/simulation/landing/LandingParts";
import type { SessionHistory } from "../utils/sessionHistory";
import {
  formatPdktDate,
  formatPdktRelativeDay,
  type PdktLandingSummary,
} from "../utils/landingSummary";
import {
  PDKT_LOW_DIMENSION_SCORE,
  pdktScoreGrade,
} from "../utils/reviewSummary";

export type PdktLoadState = "loading" | "ready" | "error";
/** `locked`: PDKT practice is not opened, so the shared mailbox is not loaded. */
export type PdktMailboxState = PdktLoadState | "locked";

interface PdktLandingOverviewProps {
  summary: PdktLandingSummary;
  historyState: PdktLoadState;
  mailboxState: PdktMailboxState;
  onRetryHistory: () => void;
  onRetryMailbox: () => void;
  onOpenMailbox: (mailboxId?: string) => void;
  onOpenSession: (session: SessionHistory) => void;
  onOpenHistory: () => void;
}

/** "… · masuk 3 hari lalu"; tanpa keterangan bila tanggalnya tidak terbaca. */
function withArrival(meta: string, createdAt: string): string {
  const day = formatPdktRelativeDay(createdAt);
  return day === "-" ? meta : `${meta} · masuk ${day.toLowerCase()}`;
}

/** Kalimat progres: angka tebal di dalam kalimat, bukan angka besar berlabel. */
function ProgressSentence({
  summary,
  mailboxReady,
}: {
  summary: PdktLandingSummary;
  mailboxReady: boolean;
}) {
  const { average, focus, waiting, reviewing } = summary;
  const waitingCount = mailboxReady ? waiting.count : 0;
  return (
    <p
      data-testid="pdkt-progress-summary"
      className="mt-2 max-w-[46ch] leading-7 text-fg2"
    >
      {average ? (
        <>
          Rata-rata skor{" "}
          <strong className="font-semibold text-foreground tabular-nums">
            {average.score}
          </strong>{" "}
          {average.sessions === 1
            ? "dari balasan terakhir."
            : `dari ${average.sessions} balasan terakhir.`}
        </>
      ) : (
        "Belum ada skor."
      )}
      {focus && (
        <>
          {" "}
          Aspek terendah:{" "}
          <strong className="font-semibold text-warning">
            {focus.label} ({focus.score})
          </strong>
          .
        </>
      )}
      {(waitingCount > 0 || reviewing > 0) && " "}
      {waitingCount > 0 && (
        <>
          <strong className="font-semibold text-foreground tabular-nums">
            {waitingCount}
          </strong>{" "}
          email menunggu dibalas
          {reviewing > 0 ? ", " : "."}
        </>
      )}
      {reviewing > 0 && (
        <>
          <strong className="font-semibold text-foreground tabular-nums">
            {reviewing}
          </strong>{" "}
          balasan sedang ditelaah AI.
        </>
      )}
    </p>
  );
}

function AspectProfile({ summary }: { summary: PdktLandingSummary }) {
  const { aspects, focus, aspectSessions } = summary;
  if (aspects.length === 0) {
    return (
      <LandingMuted>
        Profil aspek muncul setelah ada balasan yang ditelaah AI.
      </LandingMuted>
    );
  }
  return (
    <div>
      <div className="flex justify-between border-b border-border pb-2 text-caption text-fg3">
        <span id="pdkt-aspects-title">
          Rata-rata per aspek · {aspectSessions} balasan
        </span>
        <span>0–100</span>
      </div>
      <ul
        aria-labelledby="pdkt-aspects-title"
        className="mt-3 flex flex-col gap-2.5"
      >
        {aspects.map((aspect) => {
          const lowest = focus?.label === aspect.label;
          return (
            <li
              key={aspect.label}
              className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_2rem] items-center gap-3 text-label"
            >
              <span className="truncate text-fg2">
                {aspect.label}
                {lowest && (
                  <span className="ml-1.5 text-caption font-semibold text-warning">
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
                    lowest ? "bg-warning" : "bg-module-pdkt",
                  )}
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(100, aspect.score)) / 100})`,
                  }}
                />
              </span>
              <span className="text-right font-mono font-bold text-foreground tabular-nums">
                {aspect.score}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const followUpRowClass = cn(
  "group -mx-2 grid min-h-[52px] w-[calc(100%+1rem)] grid-cols-[minmax(0,1fr)_1rem] items-center gap-x-4 rounded-md px-2 py-2.5 text-left focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:grid-cols-[minmax(0,1fr)_auto_1rem]",
  landingRowHoverClass,
);

function FollowUpRow({
  title,
  meta,
  status,
  warn,
  onClick,
}: {
  title: string;
  meta: string;
  status: string;
  warn: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" onClick={onClick} className={followUpRowClass}>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="line-clamp-2 font-semibold text-foreground">
            {title}
          </span>
          <span className="truncate text-caption text-fg3">{meta}</span>
        </span>
        <span
          className={cn(
            "col-start-1 text-caption whitespace-nowrap sm:col-start-2 sm:row-start-1",
            warn ? "font-semibold text-warning" : "text-fg2",
          )}
        >
          {status}
        </span>
        <ChevronRight
          aria-hidden="true"
          className={cn(
            "col-start-2 row-span-2 row-start-1 sm:col-start-3 sm:row-span-1",
            landingChevronClass,
          )}
        />
      </button>
    </li>
  );
}

/** Bagian data di bawah hero halaman awal PDKT. */
export function PdktLandingOverview({
  summary,
  historyState,
  mailboxState,
  onRetryHistory,
  onRetryMailbox,
  onOpenMailbox,
  onOpenSession,
  onOpenHistory,
}: PdktLandingOverviewProps) {
  const [filter, setFilter] = useState<ResultFilterValue>("all");
  const historyBusy = historyState === "loading";
  const historyFailed = historyState === "error";
  const mailboxReady = mailboxState === "ready";
  const mailboxLocked = mailboxState === "locked";
  const mailboxSettled = mailboxReady || mailboxLocked;
  const { waiting, average, reviewing, unreplied, failed, recent } = summary;
  const latestReviewed = recent[0]?.session;
  // Pengguna baru: belum ada email yang menunggu dan belum ada sesi sama sekali.
  const isNewUser =
    historyState === "ready" &&
    mailboxSettled &&
    waiting.count === 0 &&
    unreplied.length === 0 &&
    failed.length === 0 &&
    reviewing === 0 &&
    recent.length === 0 &&
    !average;
  const visibleRecent =
    filter === "fix"
      ? recent.filter((row) => row.score < PDKT_LOW_DIMENSION_SCORE)
      : recent;
  const showFailed = historyState === "ready" && failed.length > 0;
  const followUpCount =
    (mailboxReady ? unreplied.length : 0) + (showFailed ? failed.length : 0);
  const mailboxBusy = mailboxState === "loading";
  const followUpLoading =
    mailboxBusy && historyBusy
      ? "Memuat kotak masuk dan riwayat…"
      : mailboxBusy
        ? "Memuat kotak masuk…"
        : historyBusy
          ? "Memuat riwayat…"
          : null;
  const followUpEmpty = !mailboxSettled
    ? null
    : historyState === "ready"
      ? mailboxLocked
        ? "Tidak ada telaah yang gagal."
        : "Tidak ada email yang menunggu balasan atau telaah yang gagal."
      : historyFailed && mailboxReady
        ? "Tidak ada email yang menunggu balasan."
        : null;

  if (isNewUser) {
    return (
      <div className="mx-auto w-full max-w-6xl px-4 pt-12 pb-16 sm:px-6">
        <section
          aria-labelledby="pdkt-start-title"
          className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 rounded-xl border border-border bg-surface-elevated px-7 py-6"
        >
          <div className="flex min-w-0 flex-[1_1_420px] flex-col gap-1.5">
            <h2 id="pdkt-start-title" className={landingHeadingClass}>
              Belum ada latihan
            </h2>
            <p className="max-w-[64ch] text-fg2">
              Setelah balasan pertama Anda ditelaah, halaman ini menampilkan
              email yang belum dibalas, skor rata-rata, aspek yang perlu
              dilatih, dan hasil telaah terbaru.
            </p>
          </div>
          {!mailboxLocked && (
            <Button
              type="button"
              variant="outline"
              className={cn("min-h-[44px] px-4 text-label", landingPressClass)}
              onClick={() => onOpenMailbox()}
            >
              Buka kotak masuk
            </Button>
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-12 px-4 pt-12 pb-16 sm:px-6">
      <section
        aria-labelledby="pdkt-progress-title"
        className="grid gap-x-10 gap-y-6 rounded-xl border border-border bg-surface-elevated p-5 text-foreground sm:p-7 lg:grid-cols-2"
      >
        <div>
          <h2 id="pdkt-progress-title" className={landingHeadingClass}>
            Progres latihan
          </h2>
          {historyFailed ? (
            <LandingLoadProblem onRetry={onRetryHistory} />
          ) : historyBusy ? (
            <LandingMuted>Memuat riwayat…</LandingMuted>
          ) : (
            <>
              <ProgressSentence summary={summary} mailboxReady={mailboxReady} />
              {latestReviewed && (
                <Button
                  type="button"
                  variant="outline"
                  className={cn("mt-5 min-h-[44px]", landingPressClass)}
                  onClick={() => onOpenSession(latestReviewed)}
                >
                  Buka telaah terakhir
                  <ArrowRight data-icon="inline-end" />
                </Button>
              )}
            </>
          )}
        </div>

        <div>
          {!historyBusy && !historyFailed && (
            <AspectProfile summary={summary} />
          )}
        </div>

        <section
          aria-labelledby="pdkt-followup-title"
          className="border-t border-border pt-5 lg:col-span-2"
        >
          <h3
            id="pdkt-followup-title"
            className="text-label font-semibold text-fg2"
          >
            Perlu tindak lanjut
          </h3>
          {mailboxState === "error" && (
            <LandingLoadProblem
              message="Kotak masuk belum bisa dimuat."
              onRetry={onRetryMailbox}
            />
          )}
          {followUpLoading && <LandingMuted>{followUpLoading}</LandingMuted>}
          {followUpCount > 0 ? (
            <ul className="mt-1 divide-y divide-border">
              {mailboxReady &&
                unreplied.map((email) => (
                  <FollowUpRow
                    key={email.id}
                    title={email.subject}
                    meta={withArrival(email.meta, email.createdAt)}
                    status="Belum dibalas"
                    warn
                    onClick={() => onOpenMailbox(email.id)}
                  />
                ))}
              {showFailed &&
                failed.map((row) => (
                  <FollowUpRow
                    key={row.session.id}
                    title={row.subject}
                    meta={`${row.subjectLabel} · ${formatPdktDate(row.timestamp)}`}
                    status="Telaah gagal"
                    warn={false}
                    onClick={() => onOpenSession(row.session)}
                  />
                ))}
            </ul>
          ) : (
            followUpEmpty &&
            !followUpLoading && <LandingMuted>{followUpEmpty}</LandingMuted>
          )}
        </section>
      </section>

      <section
        aria-labelledby="pdkt-recent-title"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 id="pdkt-recent-title" className={landingHeadingClass}>
            Hasil telaah terbaru
          </h2>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {!historyBusy && !historyFailed && recent.length > 0 && (
              <ResultFilter value={filter} onChange={setFilter} />
            )}
            <Button
              type="button"
              variant="link"
              className="h-auto min-h-[44px] px-0 text-label text-fg2 hover:text-foreground"
              onClick={onOpenHistory}
            >
              Lihat semua riwayat
            </Button>
          </div>
        </div>
        <div>
          {historyFailed ? (
            <LandingLoadProblem onRetry={onRetryHistory} />
          ) : historyBusy ? (
            <LandingMuted>Memuat riwayat…</LandingMuted>
          ) : recent.length === 0 ? (
            <LandingMuted>
              Belum ada hasil telaah. Kirim balasan di kotak masuk untuk
              mendapat telaah AI.
            </LandingMuted>
          ) : (
            <ResultsTableScroller>
              <table className="w-full border-collapse text-label">
                <thead>
                  <tr className="border-y border-border text-left text-caption text-fg3">
                    <th scope="col" className="px-2.5 py-2.5 font-medium">
                      Subjek email
                    </th>
                    <th
                      scope="col"
                      className="hidden px-2.5 py-2.5 font-medium @xl:table-cell"
                    >
                      Peserta
                    </th>
                    <th
                      scope="col"
                      className="hidden px-2.5 py-2.5 font-medium @xl:table-cell"
                    >
                      Tanggal
                    </th>
                    <th
                      scope="col"
                      className="hidden px-2.5 py-2.5 font-medium @3xl:table-cell"
                    >
                      Aspek terendah
                    </th>
                    <th
                      scope="col"
                      className="px-2.5 py-2.5 text-right font-medium"
                    >
                      Skor
                    </th>
                  </tr>
                </thead>
                <tbody className="[&>tr>*]:border-b [&>tr>*]:border-border">
                  {visibleRecent.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="px-2.5 py-5 text-center text-fg2"
                      >
                        Tidak ada balasan dengan skor di bawah{" "}
                        {PDKT_LOW_DIMENSION_SCORE}.
                      </td>
                    </tr>
                  ) : (
                    visibleRecent.map((row) => (
                      <tr key={row.session.id} className={landingRowHoverClass}>
                        <th
                          scope="row"
                          className="px-2.5 py-1 text-left font-normal"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenSession(row.session)}
                            className="min-h-[44px] max-w-[42ch] py-2 text-left font-semibold text-foreground underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-fine:hover:underline"
                          >
                            <span className="line-clamp-2 [overflow-wrap:anywhere]">
                              {row.subject}
                            </span>
                          </button>
                          {/* Di HP kolom yang tersembunyi pindah ke sini. */}
                          <span
                            className={cn(
                              "block pb-2 text-caption text-fg3 @3xl:hidden",
                              !row.lowestAspect && "@xl:hidden",
                            )}
                          >
                            <span className="@xl:hidden">
                              {row.subjectLabel} ·{" "}
                              {formatPdktDate(row.timestamp)}
                              {row.lowestAspect && " · "}
                            </span>
                            {row.lowestAspect}
                          </span>
                        </th>
                        <td className="hidden px-2.5 py-1 text-fg2 @xl:table-cell">
                          {row.subjectLabel}
                        </td>
                        <td className="hidden px-2.5 py-1 whitespace-nowrap text-fg2 @xl:table-cell">
                          {formatPdktDate(row.timestamp)}
                        </td>
                        <td className="hidden px-2.5 py-1 text-fg2 @3xl:table-cell">
                          {row.lowestAspect ?? "-"}
                        </td>
                        <td className="px-2.5 py-1 text-right whitespace-nowrap">
                          <span
                            className={cn(
                              "font-mono font-bold tabular-nums",
                              row.score < PDKT_LOW_DIMENSION_SCORE
                                ? "text-warning"
                                : "text-foreground",
                            )}
                          >
                            {row.score}
                          </span>
                          <span className="block text-caption text-fg3 @xl:ml-1.5 @xl:inline">
                            {pdktScoreGrade(row.score)}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </ResultsTableScroller>
          )}
        </div>
      </section>
    </div>
  );
}
