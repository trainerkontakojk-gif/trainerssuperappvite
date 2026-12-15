import { useEffect, useReducer } from "react";
import {
  SIDAK_SESSION_SELECTIONS,
  SIDAK_SESSION_SELECTION_LABELS,
  type SidakScoringPolicy,
  type SidakSessionSelection,
} from "@trainers/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { sidakClient, unwrapResponse } from "../../../../lib/api";
import { notify } from "../../../../lib/toast";

const policyClient = sidakClient["scoring-policy"];

const DESCRIPTIONS: Record<SidakSessionSelection, string> = {
  nilai_terburuk:
    "Semua tiket di sheet periode bisa terpilih sebagai 5 tiket terburuk, termasuk tiket bulan sebelumnya.",
  aturan_qa:
    "Tiket dengan tanggal layanan sebelum awal periode (tanggal 1, atau 16 Desember untuk periode Januari) tetap tercatat, tetapi tidak ikut dipilih sebagai 5 tiket terburuk.",
};

const UPDATED_FORMAT = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Jakarta",
});

type State =
  | { status: "loading" | "loadFailed" }
  | { status: "ready" | "saving"; policy: SidakScoringPolicy };

type Action =
  | { type: "reload" | "loadFailed" | "save" | "saveFailed" }
  | { type: "resolved"; policy: SidakScoringPolicy };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "reload":
      return { status: "loading" };
    case "loadFailed":
      return { status: "loadFailed" };
    case "resolved":
      return { status: "ready", policy: action.policy };
    case "save":
      return "policy" in state ? { ...state, status: "saving" } : state;
    case "saveFailed":
      return "policy" in state ? { ...state, status: "ready" } : state;
  }
}

/**
 * Pengaturan global cara SIDAK memilih 5 sesi terburuk per agen. Berlaku
 * untuk semua layanan dan periode, jadi tidak ikut tab layanan.
 */
export function SessionSelectionSection() {
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const { status } = state;
  const policy = "policy" in state ? state.policy : null;

  useEffect(() => {
    if (status !== "loading") return;
    let active = true;
    void policyClient
      .$get()
      .then(unwrapResponse)
      .then(
        (policy) => {
          if (active) dispatch({ type: "resolved", policy });
        },
        () => {
          if (active) dispatch({ type: "loadFailed" });
        },
      );
    return () => {
      active = false;
    };
  }, [status]);

  async function save(sessionSelection: SidakSessionSelection) {
    if (!policy || status === "saving") return;
    if (policy.sessionSelection === sessionSelection) return;
    dispatch({ type: "save" });
    try {
      const next = await unwrapResponse(
        await policyClient.$put({ json: { sessionSelection } }),
      );
      dispatch({ type: "resolved", policy: next });
      notify.success(
        `Pemilihan tiket terburuk diubah ke "${SIDAK_SESSION_SELECTION_LABELS[sessionSelection]}". Skor agen di semua periode memakai cara ini.`,
      );
    } catch (e) {
      dispatch({ type: "saveFailed" });
      notify.error(
        e instanceof Error
          ? e.message
          : "Gagal menyimpan pengaturan pemilihan tiket.",
      );
    }
  }

  return (
    <section
      aria-labelledby="sidak-session-selection-title"
      className="space-y-3 rounded-xl border border-border p-4"
    >
      <div className="space-y-1">
        <h2
          id="sidak-session-selection-title"
          className="text-body font-semibold text-foreground"
        >
          Pemilihan 5 tiket terburuk
        </h2>
        <p className="max-w-prose text-label text-muted-foreground">
          Berlaku untuk semua layanan dan periode. Skor agen dihitung dari
          rata-rata 5 tiket dengan nilai terendah.
        </p>
      </div>

      {status === "loadFailed" && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-label text-destructive-text">
            Gagal memuat pengaturan pemilihan tiket.
          </p>
          <Button
            type="button"
            variant="outline"
            className="h-[44px] px-4"
            onClick={() => dispatch({ type: "reload" })}
          >
            Coba lagi
          </Button>
        </div>
      )}

      <p
        role="status"
        className="text-label text-muted-foreground empty:hidden"
      >
        {status === "loading" && "Memuat pengaturan…"}
        {status === "saving" && "Menyimpan perubahan…"}
      </p>

      {policy && (
        <div
          role="radiogroup"
          aria-labelledby="sidak-session-selection-title"
          className="grid gap-2 md:grid-cols-2"
        >
          {SIDAK_SESSION_SELECTIONS.map((option) => {
            const checked = policy.sessionSelection === option;
            return (
              <label
                key={option}
                className={cn(
                  "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border p-3",
                  checked ? "border-primary bg-primary/5" : "border-border",
                  status === "saving" && "cursor-wait opacity-70",
                )}
              >
                <input
                  type="radio"
                  name="sidak-session-selection"
                  value={option}
                  checked={checked}
                  disabled={status === "saving"}
                  onChange={() => void save(option)}
                  className="mt-1 size-4 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0">
                  <span className="block text-label font-semibold text-foreground">
                    {SIDAK_SESSION_SELECTION_LABELS[option]}
                    {option === "nilai_terburuk" && " (bawaan)"}
                  </span>
                  <span className="block text-label text-muted-foreground">
                    {DESCRIPTIONS[option]}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      )}

      {policy?.updatedAt && (
        <p className="text-label text-muted-foreground">
          Terakhir diubah
          {policy.updatedByName ? ` oleh ${policy.updatedByName}` : ""},{" "}
          {UPDATED_FORMAT.format(new Date(policy.updatedAt))} WIB
        </p>
      )}
    </section>
  );
}
