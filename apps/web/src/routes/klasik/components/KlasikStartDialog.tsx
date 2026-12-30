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

/** The package is not a choice here: the server knows who gets which. */
type PackageState = { participantId: string | null } & (
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; option: KlasikPackageOption | null }
);
type PackageEvent = { participantId: string | null } & (
  | { type: "load" }
  | { type: "loaded"; option: KlasikPackageOption | null }
  | { type: "failed"; message: string }
);

function packageReducer(
  _: PackageState,
  { participantId, ...event }: PackageEvent,
): PackageState {
  switch (event.type) {
    case "load":
      return { participantId, status: "loading" };
    case "loaded":
      return { participantId, status: "ready", option: event.option };
    case "failed":
      return { participantId, status: "failed", message: event.message };
  }
}

function participantNote(state: PackageState) {
  switch (state.status) {
    case "loading":
      return {
        title: "Memeriksa penugasan…",
        detail: "Sebentar, paket peserta sedang dicek.",
      };
    case "failed":
      return {
        title: "Penugasan belum bisa diperiksa",
        detail: "Walk-in tetap bisa dimulai.",
      };
    case "ready":
      if (!state.option)
        return {
          title: "Belum ada paket untuk peserta ini",
          detail:
            "Verifikasi saja menunggu penugasan. Pilihan lain tetap bisa.",
        };
      return state.option.caseCount
        ? {
            title: "Paket sudah disiapkan trainer",
            detail: "Terpakai di Verifikasi. Semua jenis latihan bisa dipilih.",
          }
        : {
            title: "Paket peserta ini belum punya kasus aktif",
            detail: "Trainer perlu mengaktifkan kasusnya di Pengaturan.",
          };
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
      // The note under the participant says it, without naming the package.
      if (state.participantId) return null;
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
  const [participantId, setParticipantId] = useState<string | null>(null);
  const [latest, dispatch] = useReducer(packageReducer, {
    participantId: null,
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    dispatch({ type: "load", participantId });
    klasikApi.practicePackage(participantId).then(
      (option) =>
        current && dispatch({ type: "loaded", participantId, option }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "failed",
          participantId,
          message: apiErrorMessage(error, "Kasus belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [participantId, attempt]);
  // An answer about someone else never counts for the picked participant.
  const pack: PackageState =
    latest.participantId === participantId
      ? latest
      : { participantId, status: "loading" };
  const packageId =
    pack.status === "ready" && pack.option?.caseCount ? pack.option.id : "";

  return (
    <SimulationSubjectPicker
      accountKey={accountKey}
      canPickParticipant={can(role, "simulation.subject.select")}
      module={null}
      participantNote={participantNote(pack)}
      onParticipantChange={setParticipantId}
      title="Mulai simulasi"
      description="Pilih peserta dan jenis latihan."
      confirmDisabled={
        (mode === "verification" && !packageId) ||
        (mode === "alur" && pack.status === "loading")
      }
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
          onRetry={() => setAttempt((count) => count + 1)}
        />
      )}
    </SimulationSubjectPicker>
  );
}
