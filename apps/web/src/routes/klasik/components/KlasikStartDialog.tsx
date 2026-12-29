import { useAuthStore } from "../../../store/authStore";
import { can, normalizeRole } from "@trainers/types";
import { SimulationSubjectPicker } from "../../../components/simulation/SimulationSubjectPicker";

const MODES = [
  {
    id: "verification",
    label: "Verifikasi data",
    detail: "Periksa permohonan iDeb, lalu setujui atau tolak.",
    available: true,
  },
  {
    id: "walk-in",
    label: "Walk-in",
    detail: "Layani pemohon tatap muka. Belum tersedia.",
    available: false,
  },
] as const;

export function KlasikStartDialog({
  onStart,
  onCancel,
}: {
  onStart: (participantName: string | null) => void;
  onCancel: () => void;
}) {
  const accountKey = useAuthStore((s) => s.session?.user?.id ?? null);
  const role = normalizeRole(useAuthStore((s) => s.profile?.role));
  return (
    <SimulationSubjectPicker
      accountKey={accountKey}
      canPickParticipant={can(role, "simulation.subject.select")}
      module="klasik"
      title="Mulai simulasi"
      description="Pilih peserta dan jenis latihan."
      onConfirm={(_selection, participantName) => onStart(participantName)}
      onCancel={onCancel}
    >
      <div
        role="radiogroup"
        aria-label="Jenis latihan"
        className="flex flex-col gap-2"
      >
        <p aria-hidden="true" className="text-label font-medium">
          Jenis latihan
        </p>
        {MODES.map((mode) => (
          <label
            key={mode.id}
            className="flex items-start gap-2 rounded-md border border-border p-3"
          >
            {/* Baru satu jenis yang tersedia, jadi pilihannya tetap. */}
            <input
              type="radio"
              name="klasik-mode"
              checked={mode.available}
              disabled={!mode.available}
              readOnly
            />
            <span>
              <span className="block text-label font-medium">{mode.label}</span>
              <span className="block text-caption text-fg2">{mode.detail}</span>
            </span>
          </label>
        ))}
      </div>
    </SimulationSubjectPicker>
  );
}
