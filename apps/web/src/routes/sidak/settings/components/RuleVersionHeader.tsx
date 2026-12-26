import type { RuleVersion } from "@trainers/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  RULE_STATUS_DOT,
  RULE_STATUS_HINT,
  ruleVersionStatusLabel,
} from "../constants";
import type { RuleVersionDiff } from "../utils";

interface RuleVersionHeaderProps {
  version: RuleVersion;
  periodLabel: string;
  /** Nomor versi asal salinan draft/revisi; null bila dibuat baru. */
  sourceVersionNumber: number | null;
  /** Perbandingan draft dengan versi berlaku; null di luar draft. */
  comparison: { baseNumber: number; diff: RuleVersionDiff } | null;
  busy: boolean;
  onPublish: () => void;
  onDeleteDraft: () => void;
  onCreateRevision: () => void;
}

const actionClass = "h-[44px] px-4";

const createdFormat = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function comparisonParts(diff: RuleVersionDiff): string[] {
  const parts: string[] = [];
  if (diff.categoryWeights) {
    const { before, after } = diff.categoryWeights;
    parts.push(
      `Bobot kategori ${before.nonCritical}/${before.critical} → ${after.nonCritical}/${after.critical}`,
    );
  }
  if (diff.added.length > 0) parts.push(`${diff.added.length} ditambah`);
  if (diff.removed.length > 0) parts.push(`${diff.removed.length} dihapus`);
  if (diff.changed.length > 0) parts.push(`${diff.changed.length} diubah`);
  return parts;
}

/** Judul versi, status, periode efektif, asal salinan, ringkasan perubahan, dan aksi. */
export function RuleVersionHeader({
  version,
  periodLabel,
  sourceVersionNumber,
  comparison,
  busy,
  onPublish,
  onDeleteDraft,
  onCreateRevision,
}: RuleVersionHeaderProps) {
  const meta = [
    `Efektif mulai ${periodLabel}`,
    `dibuat ${createdFormat.format(new Date(version.created_at))}`,
    sourceVersionNumber !== null ? `disalin dari v${sourceVersionNumber}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const parts = comparison ? comparisonParts(comparison.diff) : [];

  return (
    <div className="space-y-3 border-t border-border pt-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-h2 leading-tight font-bold tracking-tight text-foreground">
            <span
              aria-hidden="true"
              className={cn(
                "mr-2 mb-0.5 inline-block size-2 rounded-full align-middle",
                RULE_STATUS_DOT[version.status],
              )}
            />
            Versi {version.version_number} · {ruleVersionStatusLabel(version.status)}
          </h2>
          <p className="max-w-prose text-body text-fg2">
            {meta}. {RULE_STATUS_HINT[version.status]}
          </p>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {version.status === "draft" && (
            <>
              <Button
                type="button"
                variant="ghost"
                className={cn(
                  actionClass,
                  "flex-1 text-destructive-text hover:bg-destructive/10 hover:text-destructive-text sm:flex-none",
                )}
                disabled={busy}
                onClick={onDeleteDraft}
              >
                Hapus draf
              </Button>
              <Button
                type="button"
                className={cn(actionClass, "flex-1 sm:flex-none")}
                disabled={busy}
                onClick={onPublish}
              >
                Terbitkan…
              </Button>
            </>
          )}
          {version.status === "published" && (
            <Button
              type="button"
              className={cn(actionClass, "flex-1 sm:flex-none")}
              disabled={busy}
              onClick={onCreateRevision}
            >
              Buat revisi
            </Button>
          )}
        </div>
      </div>
      {comparison && (
        <p className="text-label text-fg2">
          Dibanding v{comparison.baseNumber} yang berlaku:{" "}
          {parts.length > 0 ? (
            parts.map((part, index) => (
              <span key={part}>
                {index > 0 && " · "}
                <span className="font-medium text-foreground">{part}</span>
              </span>
            ))
          ) : (
            "belum ada perubahan"
          )}
        </p>
      )}
    </div>
  );
}
