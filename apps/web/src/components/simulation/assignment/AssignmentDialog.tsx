import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { SimulationAssignmentSummary } from "@trainers/types";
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

/** What can be assigned: a scenario, or a KLASIK case package. */
export interface AssignmentOption {
  id: string;
  title: string;
  detail: string;
  /** Listed, but cannot be picked. */
  disabled?: boolean;
}
export interface AssignmentData {
  assignments: SimulationAssignmentSummary[];
  options: AssignmentOption[];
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

/** Pick participants, then what they get. Used by every Penugasan by name. */
export function AssignmentDialog({
  title,
  description,
  optionsTitle,
  optionsLabel,
  optionsNote,
  removeNote,
  single = false,
  load,
  onAssign,
  onRemove,
  onClose,
  extraAction,
}: {
  title: string;
  description: string;
  optionsTitle: string;
  optionsLabel: string;
  optionsNote: string;
  removeNote: string;
  /** Exactly one option per participant. */
  single?: boolean;
  /** Current assignments and the options; read again after every save. */
  load: () => Promise<AssignmentData>;
  onAssign: (participantIds: string[], optionIds: string[]) => Promise<void>;
  onRemove: (participantIds: string[]) => Promise<void>;
  onClose: () => void;
  /** Extra footer action owned by the module. */
  extraAction?: { label: string; onClick: () => void };
}) {
  const [state, dispatch] = useReducer(
    assignmentDialogReducer<AssignmentData>,
    { status: "loading" },
  );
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
    Promise.all([simulationAssignmentsApi.participants(), load()])
      .then(([participants, assignments]) => {
        if (!cancelled) dispatch({ type: "loaded", participants, assignments });
      })
      .catch(() => {
        if (!cancelled) dispatch({ type: "load-failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [loading, load]);

  const assignmentOf = useCallback(
    (participantId: string) =>
      loaded?.assignments.assignments.find(
        (row) => row.participantId === participantId,
      ),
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
      const available = new Set(
        loaded?.assignments.options
          .filter((option) => !option.disabled)
          .map((option) => option.id),
      );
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
      const assignments = await load();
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
      title={title}
      description={description}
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
          <AssignmentStep id="assignment-options" title={optionsTitle}>
            {loaded.assignments.options.length > 0 ? (
              <ul aria-label={optionsLabel} className={checklistClass}>
                {loaded.assignments.options.map((option) => (
                  <ChecklistRow
                    key={option.id}
                    title={option.title}
                    detail={option.detail}
                    radioGroup={single ? "assignment-option" : undefined}
                    checked={chosen.has(option.id)}
                    disabled={saving || option.disabled}
                    onToggle={() => {
                      setChosen(
                        single
                          ? new Set([option.id])
                          : toggled(chosen, option.id),
                      );
                      dispatch({ type: "choose" });
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p role="status" className="text-label text-fg2">
                Belum ada pilihan. Buat dulu di Pengaturan.
              </p>
            )}
            <p className="text-caption leading-5 text-fg2">{optionsNote}</p>
          </AssignmentStep>
        </>
      )}
      <ConfirmDialog
        open={confirmingRemove}
        container={container}
        title={`Lepas penugasan ${assignedCount} peserta?`}
        description={removeNote}
        confirmLabel="Lepas penugasan"
        confirmVariant="default"
        onConfirm={() => {
          setConfirmingRemove(false);
          void run(() => onRemove(participantIds), "Penugasan dilepas.");
        }}
        onCancel={() => setConfirmingRemove(false)}
      />
    </AssignmentDialogFrame>
  );
}
