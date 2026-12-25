import type { ComponentProps, ReactNode } from "react";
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
import type { TelefunHistoryLoadState } from "../hooks/useTelefunHistory";
import type { CallRecord } from "../types";
import {
  isNewTelefunUser,
  type TelefunLandingSummary,
} from "../utils/landingSummary";
import {
  TELEFUN_FIX_THRESHOLD,
  formatCallDuration,
  formatTelefunScore,
  telefunScoreVerdict,
} from "../utils/reviewDisplay";
import { TelefunStagePreview } from "./TelefunStagePreview";

/** Halaman awal Telefun di HP (<1024px). */
export function TelefunLandingMobile({
  summary,
  historyState,
  onRetryHistory,
  onOpenSession,
  tools,
  start,
}: {
  summary: TelefunLandingSummary;
  historyState: TelefunHistoryLoadState;
  onRetryHistory: () => void;
  onOpenSession: (record: CallRecord) => void;
  tools: ReactNode;
  start: ComponentProps<typeof LandingMobile>["start"];
}) {
  const { average, focus, analyzing, followUps, recent, aspects, aspectCalls } =
    summary;
  const ready = historyState === "ready";
  const isNew = ready && isNewTelefunUser(summary);
  return (
    <LandingMobile
      module="Telefun"
      description="latihan menerima telepon konsumen"
      tools={tools}
      start={start}
      lead={
        ready && !isNew ? (
          <MobileProgressLead
            testId="telefun-progress-summary"
            average={
              average && {
                score: formatTelefunScore(average.score),
                basis:
                  average.calls === 1
                    ? "dari panggilan terakhir"
                    : `dari ${average.calls} panggilan terakhir`,
              }
            }
            focus={
              focus && { ...focus, score: formatTelefunScore(focus.score) }
            }
            reviewing={
              analyzing > 0 && (
                <>
                  <LeadStrong>{analyzing}</LeadStrong> panggilan sedang
                  dianalisis AI.
                </>
              )
            }
          />
        ) : (
          <p>
            <LeadStrong>Latihan menerima telepon konsumen.</LeadStrong>
            {isNew &&
              " Panggilan direkam, lalu AI menilai cara Anda berbicara dan menandai detik yang perlu diperbaiki."}
          </p>
        )
      }
    >
      {isNew ? (
        <MobileExampleInline>
          <TelefunStagePreview layout="plain" />
        </MobileExampleInline>
      ) : (
        <>
          {ready && followUps.length > 0 && (
            <MobileSection title="Perlu tindak lanjut">
              <MobileRows
                items={followUps.map(({ record, meta, status, tone }) => ({
                  id: record.id,
                  title: record.scenarioTitle,
                  meta: `${formatLandingDay(record.date)} · ${meta}`,
                  onOpen: () => onOpenSession(record),
                  trailing: (
                    <MobileRowStatus warn={tone === "failed"}>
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
              id: row.record.id,
              title: row.record.scenarioTitle,
              meta: `${row.participant} · ${formatLandingDay(row.record.date)} · ${formatCallDuration(row.record.duration)}`,
              score: formatTelefunScore(row.score),
              verdict: telefunScoreVerdict(row.score),
              low: row.score < TELEFUN_FIX_THRESHOLD,
              onOpen: () => onOpenSession(row.record),
            }))}
            empty="Belum ada hasil telaah. Selesaikan panggilan, lalu skor suaranya muncul di sini setelah dianalisis AI."
            emptyFilter={`Tidak ada panggilan dengan skor di bawah ${formatTelefunScore(TELEFUN_FIX_THRESHOLD)}.`}
          />
          {ready && (
            <MobileAspects
              aspects={aspects}
              lowestLabel={focus?.label}
              max={10}
              sample={`${aspectCalls} panggilan`}
              format={formatTelefunScore}
              barClassName="bg-module-telefun"
            />
          )}
          <MobileExampleSheet>
            <TelefunStagePreview layout="plain" />
          </MobileExampleSheet>
        </>
      )}
    </LandingMobile>
  );
}
