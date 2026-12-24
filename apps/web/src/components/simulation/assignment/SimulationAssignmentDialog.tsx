import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  PRACTICE_MODULE_LABELS,
  type AssignableModule,
  type SimulationAssignmentSummary,
} from "@trainers/types";
import { ApiError } from "@/lib/api";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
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
  const canRemove = participantIds.some(assignmentOf);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-busy={loading || saving}
        className="flex h-[min(44rem,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-5xl"
      >
        <header className="flex shrink-0 flex-col gap-0.5 border-b border-border bg-card px-5 py-4 sm:px-6">
          <DialogTitle className="text-h3 tracking-tight">
            Penugasan {PRACTICE_MODULE_LABELS[module]}
          </DialogTitle>
          <DialogDescription className="text-caption text-fg2">
            Skenario melekat ke peserta resmi dan terpakai otomatis di perangkat
            mana pun.
          </DialogDescription>
        </header>

        {loaded ? (
          <div className="grid min-h-0 flex-1 content-start overflow-y-auto md:content-stretch md:grid-cols-2 md:overflow-hidden">
            <section
              aria-labelledby="assignment-people"
              className="flex flex-col md:min-h-0 gap-3 px-5 py-5 max-md:border-b sm:px-6 md:overflow-y-auto md:border-r md:border-border"
            >
              <h3
                id="assignment-people"
                className="text-label font-semibold text-foreground"
              >
                1. Pilih peserta
              </h3>
              <ParticipantChecklist
                id="assignment"
                participants={loaded.participants}
                selected={people}
                onToggle={togglePerson}
                statusOf={(id) => describeAssignment(assignmentOf(id))}
                disabled={saving}
                container={container}
              />
            </section>
            <section
              aria-labelledby="assignment-scenarios"
              className="flex flex-col md:min-h-0 gap-3 px-5 py-5 sm:px-6 md:overflow-y-auto"
            >
              <h3
                id="assignment-scenarios"
                className="text-label font-semibold text-foreground"
              >
                2. Pilih skenario
              </h3>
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
            </section>
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-label text-fg2">
            {loading ? (
              <p role="status">Memuat peserta dan penugasan…</p>
            ) : (
              <div role="alert" className="flex flex-col items-center gap-3">
                <p>Penugasan belum bisa dimuat.</p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={() => dispatch({ type: "reload" })}
                >
                  Coba lagi
                </Button>
              </div>
            )}
          </div>
        )}

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-card px-5 py-3 sm:px-6">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            disabled={saving || !canRemove}
            onClick={() =>
              void run(
                () => simulationAssignmentsApi.remove(module, participantIds),
                "Penugasan dilepas.",
              )
            }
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
          <p
            role={loaded?.notice?.tone === "error" ? "alert" : "status"}
            className="min-w-0 flex-1 text-right text-caption text-fg2 empty:hidden max-md:order-first max-md:basis-full max-md:text-left"
          >
            {loaded?.notice?.text}
          </p>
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
        </footer>
        <div ref={setContainer} className="contents" />
      </DialogContent>
    </Dialog>
  );
}
