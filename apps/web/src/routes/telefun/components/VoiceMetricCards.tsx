import React from "react";
import { Play, Volume2 } from "lucide-react";
import type {
  TelefunCommunicationProfile,
  CommunicationMetric,
} from "@trainers/types";
import { FILLER_TARGET_COUNT } from "@trainers/types";

interface VoiceMetricCardsProps {
  profile: TelefunCommunicationProfile;
}

const STATUS_CLASSES: Record<string, string> = {
  good: "bg-success/10 text-success border-success/20 text-caption font-bold px-2 py-0.5 rounded-full border",
  needs_improvement:
    "bg-warning/10 text-warning border-warning/20 text-caption font-bold px-2 py-0.5 rounded-full border",
  poor: "bg-destructive/10 text-destructive-text border-destructive/20 text-caption font-bold px-2 py-0.5 rounded-full border",
};

const STATUS_LABELS: Record<string, string> = {
  good: "Baik",
  needs_improvement: "Cukup",
  poor: "Kurang",
};

function formatRawMetric(metric: CommunicationMetric): string {
  if (metric.rawValue === undefined || metric.rawValue === null) return "";
  if (metric.key === "speakingRate") {
    return `${metric.rawValue} WPM`;
  }
  if (metric.key === "fillers") {
    const count = metric.rawValue;
    const countNum =
      typeof count === "number"
        ? count
        : typeof count === "string"
          ? Number(count)
          : NaN;
    if (Number.isFinite(countNum)) {
      return `${countNum} filler`;
    }
    return `${metric.rawValue} filler words`;
  }
  return String(metric.rawValue);
}

export const VoiceMetricCards: React.FC<VoiceMetricCardsProps> = ({
  profile,
}) => {
  if (!profile.metrics || profile.metrics.length === 0) return null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {profile.metrics.map((metric) => {
        const detail = formatRawMetric(metric);
        return (
          <div
            key={metric.key}
            className="rounded-xl border border-slate-950/10 bg-card p-4 transition-colors hover:bg-slate-50/50 dark:border-white/10"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-caption font-bold uppercase tracking-wide text-muted-foreground">
                  {metric.label}
                </p>
                {metric.key === "fillers" ? (
                  <p className="mt-1 text-h2 font-black text-foreground dark:text-white">
                    {typeof metric.rawValue === "number"
                      ? metric.rawValue
                      : "—"}
                    <span className="text-label font-semibold text-muted-foreground">
                      {" "}
                      kata
                    </span>
                  </p>
                ) : (
                  <p className="mt-1 text-h2 font-black text-foreground dark:text-white">
                    {metric.displayScore}
                    <span className="text-label font-semibold text-muted-foreground">
                      /100
                    </span>
                  </p>
                )}
              </div>
              <span className={STATUS_CLASSES[metric.status] || ""}>
                {STATUS_LABELS[metric.status] || metric.status}
              </span>
            </div>
            {metric.key === "fillers" ? (
              <p className="mt-2 text-caption text-muted-foreground font-medium">
                Target: maksimal {FILLER_TARGET_COUNT} · semakin sedikit semakin baik
              </p>
            ) : (
              detail && (
                <p className="mt-2 text-caption text-muted-foreground font-medium">
                  Detail: {detail}
                </p>
              )
            )}
            {metric.key === "fillers" &&
              metric.examples &&
              metric.examples.length > 0 && (
                <div className="mt-2">
                  <p className="text-caption uppercase tracking-wide text-muted-foreground mb-1">
                    Contoh terdeteksi
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {metric.examples.slice(0, 8).map((word, i) => (
                      <span
                        key={`${word}-${i}`}
                        className="rounded-md bg-surface px-2 py-0.5 text-caption font-medium text-fg2"
                      >
                        {word}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            <p className="mt-3 text-caption leading-relaxed text-fg2 dark:text-white/75">
              {metric.feedback || metric.explanation}
            </p>
            {metric.improvementTip && (
              <p className="mt-2 text-caption font-medium text-warning">
                Tip: {metric.improvementTip}
              </p>
            )}
            {metric.drill && (
              <p className="mt-2 flex items-start gap-1.5 text-caption font-medium leading-relaxed text-info">
                <Play className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />
                <span>
                  <span className="font-bold uppercase tracking-wide">Drill:</span>{" "}
                  {metric.drill}
                </span>
              </p>
            )}
            {metric.examplePhrase && (
              <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-muted px-2.5 py-2 text-caption italic leading-relaxed text-fg2 dark:text-white/70">
                <Volume2 className="mt-0.5 h-3 w-3 shrink-0 not-italic" aria-hidden />
                <span>&ldquo;{metric.examplePhrase}&rdquo;</span>
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
};
