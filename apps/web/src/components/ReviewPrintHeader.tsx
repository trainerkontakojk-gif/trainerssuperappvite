import type { SimulationSubjectSnapshot } from "@trainers/types";
import { formatSimulationSubjectLabel } from "../lib/simulation-subject-display";

/**
 * Identitas sesi yang hanya muncul di cetakan halaman telaah, karena kepala
 * halaman aplikasi (tombol dan navigasi) tidak ikut tercetak.
 */
export function ReviewPrintHeader({
  module,
  subject,
  date,
}: {
  module: string;
  subject: SimulationSubjectSnapshot | null | undefined;
  date: string;
}) {
  return (
    <p className="hidden border-b border-border pb-3 text-[13px] text-muted-foreground print:block">
      <strong className="font-semibold text-foreground">Telaah {module}</strong>
      {" · "}
      {formatSimulationSubjectLabel(subject, {
        includeParticipantDetails: true,
      })}
      {" · "}
      {date}
    </p>
  );
}
