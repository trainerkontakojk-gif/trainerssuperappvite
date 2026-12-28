import { useId, type ComponentProps } from "react";
import type { EfekTrainingEntry } from "@trainers/types";
import AgentEfekTraining from "./AgentEfekTraining";
import AgentPerformanceQuickview from "./AgentPerformanceQuickview";

interface Props {
  quickview: ComponentProps<typeof AgentPerformanceQuickview>;
  /** Layar sempit: hanya yang belum tertulis di `AgentStatStrip`. */
  compact: boolean;
  efekTraining?: EfekTrainingEntry[];
}

/**
 * "Posisi agen" (dua peringkat, forecast) dan "Ikut pelatihan". Skor tidak
 * diulang di sini: ada di blok bulan (dan di `AgentStatStrip` pada HP).
 * Di desktop tampil di sidebar profil; di bawah `lg` di awal tab Ringkasan,
 * supaya tab tetap dekat dengan bagian atas halaman.
 */
export default function AgentPositionSummary({
  quickview,
  compact,
  efekTraining,
}: Props) {
  const headingId = useId();
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <section
        aria-labelledby={headingId}
        className="flex min-w-0 flex-col lg:border-t lg:border-border"
      >
        <h2
          id={headingId}
          className={
            compact
              ? "sr-only"
              : "pt-3.5 pb-1 font-display text-h3 font-bold tracking-tight text-foreground"
          }
        >
          Posisi agen
        </h2>
        <div className="flex min-w-0 flex-col [&>[role=group]:first-child]:border-t-0">
          <AgentPerformanceQuickview {...quickview} compact={compact} />
        </div>
      </section>
      <AgentEfekTraining entries={efekTraining} />
    </div>
  );
}
