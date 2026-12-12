import { ShieldCheck, ShieldAlert, Clock, AlertTriangle, ListChecks, Play } from "lucide-react";
import type { TelefunHoldAssessment } from "@trainers/types";

interface HoldAssessmentCardProps {
  assessment: TelefunHoldAssessment | null | undefined;
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function HoldAssessmentCard({ assessment }: HoldAssessmentCardProps) {
  if (!assessment) return null;

  const isNotUsed = assessment.verdict === "N/A";
  const isGood = assessment.verdict === "Baik";
  const isPoor = assessment.verdict === "Kurang";

  const accentClass = isNotUsed
    ? "border-border"
    : isGood
      ? "border-success/25"
      : "border-warning/25";

  const bgClass = isNotUsed
    ? "bg-muted"
    : isGood
      ? "bg-success/5"
      : "bg-warning/5";

  return (
    <div className={`rounded-2xl border p-5 ${accentClass} ${bgClass}`}>
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isNotUsed ? (
            <Clock className="h-5 w-5 text-muted-foreground" />
          ) : isGood ? (
            <ShieldCheck className="h-5 w-5 text-success" />
          ) : (
            <ShieldAlert className="h-5 w-5 text-warning" />
          )}
          <h3 className="text-label font-bold uppercase tracking-wider text-muted-foreground dark:text-white/45">
            Manajemen Hold
          </h3>
        </div>
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-caption font-bold border ${
            isNotUsed
              ? "border-border bg-surface text-muted-foreground"
              : isGood
                ? "border-success/25 bg-success/10 text-success"
                : "border-warning/25 bg-warning/10 text-warning"
          }`}
        >
          {assessment.verdict}
        </span>
      </div>

      {isNotUsed ? (
        <p className="text-label text-muted-foreground dark:text-white/55">
          User tidak menggunakan hold pada sesi ini.
        </p>
      ) : (
        <div className="space-y-2">
          {assessment.holdCount > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <p className="text-caption font-bold uppercase tracking-wider text-muted-foreground dark:text-white/35">
                  Jumlah Hold
                </p>
                <p className="text-label font-semibold text-fg2 dark:text-white/75">
                  {assessment.holdCount}
                </p>
              </div>
              <div>
                <p className="text-caption font-bold uppercase tracking-wider text-muted-foreground dark:text-white/35">
                  Total Durasi
                </p>
                <p className="text-label font-semibold text-fg2 dark:text-white/75">
                  {formatDuration(assessment.totalDurationMs)}
                </p>
              </div>
              <div>
                <p className="text-caption font-bold uppercase tracking-wider text-muted-foreground dark:text-white/35">
                  Hold Terlama
                </p>
                <p className="text-label font-semibold text-fg2 dark:text-white/75">
                  {formatDuration(assessment.longestDurationMs)}
                </p>
              </div>
              {isPoor && (
                <div>
                  <p className="text-caption font-bold uppercase tracking-wider text-muted-foreground dark:text-white/35">
                    Melewati Batas
                  </p>
                  <p className="flex items-center gap-1 text-label font-semibold text-warning">
                    <AlertTriangle className="h-3 w-3" />
                    {assessment.exceededCount}
                  </p>
                </div>
              )}
            </div>
          )}
          {assessment.feedback && (
            <p className="mt-2 text-caption text-muted-foreground dark:text-white/55">
              {assessment.feedback}
            </p>
          )}
          {assessment.nextSteps && assessment.nextSteps.length > 0 && (
            <div className="mt-3 rounded-xl border border-warning/25 bg-card/60 p-3">
              <h4 className="flex items-center gap-1.5 text-caption font-bold uppercase tracking-wider text-warning">
                <ListChecks className="h-3.5 w-3.5" aria-hidden />
                Langkah Perbaikan
              </h4>
              <ol className="mt-2 space-y-1.5">
                {assessment.nextSteps.map((step, i) => (
                  <li
                    key={i}
                    className="flex gap-2 text-caption leading-relaxed text-fg2 dark:text-white/70"
                  >
                    <span className="font-bold text-warning">
                      {i + 1}.
                    </span>
                    {step}
                  </li>
                ))}
              </ol>
            </div>
          )}
          {assessment.drill && (
            <p className="mt-3 flex items-start gap-1.5 text-caption font-medium leading-relaxed text-info">
              <Play className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
              <span>
                <span className="font-bold uppercase tracking-wide">Drill:</span>{" "}
                {assessment.drill}
              </span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
