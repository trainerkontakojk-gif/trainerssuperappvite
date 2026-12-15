import { Eye } from "lucide-react";

/** Penanda layar Telaah hanya-baca (Riwayat Admin & Trainer). */
export function ReadOnlyBadge() {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-caption font-medium text-fg2">
      <Eye aria-hidden="true" className="size-3.5" />
      Hanya baca
    </span>
  );
}
