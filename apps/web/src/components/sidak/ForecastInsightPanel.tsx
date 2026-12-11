import type { ReactNode } from "react";
import { Activity, AlertCircle, TrendingDown, TrendingUp } from "lucide-react";
import type {
  SidakBatchForecastSnapshot,
  SidakForecastSummary,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { forecastMethodLabel } from "../../utils/forecastFormat";
import {
  parseForecastInsightText,
  splitParameterItem,
  type ForecastInsightListItem,
  type ForecastInsightSection,
} from "./forecast-insight-parser";

interface Props {
  /** `null` saat penjelasan AI belum dibuat untuk filter ini. */
  forecastResult: Pick<SidakBatchForecastSnapshot, "insight"> | null;
  summary: SidakForecastSummary;
  horizonMonths: number;
}

function renderInlineMarkdown(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={index} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={index}>{part}</span>;
  });
}

function confidenceLabel(confidence: SidakForecastSummary["confidence"]) {
  if (confidence === "high") return "Tinggi";
  if (confidence === "medium") return "Sedang";
  return "Rendah";
}

function confidenceTextClass(confidence: SidakForecastSummary["confidence"]) {
  if (confidence === "high") {
    return "text-emerald-700 dark:text-emerald-400";
  }
  if (confidence === "medium") {
    return "text-amber-700 dark:text-amber-400";
  }
  return "text-rose-700 dark:text-rose-400";
}

function directionMeta(direction: SidakForecastSummary["direction"]) {
  if (direction === "down") {
    return {
      label: "Menurun",
      icon: TrendingDown,
      valueTone: "text-emerald-700 dark:text-emerald-400",
    };
  }
  if (direction === "up") {
    return {
      label: "Meningkat",
      icon: TrendingUp,
      valueTone: "text-rose-700 dark:text-rose-400",
    };
  }
  return {
    label: "Stabil",
    icon: Activity,
    valueTone: "text-foreground",
  };
}

function changeToneClass(tone: ForecastInsightListItem["tone"]) {
  if (tone === "risk") return "text-rose-700 dark:text-rose-400";
  if (tone === "positive") return "text-emerald-700 dark:text-emerald-400";
  return "text-foreground";
}

function changeDotClass(tone: ForecastInsightListItem["tone"]) {
  if (tone === "risk") return "bg-rose-600 dark:bg-rose-400";
  if (tone === "positive") return "bg-emerald-600 dark:bg-emerald-400";
  return "bg-muted-foreground";
}

/** "+7,4" → "+7,4", "-12,2" → "−12,2" (tanda minus tipografis). */
function formatChange(change: string): string {
  if (change.startsWith("-")) return `−${change.slice(1)}`;
  if (change.startsWith("+") || Number.parseFloat(change.replace(",", ".")) === 0) {
    return change;
  }
  return `+${change}`;
}

function ListItemRow({ item }: { item: ForecastInsightListItem }) {
  const parts = splitParameterItem(item.text);
  if (parts) {
    return (
      <li
        data-testid="insight-parameter-row"
        className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-2 border-t border-border/70 py-2 text-sm leading-6"
      >
        <span
          aria-hidden="true"
          className={cn(
            "mt-2 size-1.5 shrink-0 rounded-full",
            changeDotClass(item.tone),
          )}
        />
        <span className="min-w-0">
          <span data-part="name" className="text-foreground">
            {parts.name}
          </span>
          {parts.note ? (
            <span data-part="note" className="block text-muted-foreground">
              {parts.note}
            </span>
          ) : null}
        </span>
        <span
          data-part="value"
          className={cn(
            "text-right font-mono font-semibold tabular-nums",
            changeToneClass(item.tone),
          )}
        >
          {formatChange(parts.change)}
        </span>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-2 border-t border-border/70 pt-2 text-sm leading-6 text-foreground">
      <span
        aria-hidden="true"
        className={cn(
          "mt-2 size-1.5 shrink-0 rounded-full",
          changeDotClass(item.tone),
        )}
      />
      <span className={cn("min-w-0", changeToneClass(item.tone))}>
        {renderInlineMarkdown(item.text)}
      </span>
    </li>
  );
}

const STABLE_GROUP = /^stabil\b/i;
const EMPTY_GROUP_ITEM = /^tidak ada\b/i;

/** "Perbaikan Terbesar" → "Perbaikan terbesar", selaras label lain di panel. */
function sentenceCase(title: string): string {
  return title.charAt(0).toUpperCase() + title.slice(1).toLowerCase();
}

function isZeroChange(change: string): boolean {
  return Number.parseFloat(change.replace(",", ".")) === 0;
}

/** "Empati (0): stabil" → "Empati"; angka hanya ditulis bila bukan nol. */
function stableItemLabel(item: ForecastInsightListItem): string {
  const parts = splitParameterItem(item.text);
  if (!parts) return item.text.replace(/\*\*/g, "");
  return isZeroChange(parts.change)
    ? parts.name
    : `${parts.name} ${formatChange(parts.change)}`;
}

/**
 * Perbaikan dan Risiko adalah sinyal utama: kolom setara, berdampingan di
 * layar lebar. Stabil bobotnya rendah, jadi satu baris ringkas selebar penuh
 * di bawahnya, bukan kolom ketiga yang jatuh sendirian di baris kedua.
 */
function ParameterSection({ section }: { section: ForecastInsightSection }) {
  const main = section.subsections.filter((sub) => !STABLE_GROUP.test(sub.title));
  const stableItems = section.subsections
    .filter((sub) => STABLE_GROUP.test(sub.title))
    .flatMap((sub) => sub.items)
    .filter((item) => !EMPTY_GROUP_ITEM.test(item.text));

  return (
    <div className="flex flex-col gap-3">
      <h4 className="font-heading text-sm font-semibold tracking-tight text-foreground">
        {section.title}
      </h4>
      {main.length > 0 ? (
        <div
          className={cn(
            "grid gap-x-8 gap-y-5",
            main.length > 1 && "md:grid-cols-2",
          )}
        >
          {main.map((subsection) => (
            <div
              key={subsection.title}
              data-testid="insight-parameter-group"
              className="min-w-0"
            >
              <p className="text-xs font-semibold text-muted-foreground">
                {sentenceCase(subsection.title)}
              </p>
              <ul className="mt-2">
                {subsection.items.map((item) =>
                  EMPTY_GROUP_ITEM.test(item.text) ? (
                    <li
                      key={item.text}
                      data-testid="insight-parameter-empty"
                      className="border-t border-border/70 py-2 text-sm leading-6 text-muted-foreground"
                    >
                      {item.text}
                    </li>
                  ) : (
                    <ListItemRow key={item.text} item={item} />
                  ),
                )}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      {stableItems.length > 0 ? (
        <p
          data-testid="insight-parameter-stable"
          className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-border/70 pt-3 text-sm leading-6"
        >
          <span className="text-xs font-semibold text-muted-foreground">
            Stabil
          </span>
          <span className="min-w-0 text-muted-foreground">
            {stableItems.map(stableItemLabel).join(" · ")}
          </span>
        </p>
      ) : null}
    </div>
  );
}

function SectionBlock({ section }: { section: ForecastInsightSection }) {
  if (section.kind === "disclaimer") {
    return (
      <Alert className="border-dashed border-border bg-muted/20">
        <AlertCircle aria-hidden="true" />
        <AlertTitle>{section.title}</AlertTitle>
        <AlertDescription className="flex flex-col gap-2">
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="leading-6">
              {renderInlineMarkdown(paragraph)}
            </p>
          ))}
        </AlertDescription>
      </Alert>
    );
  }

  if (section.kind === "actions" && section.actions.length > 0) {
    return (
      <div className="flex flex-col gap-3">
        <h4 className="font-heading text-sm font-semibold tracking-tight text-foreground">
          {section.title}
        </h4>
        <ol className="divide-y divide-border border-y border-border">
          {section.actions.map((action) => (
            <li key={action.index} className="flex items-start gap-3 py-3">
              <span className="w-5 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
                {action.index}.
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">
                  {action.title}
                </p>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">
                  {action.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (section.kind === "parameters" && section.subsections.length > 0) {
    return <ParameterSection section={section} />;
  }

  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-heading text-sm font-semibold tracking-tight text-foreground">
        {section.title}
      </h4>
      {section.paragraphs.map((paragraph) => (
        <p key={paragraph} className="text-sm leading-6 text-muted-foreground">
          {renderInlineMarkdown(paragraph)}
        </p>
      ))}
    </div>
  );
}

function MetricCell({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1.5">{children}</dd>
    </div>
  );
}

export default function ForecastInsightPanel({
  forecastResult,
  summary,
  horizonMonths,
}: Props) {
  const direction = directionMeta(summary.direction);
  const DirectionIcon = direction.icon;
  const parsed =
    forecastResult?.insight.status === "generated" && forecastResult.insight.text
      ? parseForecastInsightText(forecastResult.insight.text)
      : null;

  const projectedTone =
    summary.projectedChange > 0
      ? "text-rose-700 dark:text-rose-400"
      : summary.projectedChange < 0
        ? "text-emerald-700 dark:text-emerald-400"
        : "text-foreground";

  return (
    <section
      data-testid="forecast-insight-panel"
      className="border-y border-border py-4 sm:py-5"
      aria-labelledby="forecast-insight-title"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 pb-0">
        <div className="min-w-0">
          <h3
            id="forecast-insight-title"
            className="font-heading text-base font-semibold tracking-tight text-foreground"
          >
            Penjelasan proyeksi
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Proyeksi {horizonMonths} bulan
          </p>
        </div>
        <span
          className={cn(
            "text-sm font-semibold",
            confidenceTextClass(summary.confidence),
          )}
        >
          Kepercayaan proyeksi: {confidenceLabel(summary.confidence)}
        </span>
      </header>

      <div className="flex flex-col gap-6 pt-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <MetricCell label="Arah temuan">
            <p
              className={cn(
                "flex items-center gap-2 text-sm font-semibold",
                direction.valueTone,
              )}
            >
              <DirectionIcon aria-hidden="true" className="size-4" />
              <span>{direction.label}</span>
            </p>
          </MetricCell>
          <MetricCell label="Pergeseran dari rata-rata sebelumnya">
            <p
              className={cn(
                "text-sm font-semibold tabular-nums",
                projectedTone,
              )}
            >
              {summary.projectedChange > 0 ? "+" : ""}
              {summary.projectedChange}
              {summary.projectedChangePercent != null
                ? ` (${summary.projectedChangePercent > 0 ? "+" : ""}${summary.projectedChangePercent}%)`
                : " (N/A)"}
            </p>
          </MetricCell>
          <MetricCell label="Metode">
            <p className="text-sm font-semibold text-foreground">
              {forecastMethodLabel(summary.method)}
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {summary.sourcePointCount} bulan data
            </p>
          </MetricCell>
        </dl>

        {parsed?.intro ? (
          <p className="text-sm leading-6 text-muted-foreground">
            {parsed.intro}
          </p>
        ) : null}

        {parsed ? (
          parsed.sections.map((section) => (
            <SectionBlock key={section.title} section={section} />
          ))
        ) : (
          <Alert className="border-dashed border-border bg-muted/20">
            <AlertCircle aria-hidden="true" />
            <AlertDescription>
              {forecastResult
                ? "Insight naratif tidak tersedia saat ini."
                : "Penjelasan AI belum tersedia untuk data ini. Tekan Perbarui."}
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
}
