import { Link } from "@tanstack/react-router";
import type { EfekTrainingEntry } from "@trainers/types";
import { monthShort } from "../../routes/tna/efek-report-format";

/**
 * "Ikut pelatihan" lines on the SIDAK agent sidebar. The quickview only sends
 * `efekTraining` to roles with `tna.read`, so nothing renders for others.
 */
export default function AgentEfekTraining({
  entries,
}: {
  entries?: EfekTrainingEntry[];
}) {
  if (!entries?.length) return null;
  return (
    <section aria-labelledby="agent-efek-training" className="flex flex-col">
      <h2
        id="agent-efek-training"
        className="pb-1 font-display text-h3 font-bold tracking-tight text-foreground"
      >
        Ikut pelatihan
      </h2>
      <ul className="flex flex-col">
        {entries.map((t) => (
          <li key={t.sessionId} className="border-t border-border">
            <Link
              to="/tna/efek/program/$code"
              params={{ code: t.programCode }}
              search={{ session: t.sessionId }}
              className="flex min-h-[44px] flex-col justify-center py-1.5 text-label font-medium text-foreground underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring hover:underline"
            >
              <span>
                {t.programName} ·{" "}
                {monthShort({
                  year: Number(t.startDate.slice(0, 4)),
                  month: Number(t.startDate.slice(5, 7)),
                })}
              </span>
              <span className="text-caption font-normal text-muted-foreground">
                {t.title}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
