import { useEffect, useReducer, useRef, useState } from "react";
import { PDKT_MAX_RECIPIENTS, type PdktMailboxListItem } from "@trainers/types";
import {
  AssignmentDialogFrame,
  AssignmentNotice,
  AssignmentStep,
} from "@/components/simulation/assignment/AssignmentDialogFrame";
import { assignmentDialogReducer } from "@/components/simulation/assignment/assignmentDialogLifecycle";
import {
  ChecklistRow,
  checklistClass,
  ParticipantChecklist,
} from "@/components/simulation/assignment/ParticipantChecklist";
import { Button } from "@/components/ui/button";
import { pdktClient, unwrapResponse } from "@/lib/api";
import { practiceQuotaMessage } from "@/lib/practice-quota";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";
import type { PdktAppSettings } from "../pdktSettings";
import { createPdktEmail, savePdktEmailDraft } from "../utils/createPdktEmail";
import { extractMailboxRetryDraft } from "../utils/pdktErrors";
import { describeScenarioSource } from "./CreateEmailForm";

/** Unanswered emails per participant id. */
type OpenCounts = ReadonlyMap<string, number>;

async function loadOpenCounts(): Promise<OpenCounts> {
  const items = (await unwrapResponse(
    await pdktClient.mailbox.$get(),
  )) as PdktMailboxListItem[];
  const counts = new Map<string, number>();
  for (const item of items) {
    const id = item.simulationSubject?.participantId;
    if (item.status === "open" && id) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Create an email for official participants without opening the practice room.
 * The email itself is the assignment, so creating again adds another one.
 */
export function PdktAssignmentDialog({
  settings,
  onCreated,
  onClose,
}: {
  settings: PdktAppSettings;
  onCreated: () => void;
  onClose: () => void;
}) {
  const [state, dispatch] = useReducer(assignmentDialogReducer<OpenCounts>, {
    status: "loading",
  });
  const scenarios = settings.scenarios.filter((scenario) => scenario.isActive);
  const [people, setPeople] = useState<ReadonlySet<string>>(new Set());
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id ?? "");
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const mounted = useRef(true);
  const loading = state.status === "loading";
  const saving = state.status === "saving";
  const loaded =
    state.status === "ready" || state.status === "saving" ? state : null;
  const scenario = scenarios.find((item) => item.id === scenarioId);
  const retryToken = loaded?.notice?.retryToken;
  /** A written email waits to be saved for the chosen participant. */
  const locked = saving || Boolean(retryToken);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    Promise.all([simulationAssignmentsApi.participants(), loadOpenCounts()])
      .then(([participants, assignments]) => {
        if (!cancelled) dispatch({ type: "loaded", participants, assignments });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "load-failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [loading]);

  const describeOpen = (participantId: string) => {
    const count = loaded?.assignments.get(participantId);
    return count ? `${count} belum dibalas` : "Belum ada";
  };

  /** `action` returns the names that did not get their copy. */
  const run = async (action: () => Promise<string[]>) => {
    if (state.status !== "ready") return;
    const total = people.size;
    dispatch({ type: "save" });
    try {
      const failedNames = await action();
      onCreated();
      // The emails exist now: a failed recount must not read as a failed save,
      // or the trainer would create them twice.
      const assignments = await loadOpenCounts().catch(() => undefined);
      if (!mounted.current) return;
      setPeople(new Set());
      dispatch({
        type: "saved",
        assignments,
        tone: failedNames.length ? "error" : "info",
        text: failedNames.length
          ? `${total - failedNames.length} email dibuat. Belum berhasil untuk ${failedNames.join(", ")}.`
          : `Email dibuat untuk ${total} peserta.`,
      });
    } catch (error) {
      console.error("[PDKT] Failed to create assigned email:", error);
      const token = extractMailboxRetryDraft(error)?.token ?? retryToken;
      if (mounted.current)
        dispatch({
          type: "save-failed",
          retryToken: token,
          text: token
            ? "Email sudah dibuat, tetapi belum tersimpan. Pilih Simpan lagi."
            : (practiceQuotaMessage(error) ??
              "Email belum bisa dibuat. Coba lagi dalam beberapa saat."),
        });
    }
  };

  const submit = () => {
    if (retryToken)
      return run(async () => {
        await savePdktEmailDraft(retryToken);
        return [];
      });
    if (!scenario) return;
    return run(async () => {
      const result = await createPdktEmail(settings, scenario, [...people]);
      return result.failedNames ?? [];
    });
  };

  return (
    <AssignmentDialogFrame
      title="Penugasan PDKT"
      description="Buat email latihan untuk peserta resmi tanpa memulai simulasi."
      status={state.status}
      onReload={() => dispatch({ type: "reload" })}
      onClose={onClose}
      containerRef={setContainer}
      footer={
        <>
          <AssignmentNotice notice={loaded?.notice} />
          <div className="ml-auto flex gap-2 max-sm:w-full">
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={saving}
              onClick={onClose}
            >
              Tutup
            </Button>
            <Button
              type="button"
              className="min-h-[44px] max-sm:flex-1"
              disabled={state.status !== "ready" || !people.size || !scenario}
              onClick={() => void submit()}
            >
              {saving
                ? "Membuat email…"
                : retryToken
                  ? "Simpan lagi"
                  : people.size
                    ? `Buat untuk ${people.size} peserta`
                    : "Buat email"}
            </Button>
          </div>
        </>
      }
    >
      {loaded && (
        <>
          <AssignmentStep id="assignment-people" title="1. Pilih peserta">
            <ParticipantChecklist
              id="assignment"
              participants={loaded.participants}
              selected={people}
              onToggle={(id) => {
                const next = new Set(people);
                if (!next.delete(id)) next.add(id);
                setPeople(next);
                dispatch({ type: "choose" });
              }}
              statusOf={describeOpen}
              disabled={locked}
              limit={PDKT_MAX_RECIPIENTS}
              container={container}
            />
            {people.size >= PDKT_MAX_RECIPIENTS && (
              <p role="status" className="text-caption text-fg2">
                Paling banyak {PDKT_MAX_RECIPIENTS} peserta sekali buat.
              </p>
            )}
          </AssignmentStep>
          <AssignmentStep id="assignment-scenarios" title="2. Pilih skenario">
            {scenarios.length ? (
              <ul aria-label="Skenario" className={checklistClass}>
                {scenarios.map((item) => (
                  <ChecklistRow
                    key={item.id}
                    radioGroup="pdkt-assignment-scenario"
                    title={item.title}
                    detail={describeScenarioSource(item)}
                    checked={item.id === scenarioId}
                    disabled={locked}
                    onToggle={() => {
                      setScenarioId(item.id);
                      dispatch({ type: "choose" });
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="py-4 text-label text-fg2">
                Tidak ada skenario aktif. Aktifkan minimal satu di Pengaturan.
              </p>
            )}
            <p className="text-caption leading-5 text-fg2">
              Satu email dibuat, lalu tiap peserta mendapat salinannya. Email
              lama yang belum dibalas tetap ada. Karakter konsumen, gambar, dan
              model mengikuti Pengaturan Anda.
            </p>
          </AssignmentStep>
        </>
      )}
    </AssignmentDialogFrame>
  );
}
