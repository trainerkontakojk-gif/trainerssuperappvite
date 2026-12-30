import { useEffect, useReducer, useState } from "react";
import { useAuthStore } from "../../../store/authStore";
import { can, normalizeRole, type KlasikPackageOption } from "@trainers/types";
import { SimulationSubjectPicker } from "../../../components/simulation/SimulationSubjectPicker";
import { Button } from "../../../components/ui/button";
import { apiErrorMessage } from "../../../lib/api";
import { klasikApi } from "../../../lib/klasik";

const MODES = [
  {
    id: "alur",
    label: "Walk-in lalu verifikasi",
    detail:
      "Layani konsumen dan input datanya, lalu verifikasi permohonan itu.",
  },
  {
    id: "verification",
    label: "Verifikasi saja",
    detail: "Periksa permohonan dari paket kasus, lalu setujui atau tolak.",
  },
  {
    id: "walk-in",
    label: "Walk-in saja",
    detail: "Input data konsumen sampai nomor pendaftaran keluar.",
  },
] as const;

export type KlasikStartMode = (typeof MODES)[number]["id"];

/** The package is not a choice here: the first one with active cases is used. */
type PackageState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; option: KlasikPackageOption | null };
type PackageEvent =
  | { type: "retry" }
  | { type: "loaded"; options: KlasikPackageOption[] }
  | { type: "failed"; message: string };

function packageReducer(_: PackageState, event: PackageEvent): PackageState {
  switch (event.type) {
    case "retry":
      return { status: "loading" };
    case "loaded":
      return {
        status: "ready",
        option: event.options.find(({ caseCount }) => caseCount > 0) ?? null,
      };
    case "failed":
      return { status: "failed", message: event.message };
  }
}

function PackageNote({
  state,
  onRetry,
}: {
  state: PackageState;
  onRetry: () => void;
}) {
  switch (state.status) {
    case "loading":
      return (
        <p role="status" className="text-label text-fg2">
          Memuat kasus…
        </p>
      );
    case "failed":
      return (
        <div role="alert" className="flex items-center gap-3 text-label">
          <p className="flex-1">{state.message}</p>
          <Button
            type="button"
            variant="outline"
            onClick={onRetry}
            className="min-h-[44px]"
          >
            Coba lagi
          </Button>
        </div>
      );
    case "ready":
      return (
        <p className="text-label text-fg2">
          {state.option
            ? `Kasus dari trainer: ${state.option.title}, ${state.option.caseCount} kasus.`
            : "Belum ada paket dengan kasus aktif. Buat dulu di Pengaturan."}
        </p>
      );
  }
}

export function KlasikStartDialog({
  onStart,
  onCancel,
}: {
  onStart: (
    participantName: string | null,
    packageId: string,
    mode: KlasikStartMode,
  ) => void;
  onCancel: () => void;
}) {
  const accountKey = useAuthStore((s) => s.session?.user?.id ?? null);
  const role = normalizeRole(useAuthStore((s) => s.profile?.role));
  const [mode, setMode] = useState<KlasikStartMode>("alur");
  const [pack, dispatch] = useReducer(packageReducer, {
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    klasikApi.packages().then(
      (options) => current && dispatch({ type: "loaded", options }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "failed",
          message: apiErrorMessage(error, "Kasus belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  const packageId = pack.status === "ready" ? (pack.option?.id ?? "") : "";

  return (
    <SimulationSubjectPicker
      accountKey={accountKey}
      canPickParticipant={can(role, "simulation.subject.select")}
      module="klasik"
      title="Mulai simulasi"
      description="Pilih peserta dan jenis latihan."
      confirmDisabled={mode === "verification" && !packageId}
      onConfirm={(_selection, participantName) =>
        onStart(participantName, packageId, mode)
      }
      onCancel={onCancel}
    >
      <div
        role="radiogroup"
        aria-label="Jenis latihan"
        className="mb-4 flex flex-col gap-2"
      >
        <p aria-hidden="true" className="text-label font-medium">
          Jenis latihan
        </p>
        {MODES.map((item) => (
          <label
            key={item.id}
            className="flex cursor-pointer items-start gap-2 rounded-md border border-border p-3"
          >
            <input
              type="radio"
              name="klasik-mode"
              checked={mode === item.id}
              onChange={() => setMode(item.id)}
            />
            <span>
              <span className="block text-label font-medium">{item.label}</span>
              <span className="block text-caption text-fg2">{item.detail}</span>
            </span>
          </label>
        ))}
      </div>
      {mode === "verification" && (
        <PackageNote
          state={pack}
          onRetry={() => {
            dispatch({ type: "retry" });
            setAttempt((count) => count + 1);
          }}
        />
      )}
    </SimulationSubjectPicker>
  );
}
