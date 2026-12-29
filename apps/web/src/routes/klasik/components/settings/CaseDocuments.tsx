import type { ChangeEvent } from "react";
import { FileText, ImageIcon } from "lucide-react";
import {
  klasikDocumentSlots,
  type KlasikDebtorType,
  type KlasikDocuments,
  type KlasikDocumentSlot,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import { Button, buttonVariants } from "@/components/ui/button";

const IMAGE_TYPES = "image/jpeg,image/png,image/webp";

/** Unggahan per slot; slot yang kosong memakai ilustrasi buatan aplikasi. */
export function CaseDocuments({
  type,
  documents,
  urls,
  busySlot,
  disabled,
  error,
  onPick,
  onRemove,
}: {
  type: KlasikDebtorType;
  documents: KlasikDocuments;
  /** Tautan sementara per berkas. */
  urls: Readonly<Record<string, string>>;
  busySlot: string | null;
  disabled: boolean;
  error: { slot: string; message: string } | null;
  onPick: (slot: KlasikDocumentSlot, file: File) => void;
  onRemove: (slot: KlasikDocumentSlot) => void;
}) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {klasikDocumentSlots(type).map(([slot, { label, pdf }]) => {
        const path = documents[slot];
        const url = path ? urls[path] : undefined;
        const isPdf = path?.endsWith(".pdf");
        const status = path
          ? url
            ? isPdf
              ? "PDF diunggah"
              : "Foto diunggah"
            : "Berkas hilang, unggah ulang"
          : "Memakai ilustrasi";
        const pick = (event: ChangeEvent<HTMLInputElement>) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) onPick(slot, file);
        };
        return (
          <li key={slot} className="flex flex-wrap items-center gap-3 p-3">
            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border bg-muted/40 text-fg2">
              {url && !isPdf ? (
                <img src={url} alt="" className="size-full object-cover" />
              ) : isPdf ? (
                <FileText aria-hidden="true" className="size-5" />
              ) : (
                <ImageIcon aria-hidden="true" className="size-5" />
              )}
            </span>
            <span className="flex min-w-[9rem] flex-1 flex-col">
              <span className="text-label font-semibold">{label}</span>
              <span role="status" className="text-caption text-fg2">
                {busySlot === slot ? "Mengunggah…" : status}
              </span>
              {error?.slot === slot && (
                <span
                  role="alert"
                  className="text-caption text-destructive-text"
                >
                  {error.message}
                </span>
              )}
            </span>
            <span className="flex gap-1 max-sm:w-full max-sm:justify-end">
              {path && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={disabled}
                  onClick={() => onRemove(slot)}
                  aria-label={`Hapus berkas ${label}`}
                  className="min-h-[44px]"
                >
                  Hapus
                </Button>
              )}
              <label
                className={cn(
                  buttonVariants({ variant: "outline" }),
                  "relative min-h-[44px] cursor-pointer has-disabled:cursor-not-allowed has-disabled:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring",
                )}
              >
                {path ? "Ganti" : "Unggah"}
                <input
                  type="file"
                  accept={pdf ? `${IMAGE_TYPES},application/pdf` : IMAGE_TYPES}
                  aria-label={`${path ? "Ganti" : "Unggah"} ${label}`}
                  disabled={disabled}
                  onChange={pick}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
              </label>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
