import type { ReactNode } from "react";
import { ChevronLeft, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Judul editor; dipakai dialog Pengaturan sebagai `aria-labelledby`. */
export const SETTINGS_EDITOR_TITLE_ID = "settings-editor-title";

interface SettingsEditorShellProps {
  id: string;
  title: string;
  backLabel: string;
  saveLabel: string;
  saveDisabled?: boolean;
  isSaving: boolean;
  onSave: () => void;
  onCancel: () => void;
  /** Kosong untuk data baru: belum ada yang bisa dihapus. */
  deletion?: { label: string; onDelete: () => void };
  children: ReactNode;
}

/** Kepala, isi yang bisa digulir, dan kaki untuk editor skenario dan karakter. */
export function SettingsEditorShell({
  id,
  title,
  backLabel,
  saveLabel,
  saveDisabled,
  isSaving,
  onSave,
  onCancel,
  deletion,
  children,
}: SettingsEditorShellProps) {
  return (
    <div
      id={id}
      onKeyDown={(event) => {
        // Daftar dropdown dirender di luar editor, tetapi event React-nya tetap
        // naik ke sini. Esc di daftar itu hanya menutup daftarnya.
        if (
          event.key !== "Escape" ||
          !event.currentTarget.contains(event.target as Node)
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        if (!isSaving) onCancel();
      }}
      className="flex min-h-0 flex-1 flex-col bg-card"
    >
      <header className="flex shrink-0 flex-col items-start gap-1 border-b border-border px-5 py-3 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          onClick={onCancel}
          disabled={isSaving}
          className="-ml-2.5 min-h-[44px] gap-1.5 px-2.5 text-caption text-fg2"
        >
          <ChevronLeft data-icon="inline-start" />
          {backLabel}
        </Button>
        <h2
          id={SETTINGS_EDITOR_TITLE_ID}
          className="font-display text-xl font-bold tracking-tight text-foreground"
        >
          {title}
        </h2>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-6">
        {children}
      </div>

      <footer className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
        <span>
          {deletion && (
            <Button
              type="button"
              variant="ghost"
              onClick={deletion.onDelete}
              disabled={isSaving}
              className="-ml-2.5 min-h-[44px] px-2.5 text-foreground max-sm:min-w-[44px]"
            >
              <Trash2
                data-icon="inline-start"
                className="text-destructive-text"
              />
              {/* Di HP hanya ikon supaya tombol bawah tetap satu baris. */}
              <span className="max-sm:sr-only">{deletion.label}</span>
            </Button>
          )}
        </span>
        <span className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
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
            {isSaving ? "Menyimpan…" : saveLabel}
          </Button>
        </span>
      </footer>
    </div>
  );
}
