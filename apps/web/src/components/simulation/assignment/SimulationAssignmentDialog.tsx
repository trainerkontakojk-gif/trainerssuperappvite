import { useCallback } from "react";
import { PRACTICE_MODULE_LABELS, type AssignableModule } from "@trainers/types";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";
import { AssignmentDialog } from "./AssignmentDialog";

/** Attach scenarios to official participants (KETIK and Telefun). */
export function SimulationAssignmentDialog({
  module,
  scenarios,
  copiedSettings,
  onAssign,
  onClose,
  extraAction,
}: {
  module: AssignableModule;
  /** The trainer's own scenarios, active or not. */
  scenarios: readonly { id: string; title: string; category?: string }[];
  /** What is copied besides the scenarios, e.g. "Acak, 15 menit, Gemini". */
  copiedSettings: string;
  onAssign: (participantIds: string[], scenarioIds: string[]) => Promise<void>;
  onClose: () => void;
  extraAction?: { label: string; onClick: () => void };
}) {
  const load = useCallback(
    async () => ({
      assignments: await simulationAssignmentsApi.list(module),
      options: scenarios.map(({ id, title, category }) => ({
        id,
        title,
        detail: category || "Tanpa kategori",
      })),
    }),
    [module, scenarios],
  );
  return (
    <AssignmentDialog
      title={`Penugasan ${PRACTICE_MODULE_LABELS[module]}`}
      description="Skenario melekat ke peserta resmi dan terpakai otomatis di perangkat mana pun."
      optionsTitle="2. Pilih skenario"
      optionsLabel="Skenario"
      optionsNote={`Kalau lebih dari satu, sistem memilih acak tiap sesi. Karakter konsumen, durasi, dan model mengikuti Pengaturan Anda saat menugaskan: ${copiedSettings}.`}
      removeNote="Skenario yang ditugaskan tidak lagi terpakai otomatis. Untuk mengembalikannya, tugaskan lagi."
      load={load}
      onAssign={onAssign}
      onRemove={(participantIds) =>
        simulationAssignmentsApi.remove(module, participantIds)
      }
      onClose={onClose}
      extraAction={extraAction}
    />
  );
}
