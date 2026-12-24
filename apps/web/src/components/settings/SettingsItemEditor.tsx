import { useState, type ReactNode } from "react";
import { ChevronLeft, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";

/** Judul editor; dipakai dialog Pengaturan sebagai `aria-labelledby`. */
export const SETTINGS_EDITOR_TITLE_ID = "settings-editor-title";

interface SettingsItemEditorProps {
  id: string;
  /** Kata benda huruf kecil: "skenario", "karakter", atau "template". */
  noun: string;
  /** Bila judul butuh kata yang lebih lengkap, misalnya "template standar". */
  titleNoun?: string;
  isNew: boolean;
  isDirty: boolean;
  isSaving: boolean;
  saveDisabled?: boolean;
  onSave: () => void;
  /** Hapus langsung ke server; true bila berhasil. */
  onDelete: () => Promise<boolean>;
  deleteDescription?: string;
  /** Bila diisi, tombol hapus mati dan alasan ini tampil di editor. */
  deleteBlockedReason?: string;
  onClose: () => void;
  /** Tempat konfirmasi dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  children: ReactNode;
}

const capitalize = (text: string) => text[0].toUpperCase() + text.slice(1);

/**
 * Editor satu item Pengaturan (skenario, karakter, template): kepala, isi yang
 * bisa digulir, kaki, serta konfirmasi buang perubahan dan hapus.
 */
export function SettingsItemEditor({
  id,
  noun,
  titleNoun = noun,
  isNew,
  isDirty,
  isSaving,
  saveDisabled,
  onSave,
  onDelete,
  deleteDescription,
  deleteBlockedReason,
  onClose,
  container,
  children,
}: SettingsItemEditorProps) {
  const [pendingConfirm, setPendingConfirm] = useState<
    "discard" | "delete" | null
  >(null);
  const blockedReasonId = `${id}-delete-blocked`;

  const requestClose = () => {
    if (isDirty) setPendingConfirm("discard");
    else onClose();
  };

  const confirmPending = async () => {
    const shouldClose = pendingConfirm === "discard" || (await onDelete());
    setPendingConfirm(null);
    if (shouldClose) onClose();
  };

  return (
    <>
      <div
        id={id}
        onKeyDown={(event) => {
          // Daftar dropdown dirender di luar editor, tetapi event React-nya
          // tetap naik ke sini. Esc di daftar itu hanya menutup daftarnya.
          if (
            event.key !== "Escape" ||
            !event.currentTarget.contains(event.target as Node)
          )
            return;
          event.preventDefault();
          event.stopPropagation();
          if (!isSaving) requestClose();
        }}
        className="flex min-h-0 flex-1 flex-col bg-card"
      >
        <header className="flex shrink-0 flex-col items-start gap-1 border-b border-border px-5 py-3 sm:px-6">
          <Button
            type="button"
            variant="ghost"
            onClick={requestClose}
            disabled={isSaving}
            className="-ml-2.5 min-h-[44px] gap-1.5 px-2.5 text-caption text-fg2"
          >
            <ChevronLeft data-icon="inline-start" />
            {`Semua ${noun}`}
          </Button>
          <h2
            id={SETTINGS_EDITOR_TITLE_ID}
            className="font-display text-xl font-bold tracking-tight text-foreground"
          >
            {isNew ? `${capitalize(titleNoun)} baru` : `Ubah ${titleNoun}`}
          </h2>
        </header>

        <div
          inert={isSaving}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-6"
        >
          {children}
          {!isNew && deleteBlockedReason && (
            <p id={blockedReasonId} className="mt-6 text-caption text-fg2">
              {deleteBlockedReason}
            </p>
          )}
        </div>

        <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
          <span>
            {!isNew && (
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPendingConfirm("delete")}
                disabled={isSaving || Boolean(deleteBlockedReason)}
                aria-describedby={
                  deleteBlockedReason ? blockedReasonId : undefined
                }
                className="-ml-2.5 min-h-[44px] px-2.5 text-foreground max-sm:min-w-[44px]"
              >
                <Trash2
                  data-icon="inline-start"
                  className="text-destructive-text"
                />
                {/* Di HP hanya ikon supaya tombol bawah tetap satu baris. */}
                <span className="max-sm:sr-only">{`Hapus ${noun}`}</span>
              </Button>
            )}
          </span>
          <span className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={requestClose}
              disabled={isSaving}
              className="min-h-[44px]"
            >
              Batal
            </Button>
            <Button
              type="button"
              onClick={onSave}
              disabled={saveDisabled || isSaving}
              className="min-h-[44px] px-4"
            >
              {isSaving ? "Menyimpan…" : `Simpan ${noun}`}
            </Button>
          </span>
        </footer>
      </div>
      <ConfirmDialog
        open={pendingConfirm !== null}
        container={container}
        {...(pendingConfirm === "discard"
          ? {
              title: `Buang perubahan ${noun}?`,
              description: "Perubahan yang belum disimpan akan hilang.",
              cancelLabel: "Lanjut mengubah",
              confirmLabel: "Buang perubahan",
            }
          : {
              title: `Hapus ${noun} ini?`,
              description:
                deleteDescription ??
                `${capitalize(noun)} langsung dihapus dan tidak bisa dikembalikan.`,
              confirmLabel: `Hapus ${noun}`,
            })}
        busy={isSaving}
        onConfirm={() => void confirmPending()}
        onCancel={() => setPendingConfirm(null)}
      />
    </>
  );
}
