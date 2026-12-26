import { useState } from "react";
import type { RootCauseResult } from "@trainers/types";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import TicketEvidenceGroups from "./RootCauseTicketEvidence";

interface RootCauseCardProps {
  causes: RootCauseResult[];
  /** Rentang yang diakumulasi, mis. "Jan–Jun 2026". */
  monthLabel?: string;
  showSecondary?: boolean;
}

/**
 * Pola akar masalah sebagai daftar bergaris tanpa kartu: pola utama ditandai
 * dengan kata, bukan lencana, lalu hingga tiga pola lain.
 */
export default function RootCauseCard({
  causes,
  monthLabel,
  showSecondary = true,
}: RootCauseCardProps) {
  const [expandedCauseIds, setExpandedCauseIds] = useState<Set<string>>(
    () => new Set(),
  );
  const shown = showSecondary ? causes.slice(0, 4) : causes.slice(0, 1);

  const toggleCause = (clusterId: string) => {
    setExpandedCauseIds((current) => {
      const next = new Set(current);
      if (next.has(clusterId)) next.delete(clusterId);
      else next.add(clusterId);
      return next;
    });
  };

  return (
    <section aria-label="Akar masalah" className="flex min-w-0 flex-col">
      <h3 className="flex flex-wrap items-baseline gap-x-2 pb-1 font-display text-h3 font-bold tracking-tight text-foreground">
        Akar masalah
        <span className="font-sans text-caption font-normal tracking-normal text-muted-foreground tabular-nums">
          {monthLabel ?? "sampai bulan terpilih"}
        </span>
      </h3>

      {shown.length === 0 ? (
        <p className="py-2.5 text-label text-fg2">
          Belum ada pola akar masalah. Pola dibentuk dari kata kunci pada
          catatan ketidaksesuaian temuan.
        </p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((cause, index) => {
            const references = cause.ticketReferences ?? [];
            const meta = [
              `${cause.findingsCount} temuan`,
              `${cause.affectedTickets} tiket`,
              ...(index === 0 && cause.criticalFindingsCount > 0
                ? [`${cause.criticalFindingsCount} temuan kritikal`]
                : []),
            ].join(" · ");
            return (
              <li
                key={cause.clusterId}
                className="border-b border-border py-2.5 last:border-b-0"
              >
                <p className="break-words text-body leading-snug text-foreground">
                  {index === 0 ? (
                    <span className="mr-1.5 text-caption font-medium text-fg2">
                      Pola utama ·
                    </span>
                  ) : null}
                  <span className="font-semibold">{cause.label}</span>
                </p>
                <p className="mt-0.5 text-caption text-muted-foreground tabular-nums">
                  {meta}
                </p>
                <p className="mt-1 max-w-[65ch] text-label leading-relaxed text-fg2">
                  {cause.recommendation}
                </p>
                {references.length > 0 ? (
                  <TicketToggle
                    expanded={expandedCauseIds.has(cause.clusterId)}
                    onToggle={() => toggleCause(cause.clusterId)}
                    references={references}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function TicketToggle({
  expanded,
  onToggle,
  references,
}: {
  expanded: boolean;
  onToggle: () => void;
  references: NonNullable<RootCauseResult["ticketReferences"]>;
}) {
  return (
    <Collapsible
      open={expanded}
      onOpenChange={(open) => {
        if (open !== expanded) onToggle();
      }}
    >
      <CollapsibleTrigger className="mt-1 inline-flex min-h-8 items-center text-label font-medium text-foreground underline underline-offset-[3px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring any-pointer-coarse:min-h-[44px]">
        {expanded ? "Sembunyikan tiket" : `Tampilkan ${references.length} tiket`}
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1.5">
        <TicketEvidenceGroups references={references} className="" />
      </CollapsibleContent>
    </Collapsible>
  );
}
