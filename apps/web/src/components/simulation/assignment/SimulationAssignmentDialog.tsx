import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  PRACTICE_MODULE_LABELS,
  type AssignableModule,
  type SimulationAssignmentSummary,
} from "@trainers/types";
import { ApiError } from "@/lib/api";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  AssignmentDialogFrame,
  AssignmentNotice,
  AssignmentStep,
} from "./AssignmentDialogFrame";
import { assignmentDialogReducer } from "./assignmentDialogLifecycle";
import {
  ChecklistRow,
  checklistClass,
  ParticipantChecklist,
} from "./ParticipantChecklist";

interface SimulationAssignmentDialogProps {
  module: AssignableModule;
  /** The trainer's own scenarios, active or not. */
  scenarios: readonly { id: string; title: string; category?: string }[];
  /** What is copied besides the scenarios, e.g. "Acak, 15 menit, Gemini". */
  copiedSettings: string;
  onAssign: (participantIds: string[], scenarioIds: string[]) => Promise<void>;
  onClose: () => void;
  /** Extra footer action owned by the module. */
  extraAction?: { label: string; onClick: () => void };
}

function toggled(current: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(current);
  if (!next.delete(id)) next.add(id);
  return next;
}

function describeAssignment(assignment?: SimulationAssignmentSummary): string {
  const [first, ...rest] = assignment?.scenarios ?? [];
  if (!first) return "Belum ada";
  return rest.length ? `${first.title} +${rest.length}` : first.title;
}

/** Attach scenarios to official participants (KETIK and Telefun). */
export function SimulationAssignmentDialog({
  module,
  scenarios,
  copiedSettings,
  onAssign,
  onClose,
  extraAction,
}: SimulationAssignmentDialogProps) {
  const [state, dispatch] = useReducer(assignmentDialogReducer, {
    status: "loading",
  });
  const [people, setPeople] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const mounted = useRef(true);
  const loading = state.status === "loading";
  const saving = state.status === "saving";
  const loaded =
    state.status === "ready" || state.status === "saving" ? state : null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    Promise.all([
      simulationAssignmentsApi.participants(),
      simulationAssignmentsApi.list(module),
    ])
      .then(([participants, assignments]) => {
        if (!cancelled) dispatch({ type: "loaded", participants, assignments });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "load-failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [loading, module]);

  const assignmentOf = useCallback(
    (participantId: string) =>
      loaded?.assignments.find((row) => row.participantId === participantId),
    [loaded],
  );

  const togglePerson = (id: string) => {
    const next = toggled(people, id);
    setPeople(next);
    dispatch({ type: "choose" });
    // One participant selected: start from what they already have.
    const [only] = next;
    const current = next.size === 1 && only ? assignmentOf(only) : undefined;
    if (current) {
      const available = new Set(scenarios.map((scenario) => scenario.id));
      setChosen(
        new Set(
          current.scenarios
            .map((scenario) => scenario.id)
            .filter((scenarioId) => available.has(scenarioId)),
        ),
      );
    }
  };

  const run = async (action: () => Promise<void>, text: string) => {
    if (state.status !== "ready") return;
    dispatch({ type: "save" });
    try {
      await action();
      const assignments = await simulationAssignmentsApi.list(module);
      if (mounted.current) dispatch({ type: "saved", text, assignments });
    } catch (error) {
      if (mounted.current)
        dispatch({
          type: "save-failed",
          text:
            error instanceof ApiError
              ? error.message
              : "Penugasan belum tersimpan. Coba lagi.",
        });
    }
  };

  const participantIds = [...people];
  const assignedCount = participantIds.filter(assignmentOf).length;

  return (
    <AssignmentDialogFrame
      title={`Penugasan ${PRACTICE_MODULE_LABELS[module]}`}
      description="Skenario melekat ke peserta resmi dan terpakai otomatis di perangkat mana pun."
      status={state.status}
      onReload={() => dispatch({ type: "reload" })}
      onClose={onClose}
      containerRef={setContainer}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            disabled={saving || !assignedCount}
            onClick={() => setConfirmingRemove(true)}
          >
            Lepas penugasan
          </Button>
          {extraAction && (
            <Button
              type="button"
              variant="ghost"
              className="min-h-[44px]"
              disabled={saving}
              onClick={extraAction.onClick}
            >
              {extraAction.label}
            </Button>
          )}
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
              disabled={
                state.status !== "ready" || !people.size || !chosen.size
              }
              onClick={() =>
                void run(
                  () => onAssign(participantIds, [...chosen]),
                  "Penugasan tersimpan.",
                )
              }
            >
              {saving
                ? "Menyimpan…"
                : people.size
                  ? `Tugaskan ke ${people.size} peserta`
                  : "Tugaskan"}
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
              onToggle={togglePerson}
              statusOf={(id) => describeAssignment(assignmentOf(id))}
              disabled={saving}
              container={container}
            />
          </AssignmentStep>
          <AssignmentStep id="assignment-scenarios" title="2. Pilih skenario">
            <ul aria-label="Skenario" className={checklistClass}>
              {scenarios.map((scenario) => (
                <ChecklistRow
                  key={scenario.id}
                  title={scenario.title}
                  detail={scenario.category || "Tanpa kategori"}
                  checked={chosen.has(scenario.id)}
                  disabled={saving}
                  onToggle={() => {
                    setChosen(toggled(chosen, scenario.id));
                    dispatch({ type: "choose" });
                  }}
                />
              ))}
            </ul>
            <p className="text-caption leading-5 text-fg2">
              Kalau lebih dari satu, sistem memilih acak tiap sesi. Karakter
              konsumen, durasi, dan model mengikuti Pengaturan Anda saat
              menugaskan: {copiedSettings}.
            </p>
          </AssignmentStep>
        </>
      )}
      <ConfirmDialog
        open={confirmingRemove}
        container={container}
        title={`Lepas penugasan ${assignedCount} peserta?`}
        description="Skenario yang ditugaskan tidak lagi terpakai otomatis. Untuk mengembalikannya, tugaskan lagi."
        confirmLabel="Lepas penugasan"
        confirmVariant="default"
        onConfirm={() => {
          setConfirmingRemove(false);
          void run(
            () => simulationAssignmentsApi.remove(module, participantIds),
            "Penugasan dilepas.",
          );
        }}
        onCancel={() => setConfirmingRemove(false)}
      />
    </AssignmentDialogFrame>
  );
}
