import { can } from "@trainers/types";
import { usePdktSubject } from "./utils/usePdktSubject";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { SimulationSubjectPicker } from "../../components/simulation/SimulationSubjectPicker";
import { useAuthStore } from "../../store/authStore";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ArrowRight, History, SlidersHorizontal } from "lucide-react";
import { cn } from "cn";
import { Button } from "../../components/ui/button";
import { HeaderActions } from "../../components/layout/HeaderActions";
import {
  landingNavButtonClass,
  landingNavLabelClass,
  landingPressClass,
} from "../../components/simulation/landing/LandingParts";
import { PdktStagePreview } from "./components/PdktStagePreview";
import {
  PdktLandingOverview,
  type PdktLoadState,
} from "./components/PdktLandingOverview";
import {
  formatPdktRelativeDay,
  summarizePdktLanding,
} from "./utils/landingSummary";
import PdktSimulation from "./simulation";
import { SettingsModal } from "./components/SettingsModal";
import { PdktSettingsNotice } from "./components/PdktSettingsNotice";
import { usePdktSettings } from "./utils/usePdktSettings";
import { mapHistoryRow, type SessionHistory } from "./utils/sessionHistory";
import { UsagePopover } from "../../components/simulation/UsagePopover";
import { useApi } from "../../hooks/useApi";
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

export default function PdktLanding() {
  const navigate = useNavigate();
  const {
    sesi: requestedSessionId,
    ruang,
    email,
    tahap,
    dari,
  } = useSearch({ from: "/pdkt" });
  const view = ruang === 1 || requestedSessionId || email ? "mailbox" : "home";
  const [showSubjectPicker, setShowSubjectPicker] = useState(false);
  const profile = useAuthStore((st) => st.profile);
  const session = useAuthStore((st) => st.session);
  const accountKey = session?.user?.id ?? null;
  const canPickParticipant = can(profile?.role, "simulation.subject.select");
  const [simulationSubject, setSimulationSubject] = usePdktSubject(
    accountKey,
    canPickParticipant,
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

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

  const { data: defaultScenarios } = useApi<PdktScenario[]>("/pdkt/scenarios");
  const { data: defaultConsumerTypesFromApi } = useApi<PdktConsumerType[]>(
    "/pdkt/consumer-types",
  );
  // Daftar ringan (tanpa snapshot) untuk ringkasan dan daftar "Belum dibalas".
  const {
    data: mailboxItems,
    error: mailboxError,
    refetch: refetchMailbox,
  } = useApi<PdktMailboxListItem[]>("/pdkt/mailbox");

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
    if (mailboxId) {
      void navigate({ to: "/pdkt", search: { ruang: 1, email: mailboxId } });
    } else if (canPickParticipant) {
      setShowSubjectPicker(true);
    } else {
      handleConfirmSubject({ type: "self" });
    }
  };

  const handleConfirmSubject = (selection: SimulationSubjectSelection) => {
    setSimulationSubject(selection);
    setShowSubjectPicker(false);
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
  const mailboxState: PdktLoadState = mailboxError
    ? "error"
    : mailboxItems
      ? "ready"
      : "loading";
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

  return (
    <div className="min-h-screen transition-colors duration-500 font-sans">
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
            <HeaderActions>
              <nav aria-label="Menu PDKT" className="flex gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleOpenHistory}
                  className={landingNavButtonClass}
                >
                  <History data-icon="inline-start" />
                  <span className={landingNavLabelClass}>Riwayat</span>
                </Button>
                <UsagePopover
                  module="pdkt"
                  labelClassName={landingNavLabelClass}
                  triggerClassName={cn(
                    landingNavButtonClass,
                    "border-transparent bg-transparent dark:border-transparent dark:bg-transparent",
                  )}
                  sessionDelta={sessionDelta}
                  sessionDeltaPending={sessionDeltaPending}
                  triggerBadge={
                    hasSessionDelta &&
                    sessionDelta && (
                      <span className="text-xs font-semibold text-fg2">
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
                  className={landingNavButtonClass}
                >
                  <SlidersHorizontal data-icon="inline-start" />
                  <span className={landingNavLabelClass}>Pengaturan</span>
                </Button>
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
                className="mt-4 max-w-[60ch] text-base leading-7 text-pretty text-fg2"
              >
                PDKT (
                <span className="font-semibold text-foreground">
                  {PDKT_EXPANDED_TITLE}
                </span>
                ) adalah latihan membalas email konsumen. Baca emailnya sampai
                paham, tulis balasan dengan kata-kata Anda sendiri, lalu AI
                menelaah balasan itu dan menunjukkan bagian yang perlu
                diperbaiki.
              </p>

              <div className="mt-6 flex flex-wrap gap-2 sm:justify-center">
                <Button
                  type="button"
                  size="lg"
                  onClick={() => handleStartSimulation()}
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

              {mailboxState === "ready" && landingSummary.waiting.count > 0 && (
                <p
                  data-testid="pdkt-mailbox-status"
                  className="mt-3 text-[13px] text-fg2"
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
              onRetryHistory={() => {
                setHistoryLoading(true);
                void fetchHistory();
              }}
              onRetryMailbox={() => void refetchMailbox()}
              onOpenMailbox={(mailboxId) =>
                void handleStartSimulation(mailboxId ?? null)
              }
              onOpenSession={handleSelectSession}
              onOpenHistory={handleOpenHistory}
            />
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
              {requestedSessionId && !replaySession ? (
                <div
                  role="status"
                  className="p-6 text-sm text-muted-foreground"
                >
                  Memuat sesi latihan…
                </div>
              ) : (
                <PdktSimulation
                  key={accountKey}
                  canPickParticipant={canPickParticipant}
                  simulationSubject={simulationSubject}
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
          onConfirm={handleConfirmSubject}
          onCancel={() => {
            setShowSubjectPicker(false);
          }}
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
