import { can } from "@trainers/types";
import {
  pdktMailboxPath,
  pdktParticipantId,
  usePdktSubject,
} from "./utils/usePdktSubject";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { SimulationSubjectPicker } from "../../components/simulation/SimulationSubjectPicker";
import { useAuthStore } from "../../store/authStore";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ClipboardList,
  History,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "../../components/ui/button";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { mobileToolClass } from "../../components/simulation/landing/LandingMobile";
import { HeaderActions } from "../../components/layout/HeaderActions";
import {
  landingNavButtonClass,
  landingPressClass,
} from "../../components/simulation/landing/LandingParts";
import { PdktLandingMobile } from "./components/PdktLandingMobile";
import { PdktStagePreview } from "./components/PdktStagePreview";
import {
  PdktLandingOverview,
  type PdktLoadState,
  type PdktMailboxState,
} from "./components/PdktLandingOverview";
import {
  formatPdktRelativeDay,
  summarizePdktLanding,
} from "./utils/landingSummary";
import PdktSimulation from "./simulation";
import { PdktAssignmentDialog } from "./components/PdktAssignmentDialog";
import { SettingsModal } from "./components/SettingsModal";
import { PdktSettingsNotice } from "./components/PdktSettingsNotice";
import { usePdktSettings } from "./utils/usePdktSettings";
import { mapHistoryRow, type SessionHistory } from "./utils/sessionHistory";
import { UsagePopover } from "../../components/simulation/UsagePopover";
import { useApi } from "../../hooks/useApi";
import { usePracticeQuota } from "../../hooks/usePracticeQuota";
import { QuotaLine } from "../../components/simulation/QuotaLine";
import { pdktClient, unwrapResponse } from "../../lib/api";
import type { PdktAppSettings } from "./pdktSettings";
import {
  DEFAULT_PDKT_MODEL_ID,
  PDKT_FALLBACK_CONSUMER_TYPES as defaultConsumerTypes,
} from "./pdktSettings";
import type {
  PdktMailboxListItem,
  PdktScenario,
  PdktConsumerType,
  SimulationSubjectSelection,
} from "@trainers/types";
import { notify } from "../../lib/toast";
import { APP_MODULES } from "../../lib/app-config";
import {
  pollUsageDelta,
  formatUsageDeltaLabel,
  type UsageDelta,
  type UsageSnapshot,
} from "../../lib/usage-snapshot";
import { fetchUsageSummary } from "../../lib/usage-summary";

/** Kepanjangan PDKT dari metadata modul kanonik (`lib/app-config.ts`). */
const PDKT_EXPANDED_TITLE =
  APP_MODULES.find((module) => module.id === "pdkt")?.expandedTitle ??
  "Paham Dulu Kasih Tanggapan";

/**
 * Remounts the page per signed-in account, so practice access, the shared
 * mailbox and history from a previous account are never shown to the next.
 */
export default function PdktLanding() {
  const accountKey = useAuthStore((st) => st.session?.user?.id ?? null);
  return <PdktLandingForAccount key={accountKey ?? "signed-out"} />;
}

function PdktLandingForAccount() {
  const navigate = useNavigate();
  const {
    sesi: requestedSessionId,
    ruang,
    email,
    tahap,
    dari,
  } = useSearch({ from: "/pdkt" });
  // Limit 0 means PDKT practice is not opened for the account: the room and
  // the shared mailbox stay closed until the limit is known to be open
  // (plans/markdown/pdkt-simulation-access.md, option A).
  const quota = usePracticeQuota("pdkt");
  const roomRequested =
    ruang === 1 || Boolean(requestedSessionId) || Boolean(email);
  const view =
    roomRequested && (quota.open || quota.state === "loading")
      ? "mailbox"
      : "home";
  const [showSubjectPicker, setShowSubjectPicker] = useState(false);
  const profile = useAuthStore((st) => st.profile);
  const session = useAuthStore((st) => st.session);
  const accountKey = session?.user?.id ?? null;
  const canPickParticipant = can(profile?.role, "simulation.subject.select");
  const {
    selection: simulationSubject,
    participantName,
    selectSubject,
  } = usePdktSubject(accountKey, canPickParticipant);
  const canAssign = can(profile?.role, "simulation.assignments.write");
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isAssignmentOpen, setIsAssignmentOpen] = useState(false);

  const settingsResource = usePdktSettings(accountKey);
  const { settings } = settingsResource;
  const [history, setHistory] = useState<SessionHistory[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  // Landing data is handed to the session view so it does not refetch it.
  const [historyReady, setHistoryReady] = useState(false);
  const [sessionDelta, setSessionDelta] = useState<UsageDelta | null>(null);
  const [sessionDeltaPending, setSessionDeltaPending] = useState(false);
  const usageSnapshotRef = useRef<UsageSnapshot | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const toolClass = isDesktop ? landingNavButtonClass : mobileToolClass;

  const { data: defaultScenarios } = useApi<PdktScenario[]>("/pdkt/scenarios");
  const { data: defaultConsumerTypesFromApi } = useApi<PdktConsumerType[]>(
    "/pdkt/consumer-types",
  );
  // Daftar ringan (tanpa snapshot) untuk ringkasan dan daftar "Belum dibalas".
  const {
    data: mailboxItems,
    error: mailboxError,
    refetch: refetchMailbox,
  } = useApi<PdktMailboxListItem[]>(
    quota.open ? pdktMailboxPath(simulationSubject) : null,
  );

  const fetchHistory = async () => {
    setHistoryError(false);
    try {
      const res = (await unwrapResponse(
        await pdktClient.history.$get({ query: { view: "list" } }),
      )) as any[];
      if (res) {
        setHistory(res.map(mapHistoryRow));
        setHistoryReady(true);
      }
    } catch (err) {
      console.error("[PDKT] Failed to load history:", err);
      setHistoryError(true);
    } finally {
      setHistoryLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
  }, []);

  const handleSaveSettings = async (newSettings: PdktAppSettings) => {
    await settingsResource.save(newSettings);
  };

  const listedSession = requestedSessionId
    ? (history.find((item) => item.id === requestedSessionId) ?? null)
    : null;
  // The list holds summaries; a replay needs the full session first.
  const [replayDetail, setReplayDetail] = useState<{
    id: string;
    session: SessionHistory | null;
    failed: boolean;
  } | null>(null);
  const summaryId =
    listedSession?.detail === "summary" ? listedSession.id : null;
  useEffect(() => {
    if (!summaryId) return;
    let cancelled = false;
    setReplayDetail({ id: summaryId, session: null, failed: false });
    void (async () => {
      try {
        const row = await unwrapResponse(
          await pdktClient.history[":id"].$get({ param: { id: summaryId } }),
        );
        if (!cancelled)
          setReplayDetail({
            id: summaryId,
            session: row ? mapHistoryRow(row) : null,
            failed: !row,
          });
      } catch (err) {
        console.error("[PDKT] Failed to load session:", err);
        if (!cancelled)
          setReplayDetail({ id: summaryId, session: null, failed: true });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [summaryId]);
  const replayDetailFailed =
    Boolean(summaryId) && replayDetail?.id === summaryId && replayDetail.failed;
  const replaySession = summaryId
    ? replayDetail?.id === summaryId
      ? replayDetail.session
      : null
    : listedSession;
  const selectedId =
    email ??
    (replaySession
      ? (mailboxItems?.find((item) => item.history_id === replaySession.id)
          ?.id ?? `replay_${replaySession.id}`)
      : null);

  const handleSelectSession = (session: SessionHistory) => {
    void navigate({ to: "/pdkt", search: { ruang: 1, sesi: session.id } });
  };

  // Tautan ke ruang dari akun yang belum dibuka kembali ke landing, tempat
  // keterangan aksesnya tampil.
  useEffect(() => {
    if (!roomRequested || quota.state !== "ready" || quota.open) return;
    void navigate({ to: "/pdkt", search: {}, replace: true });
  }, [roomRequested, quota.state, quota.open, navigate]);

  // Tautan valid tetap di URL. Hanya sesi hilang/gagal yang kembali ke landing.
  useEffect(() => {
    if (!requestedSessionId || (!historyError && !historyReady)) return;
    if (!historyError && listedSession && !replayDetailFailed) return;
    notify.error(
      historyError || replayDetailFailed
        ? "Riwayat belum bisa dimuat, jadi sesi itu belum bisa dibuka."
        : "Sesi itu tidak ada lagi di riwayat Anda.",
    );
    void navigate({ to: "/pdkt", search: {}, replace: true });
  }, [
    requestedSessionId,
    historyReady,
    historyError,
    listedSession,
    replayDetailFailed,
    navigate,
  ]);

  // Berpindah Pahami/Telaah pada email yang sama mempertahankan asal Riwayat.
  const handleSelectedIdChange = useCallback(
    (id: string | null, replace = false, review = false) =>
      navigate({
        to: "/pdkt",
        search: {
          ruang: 1,
          ...(id ? { email: id } : {}),
          ...(id && review ? { tahap: "telaah" as const } : {}),
          ...(id && dari && id === selectedId ? { dari } : {}),
        },
        replace,
      }),
    [navigate, dari, selectedId],
  );

  const captureUsageBaseline = useCallback(async () => {
    try {
      const summary = await fetchUsageSummary("pdkt");
      if (summary) {
        usageSnapshotRef.current = summary;
      }
    } catch (err) {
      console.error("[PDKT] Failed to capture usage baseline:", err);
    }
  }, []);

  useEffect(() => {
    if (view !== "mailbox") return;
    void captureUsageBaseline();
    setSessionDelta(null);
    setSessionDeltaPending(false);
  }, [view, captureUsageBaseline]);

  // Baseline diambil ulang tepat sebelum setiap balasan, jadi selisihnya adalah
  // pemakaian balasan terakhir (kirim + telaah). "Masih dihitung" hanya tampil
  // selama `computeUsageDeltaNow` berjalan; balasan yang gagal terkirim tidak
  // menyalakannya.
  const computeUsageDeltaNow = async (reason: "reply" | "review") => {
    if (!usageSnapshotRef.current) {
      setSessionDeltaPending(false);
      return;
    }
    setSessionDeltaPending(true);
    try {
      const delta = await pollUsageDelta(
        () => fetchUsageSummary("pdkt"),
        usageSnapshotRef.current,
      );
      setSessionDelta(delta);
      // Satu pemberitahuan per balasan: setelah telaah selesai, saat biaya
      // pembuatan email dan telaah sudah tercatat.
      if (
        reason === "review" &&
        delta &&
        (delta.costIdr > 0 || delta.totalTokens > 0)
      ) {
        const format = (v: number) =>
          v.toLocaleString("id-ID", {
            style: "currency",
            currency: "IDR",
            minimumFractionDigits: 0,
          });
        const parts: string[] = [];
        const sim = delta.breakdown.simulation;
        const rev = delta.breakdown.review;

        if (sim.costIdr > 0 || sim.calls > 0) {
          parts.push(`Pembuatan email ${format(sim.costIdr)}`);
        }
        if (rev.costIdr > 0 || rev.calls > 0) {
          parts.push(`Telaah balasan ${format(rev.costIdr)}`);
        }
        notify.info(
          `Pemakaian AI: ${formatUsageDeltaLabel(delta)}`,
          parts.length ? parts.join(" · ") : undefined,
        );
      }
    } catch (err) {
      console.error("[PDKT] Failed to compute usage delta:", err);
    } finally {
      setSessionDeltaPending(false);
    }
  };

  useEffect(() => {
    setShowSubjectPicker(false);
  }, [accountKey, canPickParticipant]);

  const handleStartSimulation = (mailboxId: string | null = null) => {
    if (!quota.open) return;
    if (mailboxId) {
      void navigate({ to: "/pdkt", search: { ruang: 1, email: mailboxId } });
    } else if (canPickParticipant) {
      setShowSubjectPicker(true);
    } else {
      handleConfirmSubject({ type: "self" }, null);
    }
  };

  const handleConfirmSubject = (
    selection: SimulationSubjectSelection,
    name: string | null,
  ) => {
    setShowSubjectPicker(false);
    if (!quota.open) return;
    selectSubject(selection, name);
    void navigate({ to: "/pdkt", search: { ruang: 1 } });
  };

  const handleSessionHistoryChange = useCallback(
    (nextHistory: SessionHistory[]) => {
      setHistory(nextHistory);
      setHistoryReady(true);
    },
    [],
  );

  const handleOpenSettings = () => {
    setIsSettingsOpen(true);
  };

  const handleOpenHistory = () => {
    void navigate({ to: "/pdkt/history" });
  };

  const hasSessionDelta = Boolean(
    sessionDelta &&
    (sessionDelta.costIdr > 0 ||
      sessionDelta.totalTokens > 0 ||
      sessionDelta.totalCalls > 0),
  );
  const historyState: PdktLoadState = historyLoading
    ? "loading"
    : historyError
      ? "error"
      : "ready";
  const mailboxState: PdktMailboxState = !quota.open
    ? quota.state === "loading"
      ? "loading"
      : "locked"
    : mailboxError
      ? "error"
      : mailboxItems
        ? "ready"
        : "loading";
  // Only a closed module or a failed check needs a line under the button;
  // the room itself shows today's remaining new emails.
  const accessNoteId =
    quota.state === "error"
      ? "pdkt-access-problem"
      : quota.status?.limit === 0
        ? "pdkt-access-status"
        : undefined;
  const landingSummary = useMemo(
    () => summarizePdktLanding(history, mailboxItems ?? []),
    [history, mailboxItems],
  );

  const oldestWaitingDay = formatPdktRelativeDay(
    landingSummary.waiting.oldestAt,
  );

  const currentSettings: PdktAppSettings = settings || {
    scenarios: defaultScenarios || [],
    consumerTypes: defaultConsumerTypesFromApi || defaultConsumerTypes,
    enableImageGeneration: true,
    globalConsumerTypeId: "random",
    selectedModel: DEFAULT_PDKT_MODEL_ID,
    consumerNameMentionPattern: "random",
    writingStyleMode: "training",
  };

  const tools = (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={handleOpenHistory}
        className={toolClass}
      >
        <History data-icon="inline-start" />
        Riwayat
      </Button>
      {canAssign && (
        <Button
          type="button"
          variant="ghost"
          onClick={() => setIsAssignmentOpen(true)}
          disabled={settingsResource.status !== "ready"}
          className={toolClass}
        >
          <ClipboardList data-icon="inline-start" />
          Penugasan
        </Button>
      )}
      <UsagePopover
        module="pdkt"
        shortLabel={!isDesktop}
        triggerClassName={cn(
          toolClass,
          isDesktop &&
            "border-transparent bg-transparent dark:border-transparent dark:bg-transparent",
        )}
        sessionDelta={sessionDelta}
        sessionDeltaPending={sessionDeltaPending}
        triggerBadge={
          hasSessionDelta &&
          sessionDelta && (
            <span className="text-caption font-semibold text-fg2">
              <span className="sr-only">Balasan terakhir </span>
              {formatUsageDeltaLabel(sessionDelta)}
            </span>
          )
        }
      />
      <Button
        type="button"
        variant="ghost"
        onClick={handleOpenSettings}
        disabled={settingsResource.status !== "ready"}
        className={toolClass}
      >
        <SlidersHorizontal data-icon="inline-start" />
        Pengaturan
      </Button>
    </>
  );
  const accessNote =
    quota.state === "error" ? (
      <div
        id="pdkt-access-problem"
        role="alert"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-label text-fg2"
      >
        <span>Akses latihan PDKT belum bisa diperiksa.</span>
        <Button
          type="button"
          variant="link"
          className="h-auto min-h-[44px] px-0"
          onClick={() => void quota.refetch()}
        >
          Coba lagi
        </Button>
      </div>
    ) : (
      quota.status?.limit === 0 && (
        <QuotaLine id="pdkt-access-status" status={quota.status} />
      )
    );
  const retryHistory = () => {
    setHistoryLoading(true);
    void fetchHistory();
  };
  const openMailbox = (mailboxId?: string) =>
    void handleStartSimulation(mailboxId ?? null);

  return (
    <div className="lg:min-h-screen transition-colors duration-500 font-sans">
      <AnimatePresence mode="wait">
        {view === "home" ? (
          <motion.div
            key="home"
            initial={shouldReduceMotion ? false : { opacity: 0, y: 20 }}
            animate={shouldReduceMotion ? { opacity: 1 } : { opacity: 1, y: 0 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={shouldReduceMotion ? { duration: 0 } : undefined}
            className="relative z-10"
          >
            {isDesktop ? (
              <>
                <HeaderActions>
                  <nav aria-label="Menu PDKT" className="flex gap-0.5">
                    {tools}
                  </nav>
                </HeaderActions>

                <section
                  aria-labelledby="pdkt-hero-title"
                  className="mx-auto flex w-full max-w-6xl flex-col items-start px-4 pt-8 sm:items-center sm:px-6 sm:pt-12 sm:text-center"
                >
                  <h1
                    id="pdkt-hero-title"
                    className="max-w-[24ch] font-display text-4xl leading-[1.06] font-extrabold tracking-[-0.035em] text-balance text-foreground sm:text-5xl lg:text-[3.25rem]"
                  >
                    Pahami keluhannya.{" "}
                    <span className="block text-module-pdkt">
                      Balas dengan tepat.
                    </span>
                  </h1>
                  <p
                    data-testid="pdkt-hero-intro"
                    className="mt-4 max-w-[60ch] text-body leading-7 text-pretty text-fg2"
                  >
                    PDKT (
                    <span className="font-semibold text-foreground">
                      {PDKT_EXPANDED_TITLE}
                    </span>
                    ) adalah latihan membalas email konsumen. Baca emailnya
                    sampai paham, tulis balasan dengan kata-kata Anda sendiri,
                    lalu AI menelaah balasan itu dan menunjukkan bagian yang
                    perlu diperbaiki.
                  </p>

                  <div className="mt-6 flex flex-wrap gap-2 sm:justify-center">
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => handleStartSimulation()}
                      disabled={!quota.open}
                      aria-describedby={accessNoteId}
                      className={cn(
                        landingPressClass,
                        "min-h-[44px] gap-2.5 px-5 font-semibold",
                      )}
                    >
                      Mulai simulasi
                      <ArrowRight data-icon="inline-end" />
                    </Button>
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      onClick={handleOpenHistory}
                      className={cn(landingPressClass, "min-h-[44px] px-4")}
                    >
                      Lihat riwayat
                    </Button>
                  </div>

                  {accessNote && <div className="mt-3">{accessNote}</div>}

                  {mailboxState === "ready" &&
                    landingSummary.waiting.count > 0 && (
                      <p
                        data-testid="pdkt-mailbox-status"
                        className="mt-3 text-label text-fg2"
                      >
                        Kotak masuk:{" "}
                        <strong className="font-semibold text-foreground">
                          {landingSummary.waiting.count} email belum dibalas
                        </strong>
                        {oldestWaitingDay !== "-" &&
                          ` · yang tertua masuk ${oldestWaitingDay.toLowerCase()}`}
                        .
                      </p>
                    )}

                  <div className="mt-8 w-full sm:mt-10">
                    <PdktStagePreview />
                  </div>
                </section>

                <PdktSettingsNotice
                  status={settingsResource.status}
                  onRetry={() => void settingsResource.reload()}
                />
                <PdktLandingOverview
                  summary={landingSummary}
                  historyState={historyState}
                  mailboxState={mailboxState}
                  onRetryHistory={retryHistory}
                  onRetryMailbox={() => void refetchMailbox()}
                  onOpenMailbox={openMailbox}
                  onOpenSession={handleSelectSession}
                  onOpenHistory={handleOpenHistory}
                />
              </>
            ) : (
              <PdktLandingMobile
                summary={landingSummary}
                historyState={historyState}
                mailboxState={mailboxState}
                onRetryHistory={retryHistory}
                onRetryMailbox={() => void refetchMailbox()}
                onOpenMailbox={openMailbox}
                onOpenSession={handleSelectSession}
                tools={tools}
                notice={
                  settingsResource.status !== "ready" && (
                    <div className="-mx-4 -my-3">
                      <PdktSettingsNotice
                        status={settingsResource.status}
                        onRetry={() => void settingsResource.reload()}
                      />
                    </div>
                  )
                }
                start={{
                  onClick: () => handleStartSimulation(),
                  disabled: !quota.open,
                  describedBy: accessNoteId,
                  note: accessNote,
                }}
              />
            )}
          </motion.div>
        ) : (
          <motion.div
            key="mailbox"
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : undefined}
            className="fixed inset-0 z-[100] flex flex-col overflow-hidden transition-colors duration-500 bg-background"
          >
            <div className="w-full h-full relative flex flex-col bg-card">
              {!quota.open ? (
                <div
                  role="status"
                  className="p-6 text-label text-muted-foreground"
                >
                  Memeriksa akses latihan…
                </div>
              ) : requestedSessionId && !replaySession ? (
                <div
                  role="status"
                  className="p-6 text-label text-muted-foreground"
                >
                  Memuat sesi latihan…
                </div>
              ) : (
                <PdktSimulation
                  // Another participant opens a fresh room: nothing of the
                  // previous person's emails or drafts stays behind.
                  key={`${accountKey}:${pdktParticipantId(simulationSubject) ?? "self"}`}
                  canPickParticipant={canPickParticipant}
                  simulationSubject={simulationSubject}
                  participantName={participantName}
                  onChangeParticipant={
                    canPickParticipant
                      ? () => setShowSubjectPicker(true)
                      : undefined
                  }
                  selectedId={selectedId}
                  isReviewOpen={
                    tahap === "telaah" || Boolean(requestedSessionId)
                  }
                  onSelectedIdChange={handleSelectedIdChange}
                  onBack={() => {
                    void navigate({ to: "/pdkt", search: {} });
                    void refetchMailbox();
                  }}
                  onBackToHistory={
                    dari === "riwayat" ? handleOpenHistory : undefined
                  }
                  onBeforeActivity={captureUsageBaseline}
                  onAfterActivity={(reason) =>
                    void computeUsageDeltaNow(reason)
                  }
                  initialReplaySession={replaySession}
                  settingsResource={settingsResource}
                  initialHistory={historyReady ? history : undefined}
                  onHistoryChange={handleSessionHistoryChange}
                  initialScenarios={defaultScenarios ?? undefined}
                  initialConsumerTypes={
                    defaultConsumerTypesFromApi ?? undefined
                  }
                />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {showSubjectPicker && (
        <SimulationSubjectPicker
          accountKey={accountKey}
          canPickParticipant={canPickParticipant}
          module="pdkt"
          onConfirm={handleConfirmSubject}
          onCancel={() => {
            setShowSubjectPicker(false);
          }}
        />
      )}
      {isAssignmentOpen && canAssign && (
        <PdktAssignmentDialog
          settings={currentSettings}
          onCreated={() => void refetchMailbox()}
          onClose={() => setIsAssignmentOpen(false)}
        />
      )}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={currentSettings}
        onSave={handleSaveSettings}
        defaultScenarios={defaultScenarios || []}
        defaultConsumerTypes={
          defaultConsumerTypesFromApi || defaultConsumerTypes
        }
      />
    </div>
  );
}
