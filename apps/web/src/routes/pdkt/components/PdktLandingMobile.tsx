import type { ComponentProps, ReactNode } from "react";
import {
  LandingLoadProblem,
  LandingMuted,
} from "../../../components/simulation/landing/LandingParts";
import {
  LandingMobile,
  LeadStrong,
  MobileAspects,
  MobileExampleInline,
  MobileExampleSheet,
  MobileProgressLead,
  MobileResults,
  MobileRowStatus,
  MobileRows,
  MobileSection,
} from "../../../components/simulation/landing/LandingMobile";
import { formatLandingDay } from "../../../components/simulation/landing/landingDay";
import { Button } from "../../../components/ui/button";
import {
  isNewPdktUser,
  withPdktArrival,
  type PdktLandingSummary,
} from "../utils/landingSummary";
import {
  PDKT_LOW_DIMENSION_SCORE,
  pdktScoreGrade,
} from "../utils/reviewSummary";
import type { SessionHistory } from "../utils/sessionHistory";
import type { PdktLoadState, PdktMailboxState } from "./PdktLandingOverview";
import { PdktStagePreview } from "./PdktStagePreview";

/** Halaman awal PDKT di HP (<1024px): email yang belum dibalas lebih dulu. */
export function PdktLandingMobile({
  summary,
  historyState,
  mailboxState,
  onRetryHistory,
  onRetryMailbox,
  onOpenMailbox,
  onOpenSession,
  tools,
  notice,
  start,
}: {
  summary: PdktLandingSummary;
  historyState: PdktLoadState;
  mailboxState: PdktMailboxState;
  onRetryHistory: () => void;
  onRetryMailbox: () => void;
  onOpenMailbox: (mailboxId?: string) => void;
  onOpenSession: (session: SessionHistory) => void;
  tools: ReactNode;
  /** Status pengaturan. */
  notice: ReactNode;
  start: ComponentProps<typeof LandingMobile>["start"];
}) {
  const {
    average,
    focus,
    reviewing,
    waiting,
    unreplied,
    failed,
    recent,
    aspects,
    aspectSessions,
  } = summary;
  const ready = historyState === "ready";
  const isNew =
    ready &&
    (mailboxState === "ready" || mailboxState === "locked") &&
    isNewPdktUser(summary);
  return (
    <LandingMobile
      module="PDKT"
      description="latihan membalas email konsumen"
      tools={tools}
      start={start}
      lead={
        ready && !isNew ? (
          <MobileProgressLead
            testId="pdkt-progress-summary"
            average={
              average && {
                score: String(average.score),
                basis:
                  average.sessions === 1
                    ? "dari balasan terakhir"
                    : `dari ${average.sessions} balasan terakhir`,
              }
            }
            focus={focus && { ...focus, score: String(focus.score) }}
            reviewing={
              reviewing > 0 && (
                <>
                  <LeadStrong>{reviewing}</LeadStrong> balasan sedang ditelaah
                  AI.
                </>
              )
            }
          />
        ) : (
          <p>
            <LeadStrong>Latihan membalas email konsumen.</LeadStrong>
            {isNew &&
              " Baca emailnya sampai paham, tulis balasan, lalu AI menunjukkan bagian yang perlu diperbaiki."}
          </p>
        )
      }
    >
      {notice}
      {isNew ? (
        <MobileExampleInline>
          <PdktStagePreview layout="plain" />
        </MobileExampleInline>
      ) : (
        <>
          {mailboxState !== "locked" && (
            <MobileSection
              title={
                mailboxState === "ready" && waiting.count > 0
                  ? `Belum dibalas · ${waiting.count}`
                  : "Belum dibalas"
              }
              aside={
                <Button
                  type="button"
                  variant="link"
                  onClick={() => onOpenMailbox()}
                  className="-my-2.5 h-auto min-h-[44px] px-0 text-body text-fg2"
                >
                  Buka kotak masuk
                </Button>
              }
            >
              {mailboxState === "error" ? (
                <LandingLoadProblem
                  message="Kotak masuk belum bisa dimuat."
                  onRetry={onRetryMailbox}
                />
              ) : mailboxState === "loading" ? (
                <LandingMuted>Memuat kotak masuk…</LandingMuted>
              ) : unreplied.length === 0 ? (
                <LandingMuted>
                  Tidak ada email yang menunggu balasan.
                </LandingMuted>
              ) : (
                <MobileRows
                  items={unreplied.map((email) => ({
                    id: email.id,
                    title: email.subject,
                    meta: withPdktArrival(email.meta, email.createdAt),
                    onOpen: () => onOpenMailbox(email.id),
                    leading: (
                      <span
                        aria-hidden="true"
                        className="size-2 shrink-0 rounded-full bg-module-pdkt"
                      />
                    ),
                  }))}
                />
              )}
            </MobileSection>
          )}
          {ready && failed.length > 0 && (
            <MobileSection title="Perlu tindak lanjut">
              <MobileRows
                items={failed.map((row) => ({
                  id: row.session.id,
                  title: row.subject,
                  meta: `${row.subjectLabel} · ${formatLandingDay(row.timestamp)}`,
                  onOpen: () => onOpenSession(row.session),
                  trailing: (
                    <MobileRowStatus warn>Telaah gagal</MobileRowStatus>
                  ),
                }))}
              />
            </MobileSection>
          )}
          <MobileResults
            state={historyState}
            onRetry={onRetryHistory}
            results={recent.map((row) => ({
              id: row.session.id,
              title: row.subject,
              meta: `${row.subjectLabel} · ${formatLandingDay(row.timestamp)}`,
              score: String(row.score),
              verdict: pdktScoreGrade(row.score),
              low: row.score < PDKT_LOW_DIMENSION_SCORE,
              onOpen: () => onOpenSession(row.session),
            }))}
            empty="Belum ada hasil telaah. Kirim balasan di kotak masuk untuk melihat skornya di sini."
            emptyFilter={`Tidak ada balasan dengan skor di bawah ${PDKT_LOW_DIMENSION_SCORE}.`}
          />
          {ready && (
            <MobileAspects
              aspects={aspects}
              lowestLabel={focus?.label}
              max={100}
              sample={`${aspectSessions} balasan`}
              barClassName="bg-module-pdkt"
            />
          )}
          <MobileExampleSheet>
            <PdktStagePreview layout="plain" />
          </MobileExampleSheet>
        </>
      )}
    </LandingMobile>
  );
}
