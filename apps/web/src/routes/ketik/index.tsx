import { can, normalizeRole } from "@trainers/types";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  ClipboardList,
  History,
  SlidersHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  KetikAppSettings,
  KetikSessionHistoryItem,
  KetikHistorySummaryItem,
  SimulationSubjectSelection,
} from "@trainers/types";
import { DEFAULT_KETIK_SETTINGS, KETIK_ERROR_MESSAGES } from "@trainers/types";
import { ketikApi } from "./ketikApi";
import {
  sessionReducer,
  type SessionEvent,
  type SessionState,
} from "./hooks/sessionLifecycle";
import { KetikLandingMobile } from "./components/KetikLandingMobile";
import { KetikStagePreview } from "./components/KetikStagePreview";
import {
  KetikLandingOverview,
  type KetikLoadState,
} from "./components/KetikLandingOverview";
import { KetikReviewStage } from "./components/KetikReviewStage";
import { ChatInterface } from "./components/ChatInterface";
import { SettingsModal } from "./components/SettingsModal";
import {
  useKetikHistoryDetail,
  useKetikLandingSummary,
} from "./hooks/useKetikHistoryDetail";
import { UsagePopover } from "../../components/simulation/UsagePopover";
import { LG_MEDIA_QUERY, useMediaQuery } from "@/hooks/useMediaQuery";
import { mobileToolClass } from "../../components/simulation/landing/LandingMobile";
import { HeaderActions } from "../../components/layout/HeaderActions";
import {
  landingNavButtonClass,
  landingPressClass,
} from "../../components/simulation/landing/LandingParts";
import { SimulationSubjectPicker } from "../../components/simulation/SimulationSubjectPicker";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { useAuthStore } from "../../store/authStore";
import { APP_MODULES } from "../../lib/app-config";
import { notify } from "../../lib/toast";
import { practiceQuotaMessage } from "../../lib/practice-quota";
import { usePracticeQuota } from "../../hooks/usePracticeQuota";
import { QuotaLine } from "../../components/simulation/QuotaLine";
import { formatUsageDeltaLabel } from "../../lib/usage-snapshot";
import { useKetikUsageDelta } from "./hooks/useKetikUsageDelta";
import { KetikAssignmentDialog } from "./components/KetikAssignmentDialog";
import { SimulationAssignmentDialog } from "../../components/simulation/assignment/SimulationAssignmentDialog";
import { simulationAssignmentsApi } from "../../lib/simulation-assignments";
import { describeKetikTraining } from "./trainingSummary";

/** Kepanjangan KETIK dari metadata modul kanonik (`lib/app-config.ts`). */
const KETIK_EXPANDED_TITLE =
  APP_MODULES.find((module) => module.id === "ketik")?.expandedTitle ??
  "Kelas Etika & Trik Komunikasi";

function isCurrentAccount(accountId: string | undefined) {
  return useAuthStore.getState().session?.user?.id === accountId;
}

export default function KetikLanding() {
  const navigate = useNavigate();
  const { sesi: requestedSessionId, tahap } = useSearch({ from: "/ketik" });
  const chatRequested = tahap === "chat";
  const session = useAuthStore((s) => s.session);
  const userId = session?.user?.id;
  const profile = useAuthStore((s) => s.profile);
  const normalizedRole = normalizeRole(
    profile?.role?.trim().toLowerCase() || "",
  );
  const canManageTemplates = normalizedRole === "admin";
  const canStartReview = can(normalizedRole, "ketik.review");
  const canPickParticipant = can(normalizedRole, "simulation.subject.select");
  const accountKey = userId ?? null;
  const shouldReduceMotion = useReducedMotion();
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const toolClass = isDesktop ? landingNavButtonClass : mobileToolClass;

  const [settings, setSettings] = useState<KetikAppSettings>(
    DEFAULT_KETIK_SETTINGS,
  );
  const [settingsLoad, setSettingsLoad] = useState<{
    userId: string | undefined;
    state: KetikLoadState;
  }>({ userId, state: "loading" });
  const settingsState =
    settingsLoad.userId === userId ? settingsLoad.state : "loading";
  const settingsRequestRef = useRef(0);
  const { summary, historyState, loadHistory } = useKetikLandingSummary(userId);
  const { reviewSession, detailState, retryDetail, updateDetail } =
    useKetikHistoryDetail(
      userId,
      chatRequested ? undefined : requestedSessionId,
    );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [flow, dispatchSession] = useReducer(
    sessionReducer,
    { sessionId: requestedSessionId, chat: chatRequested },
    (route) => sessionReducer({ status: "home" }, { type: "route", ...route }),
  );
  const flowRef = useRef<SessionState>(flow);
  const transitionSession = useCallback((event: SessionEvent) => {
    flowRef.current = sessionReducer(flowRef.current, event);
    dispatchSession(event);
  }, []);
  const activeChat =
    flow.status === "chat" || flow.status === "finishing" ? flow.session : null;
  const isStarting = flow.status === "starting";
  const isSaving = flow.status === "finishing";
  const showSubjectPicker = flow.status === "picking";
  const resumeError = flow.status === "resume-failed";
  const resumeId = flow.status === "resuming" ? flow.sessionId : null;
  const startRequest = useRef<{ id: string; subjectKey: string } | null>(null);
  const [assignment, setAssignment] = useState<{
    userId: string | undefined;
    state: KetikLoadState;
    /** A scenario is ready: from the linked participant or the account. */
    assigned: boolean;
  }>({ userId, state: "loading", assigned: false });
  const [assignmentAttempt, setAssignmentAttempt] = useState(0);
  const [assignmentDialog, setAssignmentDialog] = useState<
    "closed" | "participants" | "accounts"
  >("closed");
  const needsAssignment =
    normalizedRole === "agent" || normalizedRole === "leader";
  const assignmentState =
    assignment.userId === userId ? assignment.state : "loading";
  const assignmentBlocked =
    needsAssignment && (assignmentState !== "ready" || !assignment.assigned);
  const quota = usePracticeQuota("ketik");
  useEffect(() => {
    if (!needsAssignment) return;
    let cancelled = false;
    setAssignment({ userId, state: "loading", assigned: false });
    void Promise.all([
      simulationAssignmentsApi.isAssigned("ketik", null),
      ketikApi.getAssignment(),
    ])
      .then(([participant, account]) => {
        if (!cancelled)
          setAssignment({
            userId,
            state: "ready",
            assigned: participant || Boolean(account.assignment),
          });
      })
      .catch(() => {
        if (!cancelled)
          setAssignment({ userId, state: "error", assigned: false });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, needsAssignment, assignmentAttempt]);
  useEffect(() => {
    transitionSession({ type: "reset" });
    setAssignmentDialog("closed");
    startRequest.current = null;
  }, [userId, transitionSession]);
  useEffect(() => {
    transitionSession({
      type: "route",
      sessionId: requestedSessionId,
      chat: chatRequested,
    });
  }, [userId, requestedSessionId, chatRequested, transitionSession]);
  useEffect(() => {
    if (!resumeId) return;
    let cancelled = false;
    void ketikApi
      .getSession(resumeId)
      .then(async (loaded) => {
        if (cancelled) return;
        if (loaded.state === "active") {
          transitionSession({ type: "resumed", session: loaded });
          return;
        }
        if (loaded.state === "discarded") {
          transitionSession({ type: "finished", hasHistory: false });
          void navigate({ to: "/ketik", search: {}, replace: true });
          return;
        }
        const item = await ketikApi.finishSession(loaded.id);
        if (cancelled) return;
        if (!item) throw new Error("Finished session missing");
        transitionSession({ type: "finished", hasHistory: true });
        loadHistory();
        void navigate({
          to: "/ketik",
          search: { sesi: item.id, tahap: "telaah" },
          replace: true,
        });
      })
      .catch(() => {
        if (!cancelled) transitionSession({ type: "resume-failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [resumeId, userId, navigate, loadHistory, transitionSession]);
  const usage = useKetikUsageDelta(userId, requestedSessionId);
  const {
    sessionDelta,
    sessionDeltaPending,
    compute: computeUsageDelta,
  } = usage;

  const loadSettings = useCallback(async () => {
    const request = ++settingsRequestRef.current;
    setSettingsLoad({ userId, state: "loading" });
    try {
      const loaded = await ketikApi.getSettings(userId);
      if (request !== settingsRequestRef.current) return;
      setSettings(loaded);
      setSettingsLoad({ userId, state: "ready" });
    } catch {
      if (request !== settingsRequestRef.current) return;
      setSettingsLoad({ userId, state: "error" });
    }
  }, [userId]);

  useEffect(() => {
    setIsSettingsOpen(false);
    void loadSettings();
    return () => {
      settingsRequestRef.current += 1;
    };
  }, [loadSettings]);

  useEffect(() => {
    transitionSession({ type: "cancel-pick" });
  }, [accountKey, canPickParticipant, transitionSession]);

  const openSession = (item: KetikHistorySummaryItem) => {
    void navigate({ to: "/ketik", search: { sesi: item.id, tahap: "telaah" } });
  };

  const openHistory = () => {
    void navigate({ to: "/ketik/history" });
  };

  const startSimulation = async (subject: SimulationSubjectSelection) => {
    if (
      settingsState !== "ready" ||
      assignmentBlocked ||
      quota.blocked ||
      !["home", "picking"].includes(flowRef.current.status)
    )
      return;
    const account = userId;
    transitionSession({ type: "start" });
    const startingState = flowRef.current;
    const subjectKey = subject.type === "self" ? "self" : subject.participantId;
    if (startRequest.current?.subjectKey !== subjectKey)
      startRequest.current = { id: crypto.randomUUID(), subjectKey };
    const request = startRequest.current;
    // Starting makes no AI call: capture usage in the background, never block chat.
    const usageScope = usage.begin();
    try {
      const started = await ketikApi.startSession(request.id, subject);
      if (!isCurrentAccount(account) || flowRef.current !== startingState) {
        usage.cancel(usageScope);
        return;
      }
      usage.bind(usageScope, started.id);
      startRequest.current = null;
      transitionSession({ type: "started", session: started });
      await navigate({
        to: "/ketik",
        search: { sesi: started.id, tahap: "chat" },
      });
    } catch (error) {
      if (isCurrentAccount(account) && flowRef.current === startingState) {
        usage.cancel(usageScope);
        transitionSession({ type: "start-failed" });
        notify.error(
          practiceQuotaMessage(error) ??
            "Sesi belum bisa dimulai. Periksa penugasan dan pengaturan, lalu coba lagi.",
        );
      }
    } finally {
      void quota.refetch();
    }
  };
  const requestStartSimulation = () => {
    if (
      settingsState !== "ready" ||
      assignmentBlocked ||
      quota.blocked ||
      isStarting
    )
      return;
    if (canPickParticipant) transitionSession({ type: "pick" });
    else void startSimulation({ type: "self" });
  };
  const endSession = async () => {
    if (flowRef.current.status !== "chat") return;
    const chat = flowRef.current.session;
    const account = userId;
    transitionSession({ type: "finish" });
    const finishingState = flowRef.current;
    const stillFinishing = () =>
      isCurrentAccount(account) && flowRef.current === finishingState;
    try {
      const item = await ketikApi.finishSession(chat.id);
      if (!stillFinishing()) return;
      if (!item) {
        await navigate({ to: "/ketik", search: {} });
        transitionSession({ type: "finished", hasHistory: false });
        return;
      }
      loadHistory();
      void computeUsageDelta(false);
      await navigate({
        to: "/ketik",
        search: { sesi: item.id, tahap: "telaah" },
      });
      transitionSession({ type: "finished", hasHistory: true });
    } catch {
      if (stillFinishing()) {
        transitionSession({ type: "finish-failed" });
        notify.error(
          "Percakapan belum tersimpan. Chat tetap terbuka, coba akhiri lagi.",
        );
      }
    }
  };

  const reviewSessionRef = useRef(reviewSession);
  const computeUsageDeltaRef = useRef(computeUsageDelta);
  useEffect(() => {
    reviewSessionRef.current = reviewSession;
    computeUsageDeltaRef.current = computeUsageDelta;
  });
  const handleSessionChange = useCallback(
    (updated: KetikSessionHistoryItem) => {
      const previous = reviewSessionRef.current;
      if (!previous || previous.id !== updated.id) return;
      if (
        updated.reviewStatus === "completed" &&
        previous.reviewStatus !== "completed"
      ) {
        void computeUsageDeltaRef.current(true);
      }
      updateDetail({
        ...updated,
        previousFinalScore: previous.previousFinalScore,
        attachments: previous.attachments,
      });
      loadHistory();
    },
    [updateDetail, loadHistory],
  );

  const handleSaveSettings = async (newSettings: KetikAppSettings) => {
    await ketikApi.saveSettings(newSettings, userId);
    setSettings(newSettings);
  };

  const handleSaveTemplates = async (newSettings: KetikAppSettings) => {
    await ketikApi.saveTemplates(newSettings.globalQuickTemplates ?? []);
    setSettings(newSettings);
  };

  const hasSessionDelta = Boolean(
    sessionDelta &&
    (sessionDelta.costIdr > 0 ||
      sessionDelta.totalTokens > 0 ||
      sessionDelta.totalCalls > 0),
  );

  const view =
    flow.status === "chat" || flow.status === "finishing"
      ? "chat"
      : flow.status === "resuming" || flow.status === "resume-failed"
        ? "resume"
        : flow.status === "review"
          ? "telaah"
          : "home";

  const tools = (
    <>
      <Button
        type="button"
        variant="ghost"
        onClick={openHistory}
        className={toolClass}
      >
        <History data-icon="inline-start" />
        Riwayat
      </Button>
      {can(normalizedRole, "ketik.assignments.write") && (
        <Button
          type="button"
          variant="ghost"
          className={toolClass}
          onClick={() => setAssignmentDialog("participants")}
          disabled={settingsState !== "ready"}
        >
          <ClipboardList data-icon="inline-start" />
          Penugasan
        </Button>
      )}
      <UsagePopover
        module="ketik"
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
            <span className="text-caption font-semibold text-module-ketik">
              <span className="sr-only">Sesi terakhir </span>
              {formatUsageDeltaLabel(sessionDelta)}
            </span>
          )
        }
      />
      <Button
        type="button"
        variant="ghost"
        onClick={() => setIsSettingsOpen(true)}
        disabled={settingsState !== "ready"}
        className={toolClass}
      >
        <SlidersHorizontal data-icon="inline-start" />
        Pengaturan
      </Button>
    </>
  );
  const startNotice = (
    <>
      {settingsState === "loading" && (
        <p
          id="ketik-settings-status"
          role="status"
          className="text-label text-fg2"
        >
          Memuat pengaturan…
        </p>
      )}
      {settingsState === "error" && (
        <div
          id="ketik-settings-status"
          role="alert"
          className="flex flex-wrap items-center gap-3 text-label text-foreground sm:justify-center"
        >
          <p>{KETIK_ERROR_MESSAGES.SETTINGS_LOAD_FAILED}</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadSettings()}
            className="min-h-[44px]"
          >
            Coba muat pengaturan
          </Button>
        </div>
      )}
      {needsAssignment && (
        <div
          id="ketik-assignment-status"
          role={assignmentState === "error" ? "alert" : "status"}
          className="max-w-prose text-label text-fg2"
        >
          {assignmentState === "loading"
            ? "Memuat penugasan…"
            : assignmentState === "error"
              ? "Penugasan belum bisa dimuat. Coba lagi."
              : assignment.assigned
                ? "Skenario sudah ditugaskan. Pengaturan pribadi dapat Anda sesuaikan."
                : "Belum ada penugasan. Hubungi trainer untuk mendapatkan skenario latihan."}
          {(assignmentState === "error" ||
            (assignmentState === "ready" && !assignment.assigned)) && (
            <Button
              type="button"
              variant="outline"
              className="mt-2 min-h-[44px]"
              onClick={() => setAssignmentAttempt((n) => n + 1)}
            >
              Coba muat penugasan
            </Button>
          )}
        </div>
      )}
    </>
  );
  const startDescribedBy =
    settingsState !== "ready"
      ? "ketik-settings-status"
      : assignmentBlocked
        ? "ketik-assignment-status"
        : quota.status?.limit != null
          ? "ketik-quota-status"
          : undefined;
  const startDisabled =
    settingsState !== "ready" ||
    assignmentBlocked ||
    quota.blocked ||
    isStarting;

  return (
    <div className="lg:min-h-screen font-sans">
      <AnimatePresence mode="wait">
        {view === "home" && (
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
                  <nav aria-label="Menu KETIK" className="flex gap-0.5">
                    {tools}
                  </nav>
                </HeaderActions>

                <section
                  aria-labelledby="ketik-hero-title"
                  className="mx-auto flex w-full max-w-6xl flex-col items-start px-4 pt-8 sm:items-center sm:px-6 sm:pt-12 sm:text-center"
                >
                  <h1
                    id="ketik-hero-title"
                    className="max-w-[20ch] font-display text-4xl leading-[1.06] font-extrabold tracking-[-0.035em] text-balance text-foreground sm:text-5xl lg:text-[3.25rem]"
                  >
                    Pahami konsumennya.{" "}
                    <span className="block text-module-ketik">
                      Balas chat dengan tepat.
                    </span>
                  </h1>
                  <p className="mt-4 max-w-[58ch] text-body leading-7 text-pretty text-fg2">
                    KETIK (
                    <span className="font-semibold text-foreground">
                      {KETIK_EXPANDED_TITLE}
                    </span>
                    ) adalah latihan membalas chat konsumen. Chat berjalan
                    seperti percakapan nyata, lalu AI menelaah setiap balasan
                    Anda dan menunjukkan kalimat yang perlu diperbaiki.
                  </p>

                  <div className="mt-6 flex flex-wrap gap-2 sm:justify-center">
                    <Button
                      type="button"
                      size="lg"
                      onClick={requestStartSimulation}
                      disabled={startDisabled}
                      aria-describedby={startDescribedBy}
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
                      onClick={openHistory}
                      className={cn(landingPressClass, "min-h-[44px] px-4")}
                    >
                      Lihat riwayat
                    </Button>
                  </div>

                  <div className="mt-3 flex flex-col gap-2 sm:items-center">
                    <QuotaLine id="ketik-quota-status" status={quota.status} />
                    {startNotice}
                  </div>

                  <div className="mt-8 w-full sm:mt-10">
                    <KetikStagePreview />
                  </div>
                </section>

                <KetikLandingOverview
                  summary={summary}
                  historyState={historyState}
                  onRetryHistory={() => void loadHistory()}
                  onOpenSession={openSession}
                  onOpenHistory={openHistory}
                />
              </>
            ) : (
              <KetikLandingMobile
                summary={summary}
                historyState={historyState}
                onRetryHistory={() => void loadHistory()}
                onOpenSession={openSession}
                tools={tools}
                notice={
                  (settingsState !== "ready" || needsAssignment) && (
                    <div className="flex flex-col gap-2">{startNotice}</div>
                  )
                }
                start={{
                  onClick: requestStartSimulation,
                  disabled: startDisabled,
                  describedBy: startDescribedBy,
                  note: (
                    <QuotaLine id="ketik-quota-status" status={quota.status} />
                  ),
                }}
              />
            )}
          </motion.div>
        )}

        {view === "chat" && activeChat && (
          <motion.div
            key="chat"
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={shouldReduceMotion ? { duration: 0 } : undefined}
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-background p-2 sm:p-4 md:p-6"
          >
            <Card className="h-full w-full max-w-5xl overflow-hidden border-border bg-card p-0 md:max-h-[92vh] md:rounded-xl">
              <ChatInterface
                key={activeChat.id}
                session={activeChat}
                onEndSession={() => void endSession()}
                isEnding={isSaving}
                templates={settings.quickTemplates}
              />
            </Card>
          </motion.div>
        )}

        {view === "resume" && (
          <div
            key="resume"
            className="mx-auto max-w-6xl px-6 py-10"
            role={resumeError ? "alert" : "status"}
          >
            <p>
              {resumeError
                ? "Sesi belum bisa dimuat. Coba lagi."
                : "Memuat sesi chat…"}
            </p>
            {resumeError && (
              <div className="mt-3 flex flex-wrap gap-3">
                <Button
                  onClick={() => transitionSession({ type: "retry-resume" })}
                >
                  Coba muat sesi
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void navigate({ to: "/ketik", search: {} })}
                >
                  Kembali ke KETIK
                </Button>
              </div>
            )}
          </div>
        )}
        {view === "telaah" &&
          (reviewSession ? (
            <KetikReviewStage
              key={reviewSession.id}
              session={reviewSession}
              previousScore={reviewSession.previousFinalScore}
              canStartReview={canStartReview}
              onSessionChange={handleSessionChange}
              onBack={() => void navigate({ to: "/ketik", search: {} })}
              onPracticeAgain={() => {
                void navigate({ to: "/ketik", search: {} });
                requestStartSimulation();
              }}
            />
          ) : detailState === "error" ? (
            <div
              key="telaah-error"
              className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-10"
            >
              <p role="alert">
                Sesi belum bisa dimuat. Sesi mungkin sudah dihapus atau tidak
                dapat diakses.
              </p>
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={retryDetail}
              >
                Coba lagi
              </Button>
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={() => void navigate({ to: "/ketik", search: {} })}
              >
                Kembali ke KETIK
              </Button>
            </div>
          ) : (
            <div
              key="telaah-loading"
              role="status"
              className="mx-auto max-w-6xl px-6 py-10 text-label text-muted-foreground"
            >
              Memuat sesi latihan…
            </div>
          ))}
      </AnimatePresence>

      {assignmentDialog === "participants" && (
        <SimulationAssignmentDialog
          key={`peserta-${userId}`}
          module="ketik"
          scenarios={settings.scenarios}
          copiedSettings={describeKetikTraining(settings)}
          onAssign={(participantIds, scenarioIds) =>
            simulationAssignmentsApi.assignKetik({
              participantIds,
              scenarioIds,
            })
          }
          onClose={() => setAssignmentDialog("closed")}
          extraAction={{
            label: "Ke akun user",
            onClick: () => setAssignmentDialog("accounts"),
          }}
        />
      )}
      {assignmentDialog === "accounts" && (
        <KetikAssignmentDialog
          key={userId}
          onClose={() => setAssignmentDialog("closed")}
        />
      )}
      <SettingsModal
        isOpen={isSettingsOpen && settingsState === "ready"}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onSave={handleSaveSettings}
        canManageTemplates={canManageTemplates}
        onSaveTemplates={handleSaveTemplates}
      />
      {showSubjectPicker && (
        <SimulationSubjectPicker
          accountKey={accountKey}
          canPickParticipant={canPickParticipant}
          module="ketik"
          onConfirm={(selection) => void startSimulation(selection)}
          onCancel={() => transitionSession({ type: "cancel-pick" })}
        />
      )}
    </div>
  );
}
