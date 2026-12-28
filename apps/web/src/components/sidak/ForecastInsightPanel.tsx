import { AlertCircle } from "lucide-react";
import type { SidakBatchForecastSnapshot } from "@trainers/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  parseForecastInsightText,
  type ForecastInsightSection,
} from "./forecast-insight-parser";

interface Props {
  /** `null` saat penjelasan AI belum dibuat untuk filter ini. */
  forecastResult: Pick<SidakBatchForecastSnapshot, "insight"> | null;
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
        <h4 className="font-heading text-label font-semibold tracking-tight text-foreground">
          {section.title}
        </h4>
        <ol className="divide-y divide-border border-y border-border">
          {section.actions.map((action) => (
            <li key={action.index} className="flex items-start gap-3 py-3">
              <span className="w-5 shrink-0 pt-0.5 text-caption font-semibold tabular-nums text-muted-foreground">
                {action.index}.
              </span>
              <div className="min-w-0">
                <p className="text-label font-semibold text-foreground">
                  {action.title}
                </p>
                <p className="mt-1 text-label leading-6 text-muted-foreground">
                  {action.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <h4 className="font-heading text-label font-semibold tracking-tight text-foreground">
        {section.title}
      </h4>
      {section.paragraphs.map((paragraph) => (
        <p
          key={paragraph}
          className="text-label leading-6 text-muted-foreground"
        >
          {renderInlineMarkdown(paragraph)}
        </p>
      ))}
    </div>
  );
}

/**
 * Daftar per parameter dari AI mengulang panel "Parameter yang bergerak", jadi
 * tidak dirender. Bagian parameter yang hanya berisi paragraf tetap tampil.
 */
function repeatsParameterPanel(section: ForecastInsightSection) {
  return section.kind === "parameters" && section.subsections.length > 0;
}

export default function ForecastInsightPanel({ forecastResult }: Props) {
  const parsed =
    forecastResult?.insight.status === "generated" &&
    forecastResult.insight.text
      ? parseForecastInsightText(forecastResult.insight.text)
      : null;

  return (
    <section
      data-testid="forecast-insight-panel"
      aria-labelledby="forecast-insight-title"
    >
      <h3
        id="forecast-insight-title"
        className="font-heading text-body font-semibold tracking-tight text-foreground"
      >
        Penjelasan proyeksi
      </h3>

      <div className="flex flex-col gap-6 pt-2">
        {parsed?.intro ? (
          <p className="text-label leading-6 text-muted-foreground">
            {parsed.intro}
          </p>
        ) : null}

        {parsed ? (
          parsed.sections
            .filter((section) => !repeatsParameterPanel(section))
            .map((section) => (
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
