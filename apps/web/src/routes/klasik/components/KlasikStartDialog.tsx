import { useEffect, useReducer, useState } from "react";
import { useAuthStore } from "../../../store/authStore";
import { can, normalizeRole, type KlasikPackageOption } from "@trainers/types";
import { SimulationSubjectPicker } from "../../../components/simulation/SimulationSubjectPicker";
import { Button } from "../../../components/ui/button";
import { apiErrorMessage } from "../../../lib/api";
import { klasikApi } from "../../../lib/klasik";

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
    detail: "Simulasi pengisian formulir pendaftaran walk-in iDebKu.",
    available: true,
  },
] as const;

export type KlasikStartMode = (typeof MODES)[number]["id"];

type PackagesState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; options: KlasikPackageOption[]; selectedId: string };
type PackagesEvent =
  | { type: "retry" }
  | { type: "loaded"; options: KlasikPackageOption[] }
  | { type: "failed"; message: string }
  | { type: "select"; id: string };

function packagesReducer(
  state: PackagesState,
  event: PackagesEvent,
): PackagesState {
  switch (event.type) {
    case "retry":
      return { status: "loading" };
    case "loaded":
      return {
        status: "ready",
        options: event.options,
        selectedId:
          event.options.find(({ caseCount }) => caseCount > 0)?.id ?? "",
      };
    case "failed":
      return { status: "failed", message: event.message };
    case "select":
      return state.status === "ready"
        ? { ...state, selectedId: event.id }
        : state;
  }
}

function PackageField({
  state,
  onSelect,
  onRetry,
}: {
  state: PackagesState;
  onSelect: (id: string) => void;
  onRetry: () => void;
}) {
  if (state.status === "failed")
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
  if (state.status === "ready" && !state.selectedId)
    return (
      <p className="text-label text-fg2">
        Belum ada paket dengan kasus aktif. Buat dulu di Pengaturan.
      </p>
    );
  return (
    <label className="flex flex-col gap-1.5 text-label font-medium">
      Paket kasus
      <select
        disabled={state.status === "loading"}
        value={state.status === "ready" ? state.selectedId : ""}
        onChange={(event) => onSelect(event.target.value)}
        className="min-h-[44px] w-full rounded-lg border border-border bg-background px-3 font-normal focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring any-pointer-coarse:text-[16px]"
      >
        {state.status === "loading" ? (
          <option value="">Memuat paket…</option>
        ) : (
          state.options.map(({ id, title, caseCount }) => (
            <option key={id} value={id} disabled={caseCount === 0}>
              {title} ({caseCount} kasus)
            </option>
          ))
        )}
      </select>
    </label>
  );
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
  const [mode, setMode] = useState<KlasikStartMode>("verification");
  const [packages, dispatch] = useReducer(packagesReducer, {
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
          message: apiErrorMessage(error, "Paket belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [attempt]);
  const packageId = packages.status === "ready" ? packages.selectedId : "";

  return (
    <SimulationSubjectPicker
      accountKey={accountKey}
      canPickParticipant={can(role, "simulation.subject.select")}
      module="klasik"
      title="Mulai simulasi"
      description={
        mode === "walk-in"
          ? "Pilih peserta dan jenis latihan."
          : "Pilih peserta, jenis latihan, dan paket kasusnya."
      }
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
              disabled={!item.available}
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
        <PackageField
          state={packages}
          onSelect={(id) => dispatch({ type: "select", id })}
          onRetry={() => {
            dispatch({ type: "retry" });
            setAttempt((count) => count + 1);
          }}
        />
      )}
    </SimulationSubjectPicker>
  );
}
