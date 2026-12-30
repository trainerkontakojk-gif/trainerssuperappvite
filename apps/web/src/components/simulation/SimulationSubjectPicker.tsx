import { useEffect, useRef, useState, type ReactNode } from "react";
import { useSimulationSubject } from "./useSimulationSubject";
import type {
  AssignableModule,
  SimulationSubjectSelection,
} from "@trainers/types";
import {
  useAssignmentStatus,
  type AssignmentStatus,
} from "./useAssignmentStatus";

/** What the picked participant gets; never names the scenario. */
const PARTICIPANT_NOTES: Record<
  AssignmentStatus | "pdkt",
  { title: string; detail: string }
> = {
  loading: {
    title: "Memeriksa penugasan…",
    detail: "Sebentar, skenario peserta sedang dicek.",
  },
  assigned: {
    title: "Skenario sudah disiapkan trainer",
    detail: "Tidak perlu membuka Pengaturan. Tinggal tekan Mulai.",
  },
  none: {
    title: "Belum ada penugasan",
    detail: "Sesi ini memakai pengaturan akun di perangkat, seperti sekarang.",
  },
  error: {
    title: "Penugasan belum bisa diperiksa",
    detail: "Sesi tetap memakai penugasan peserta ini kalau ada.",
  },
  pdkt: {
    title: "Hanya email Anda yang terbuka",
    detail: "Email peserta lain terkunci.",
  },
};

export function SimulationSubjectPicker({
  accountKey,
  canPickParticipant,
  module,
  onConfirm,
  onCancel,
  title = "Mulai Simulasi",
  description = "Pilih peserta latihan. Batal tidak membuat sesi atau memicu AI.",
  confirmLabel = "Mulai",
  confirmDisabled = false,
  participantNote,
  onParticipantChange,
  children,
}: {
  accountKey: string | null;
  canPickParticipant: boolean;
  /** `null`: the module checks assignments itself and passes a note. */
  module: AssignableModule | "pdkt" | null;
  onConfirm: (
    selection: SimulationSubjectSelection,
    /** Name of the picked participant; null for "Diri sendiri". */
    participantName: string | null,
  ) => void | Promise<void>;
  onCancel: () => void;
  title?: string;
  description?: string;
  confirmLabel?: string;
  /** Syarat tambahan modul, mis. mikrofon Telefun belum siap. */
  confirmDisabled?: boolean;
  /** Menggantikan catatan bawaan di bawah nama peserta. */
  participantNote?: { title: string; detail: string };
  /** `null` untuk "Diri sendiri" atau belum ada yang dipilih. */
  onParticipantChange?: (participantId: string | null) => void;
  /** Baris tambahan di bawah pilihan peserta, mis. cek mikrofon. */
  children?: ReactNode;
}) {
  const subject = useSimulationSubject(accountKey);
  const picked = subject.mode === "participant" ? subject.selected : null;
  const assignment = useAssignmentStatus(
    module === "pdkt" ? null : module,
    picked?.id ?? null,
  );
  const note =
    participantNote ??
    PARTICIPANT_NOTES[module === "pdkt" ? module : assignment];
  const pickedId = picked?.id ?? null;
  useEffect(
    () => onParticipantChange?.(pickedId),
    [onParticipantChange, pickedId],
  );
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previouslyFocused = useRef<HTMLElement | null>(null);
  const onCancelRef = useRef(onCancel);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    previouslyFocused.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onCancelRef.current();
        return;
      }
      if (e.key === "Tab" && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button, input, [tabindex]:not([tabindex="-1"])',
          ),
        ).filter((el) => !(el as HTMLButtonElement).disabled);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
        return;
      }
      if (
        (e.key === "ArrowDown" || e.key === "ArrowUp") &&
        listRef.current?.contains(document.activeElement)
      ) {
        e.preventDefault();
        const buttons = Array.from(
          listRef.current.querySelectorAll<HTMLButtonElement>("button"),
        );
        const idx = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        const next =
          e.key === "ArrowDown"
            ? Math.min(buttons.length - 1, idx + 1)
            : Math.max(0, idx - 1);
        buttons[next]?.focus();
      }
      if (
        e.key === "Enter" &&
        document.activeElement?.getAttribute("role") === "radio"
      ) {
        (document.activeElement as HTMLElement).click();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      previouslyFocused.current?.focus?.();
    };
  }, []);

  const confirm = () => {
    if (!subject.canConfirm || confirmDisabled || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      void Promise.resolve(onConfirm(subject.selection, picked?.nama ?? null))
        .catch((error) => {
          console.error(
            "[SimulationSubjectPicker] Failed to confirm subject:",
            error,
          );
        })
        .finally(() => {
          submittingRef.current = false;
          setSubmitting(false);
        });
    } catch (error) {
      submittingRef.current = false;
      setSubmitting(false);
      throw error;
    }
  };

  return (
    <div
      className="fixed inset-0 z-[110] flex items-end justify-center bg-black/60 p-4 sm:items-center"
      role="presentation"
      onClick={() => onCancelRef.current()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sim-subject-title"
        aria-describedby="sim-subject-description"
        className="max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-lg border bg-[var(--surface)] p-5 text-[var(--fg)]"
        style={{ borderColor: "var(--border)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="sim-subject-title" className="text-body font-semibold">
          {title}
        </h2>
        <p
          id="sim-subject-description"
          className="mt-1 text-label text-[var(--fg2)]"
        >
          {description}
        </p>

        <div
          className="mt-4 space-y-2"
          role="radiogroup"
          aria-label="Target simulasi"
        >
          <label
            className="flex items-start gap-2 rounded-md border p-3"
            style={{ borderColor: "var(--border)" }}
          >
            <input
              type="radio"
              name="sim-subject"
              checked={subject.mode === "self"}
              onChange={() => subject.setMode("self")}
              data-autofocus
            />
            <span>
              <span className="block text-label font-medium">Diri sendiri</span>
              <span className="block text-caption text-[var(--fg2)]">
                Untuk diri sendiri saat menjalankan simulasi.
              </span>
            </span>
          </label>
          {canPickParticipant && (
            <label
              className="flex items-start gap-2 rounded-md border p-3"
              style={{ borderColor: "var(--border)" }}
            >
              <input
                type="radio"
                name="sim-subject"
                checked={subject.mode === "participant"}
                onChange={() => subject.setMode("participant")}
              />
              <span>
                <span className="block text-label font-medium">
                  Peserta resmi
                </span>
                <span className="block text-caption text-[var(--fg2)]">
                  Pilih dari hasil resmi. Mengetik nama saja tidak cukup.
                </span>
              </span>
            </label>
          )}
        </div>

        {subject.mode === "participant" && canPickParticipant && (
          <div className="mt-3">
            <label
              htmlFor="sim-subject-search"
              className="text-caption text-[var(--fg2)]"
            >
              Cari peserta (min. 2 huruf)
            </label>
            <input
              id="sim-subject-search"
              value={subject.search}
              onChange={(e) => subject.onSearchChange(e.target.value)}
              placeholder="Ketik nama peserta…"
              autoComplete="off"
              className="mt-1 min-h-[44px] w-full rounded-md border bg-transparent px-3 py-2 text-label any-pointer-coarse:text-[16px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fg)]"
              style={{ borderColor: "var(--border)" }}
              aria-describedby="sim-subject-hint"
            />
            <p
              id="sim-subject-hint"
              className="mt-1 text-caption text-[var(--fg2)]"
            >
              {subject.search.trim().length < 2
                ? "Ketik minimal 2 huruf untuk mencari."
                : subject.loading
                  ? "Mencari…"
                  : `${subject.options.length} hasil`}
            </p>
            <div
              ref={listRef}
              aria-live="polite"
              aria-busy={subject.loading}
              className="mt-2 max-h-48 space-y-1 overflow-auto"
            >
              {subject.error && (
                <div
                  className="rounded-md border p-2 text-label"
                  role="alert"
                  style={{ borderColor: "var(--border)" }}
                >
                  <span aria-hidden="true">⚠ </span>
                  {subject.error}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={subject.retry}
                  >
                    Coba lagi
                  </button>
                </div>
              )}
              {!subject.error &&
                subject.search.trim().length >= 2 &&
                !subject.loading &&
                subject.options.length === 0 && (
                  <p className="text-label text-[var(--fg2)]">
                    Tidak ada hasil.
                  </p>
                )}
              {subject.options.map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => subject.setSelected(o)}
                  aria-pressed={subject.selected?.id === o.id}
                  className="flex min-h-[44px] w-full items-center justify-between rounded-md border px-3 py-2 text-left text-label focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fg)]"
                  style={{
                    borderColor:
                      subject.selected?.id === o.id
                        ? "var(--fg)"
                        : "var(--border)",
                  }}
                >
                  <span>
                    <span className="block font-medium">{o.nama}</span>
                    <span className="block text-caption text-[var(--fg2)]">
                      {[o.batch_name, o.tim].filter(Boolean).join(" · ") ||
                        "Peserta resmi"}
                    </span>
                  </span>
                  {subject.selected?.id === o.id && (
                    <span aria-hidden="true">✓</span>
                  )}
                </button>
              ))}
            </div>
            {subject.selected && (
              <p className="mt-2 text-label">
                Terpilih: <strong>{subject.selected.nama}</strong>
                {[subject.selected.batch_name, subject.selected.tim].filter(
                  Boolean,
                ).length > 0
                  ? ` — ${[subject.selected.batch_name, subject.selected.tim].filter(Boolean).join(" · ")}`
                  : ""}
              </p>
            )}
            {picked && (
              <div
                role="status"
                className="mt-3 rounded-md border border-border bg-muted px-3 py-2.5"
              >
                <p className="text-label font-semibold text-foreground">
                  {note.title}
                </p>
                <p className="text-caption text-fg2">{note.detail}</p>
              </div>
            )}
          </div>
        )}

        {children && <div className="mt-4">{children}</div>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => onCancelRef.current()}
            className="min-h-[44px] rounded-md border px-4 py-2 text-label focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fg)]"
            style={{ borderColor: "var(--border)" }}
          >
            Batal
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={!subject.canConfirm || confirmDisabled || submitting}
            className="min-h-[44px] rounded-md px-4 py-2 text-label font-medium disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--fg)]"
            style={{ background: "var(--inv-bg)", color: "var(--inv-fg)" }}
          >
            {submitting ? "Memulai…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
