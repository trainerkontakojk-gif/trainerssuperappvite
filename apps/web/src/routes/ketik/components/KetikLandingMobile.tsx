import type { ComponentProps, ReactNode } from "react";
import type {
  KetikHistorySummaryItem,
  KetikLandingSummary,
} from "@trainers/types";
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
  type LandingLoadState,
} from "../../../components/simulation/landing/LandingMobile";
import { formatLandingDay } from "../../../components/simulation/landing/landingDay";
import { isNewKetikUser } from "../utils/landingSummary";
import { KETIK_FIX_THRESHOLD, scoreVerdict } from "../utils/reviewDisplay";
import { KetikStagePreview } from "./KetikStagePreview";

/** Halaman awal KETIK di HP (<1024px). */
export function KetikLandingMobile({
  summary,
  historyState,
  onRetryHistory,
  onOpenSession,
  tools,
  notice,
  start,
}: {
  summary: KetikLandingSummary;
  historyState: LandingLoadState;
  onRetryHistory: () => void;
  onOpenSession: (session: KetikHistorySummaryItem) => void;
  tools: ReactNode;
  /** Status pengaturan dan penugasan. */
  notice: ReactNode;
  start: ComponentProps<typeof LandingMobile>["start"];
}) {
  const { average, focus, reviewing, followUps, recent, aspects } = summary;
  const ready = historyState === "ready";
  const isNew = ready && isNewKetikUser(summary);
  return (
    <LandingMobile
      module="KETIK"
      description="latihan membalas chat konsumen"
      tools={tools}
      start={start}
      lead={
        ready && !isNew ? (
          <MobileProgressLead
            testId="ketik-progress-summary"
            average={
              average && {
                score: String(average.score),
                basis:
                  average.sessions === 1
                    ? "dari sesi telaah terakhir"
                    : `dari ${average.sessions} sesi telaah terakhir`,
              }
            }
            focus={focus && { ...focus, score: String(focus.score) }}
            reviewing={
              reviewing > 0 && (
                <>
                  <LeadStrong>{reviewing}</LeadStrong> sesi sedang ditelaah AI.
                </>
              )
            }
          />
        ) : (
          <p>
            <LeadStrong>Latihan membalas chat konsumen.</LeadStrong>
            {isNew &&
              " Setelah chat selesai, AI menelaah balasan Anda dan menunjukkan kalimat yang perlu diperbaiki."}
          </p>
        )
      }
    >
      {notice}
      {isNew ? (
        <MobileExampleInline>
          <KetikStagePreview layout="plain" />
        </MobileExampleInline>
      ) : (
        <>
          {ready && followUps.length > 0 && (
            <MobileSection title="Perlu tindak lanjut">
              <MobileRows
                items={followUps.map(({ session, meta, status }) => ({
                  id: session.id,
                  title: session.scenarioTitle,
                  meta: `${formatLandingDay(session.date)} · ${meta}`,
                  onOpen: () => onOpenSession(session),
                  trailing: (
                    <MobileRowStatus warn={status === "Telaah gagal"}>
                      {status}
                    </MobileRowStatus>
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
              title: row.session.scenarioTitle,
              meta: `${row.subjectLabel} · ${formatLandingDay(row.session.date)}`,
              score: String(row.score),
              verdict: scoreVerdict(row.score),
              low: row.score < KETIK_FIX_THRESHOLD,
              onOpen: () => onOpenSession(row.session),
            }))}
            empty="Belum ada hasil telaah. Akhiri chat lalu jalankan telaah AI untuk melihat skornya di sini."
            emptyFilter={`Tidak ada sesi dengan skor di bawah ${KETIK_FIX_THRESHOLD}.`}
          />
          {ready && (
            <MobileAspects
              aspects={aspects}
              lowestLabel={focus?.label}
              max={100}
              sample={average ? `${average.sessions} sesi` : undefined}
              barClassName="bg-module-ketik"
            />
          )}
          <MobileExampleSheet>
            <KetikStagePreview layout="plain" />
          </MobileExampleSheet>
        </>
      )}
    </LandingMobile>
  );
}
