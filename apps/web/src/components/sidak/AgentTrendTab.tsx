import { useId, useState } from "react";
import type { AgentComparisonTable } from "@trainers/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import ParamTrendChart from "./ParamTrendChart";
import { FilterSelect } from "./FilterSelect";
import StatePanel from "@/components/ui/state-panel";
import AgentComparisonTableView from "./AgentComparisonTable";
import { cn } from "@/lib/utils";
import { parameterDirection } from "../../utils/parameterTrendDirection";
import { sidakRunningLabelIndex } from "../../utils/sidakRunningPeriod";
import { SidakStatusText } from "./SidakStatusText";

interface TrendDataset {
  label: string;
  data: number[];
  isTotal: boolean;
}

interface Props {
  labels: string[];
  /** Tahun yang ditampilkan; menentukan bulan mana yang masih berjalan. */
  year: number;
  datasets: TrendDataset[];
  loading?: boolean;
  comparisonTable?: AgentComparisonTable;
}

const TREND_COLORS = [
  "var(--chart-green)",
  "var(--chart-amber)",
  "var(--chart-blue)",
  "var(--chart-red)",
  "var(--chart-violet)",
  "var(--chart-cyan)",
];

const TOTAL_ONLY = "__total__";
const ALL_SERIES = "__all__";

type Cohort = "team" | "service" | "none";
const COHORT_ITEMS = [
  { value: "team", label: "Rata-rata tim" },
  { value: "service", label: "Rata-rata layanan" },
  { value: "none", label: "Tanpa garis" },
];

const AVERAGE_FORMAT = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

/**
 * Garis datar rata-rata per bulan dari tabel perbandingan: rata-rata temuan
 * satu agen di tim/layanan selama rentang, dibagi jumlah bulan di grafik.
 */
function monthlyAverageLine(
  table: AgentComparisonTable | undefined,
  seriesLabel: string,
  cohort: Cohort,
  monthCount: number,
) {
  if (!table || cohort === "none" || monthCount === 0) return null;
  const row = table.rows.find((r) =>
    seriesLabel === "total" ? r.key === "total" : r.label === seriesLabel,
  );
  if (!row) return null;
  const total = cohort === "team" ? row.teamAverage : row.serviceAverage;
  const value = total / monthCount;
  const scope =
    cohort === "team"
      ? `tim (${table.scope.teamLabel})`
      : `layanan ${table.scope.serviceLabel || table.scope.serviceType}`;
  return {
    value,
    label: `Rata-rata ${scope} per bulan: ${AVERAGE_FORMAT.format(value)}`,
  };
}

export default function AgentTrendTab({
  labels,
  year,
  datasets,
  loading,
  comparisonTable,
}: Props) {
  const [series, setSeries] = useState<string>(TOTAL_ONLY);
  const [cohort, setCohort] = useState<Cohort>("team");
  const chartDescriptionId = useId();

  const trendRangeLabel =
    labels.length > 0 ? `${labels[0]}–${labels[labels.length - 1]}` : "";

  if (loading) {
    return (
      <Card className="flex min-h-[24rem] items-center justify-center border-border bg-surface p-4 ring-0 sm:p-6">
        <StatePanel
          type="loading"
          title="Memuat tren temuan"
          className="w-full max-w-lg"
        />
      </Card>
    );
  }

  if (!labels.length || !datasets.length) {
    return (
      <Card className="border-border bg-surface p-4 ring-0 sm:p-6">
        <StatePanel
          type="empty"
          title="Belum ada data tren"
          description="Tren muncul setelah ada audit pada rentang bulan yang dipilih."
        />
      </Card>
    );
  }

  const paramDatasets = datasets.filter((ds) => !ds.isTotal);
  const runningIndex = sidakRunningLabelIndex(labels, year);
  const isFiltered = series !== TOTAL_ONLY && series !== ALL_SERIES;
  const isTotalOnly = series === TOTAL_ONLY;

  const colorMap: Record<string, string> = {};
  datasets.forEach((ds, i) => {
    if (!ds.isTotal) {
      colorMap[ds.label] = TREND_COLORS[i % TREND_COLORS.length];
    }
  });

  const chartDatasets = isFiltered
    ? datasets.filter((ds) => ds.isTotal || ds.label === series)
    : isTotalOnly
      ? datasets.filter((ds) => ds.isTotal)
      : datasets;

  const hiddenKeys = isFiltered
    ? new Set(
        paramDatasets
          .filter((ds) => ds.label !== series)
          .map((ds) => ds.label),
      )
    : new Set<string>();

  const showTotal = !isFiltered;
  const totalDataset = showTotal ? datasets.find((ds) => ds.isTotal) : undefined;
  const totalDescription = totalDataset
    ? `Total temuan: ${labels.map((label, i) => `${label} ${totalDataset.data[i] ?? 0}`).join(", ")}.`
    : "";
  const hasParameterDescription = !isTotalOnly && paramDatasets.length > 0;
  const chartSeriesLabel = isTotalOnly
    ? "Total temuan"
    : series === ALL_SERIES
      ? "Total dan parameter"
      : series;

  const seriesItems = [
    { value: TOTAL_ONLY, label: "Total temuan" },
    { value: ALL_SERIES, label: "Total + semua parameter" },
    ...paramDatasets.map((ds) => ({ value: ds.label, label: ds.label })),
  ];
  const averageLine = monthlyAverageLine(
    comparisonTable,
    isFiltered ? series : "total",
    cohort,
    labels.length,
  );

  return (
    <Card className="gap-0 border-border bg-surface py-0 ring-0">
      <CardHeader className="border-b border-border p-4 sm:p-6">
        <div className="flex flex-col justify-between gap-3 lg:flex-row lg:items-center">
          <div>
            <h2 className="font-display text-h2 font-bold tracking-tight text-foreground">
              Tren temuan per bulan
            </h2>
            <CardDescription className="mt-1 text-body text-fg2">
              Jumlah temuan {trendRangeLabel ? `${trendRangeLabel} ` : ""}
              (
              <span>
                {labels.length} bulan berdata
                {runningIndex >= 0
                  ? `, ${labels[runningIndex]} masih berjalan`
                  : ""}
              </span>
              ).
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-6">
        <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:max-w-2xl">
          <FilterSelect
            id={`${chartDescriptionId}-series`}
            label="Tampilkan"
            value={series}
            onValueChange={setSeries}
            items={seriesItems}
          />
          <FilterSelect
            id={`${chartDescriptionId}-cohort`}
            label="Garis pembanding"
            value={cohort}
            onValueChange={(next) => setCohort(next as Cohort)}
            items={COHORT_ITEMS}
          />
        </div>

        <div className="relative h-[22rem] w-full overflow-hidden sm:h-[24rem]">
          <ParamTrendChart
            labels={labels}
            datasets={chartDatasets}
            showParameters={true}
            hiddenKeys={hiddenKeys}
            hideTotal={!showTotal}
            filterLabel={isFiltered ? series : undefined}
            isFiltered={isFiltered}
            colorMap={colorMap}
            averageLine={averageLine ?? undefined}
            forecastYear={year}
            accessibleSummary={{
              label: `Grafik tren temuan per bulan: ${chartSeriesLabel}`,
              descriptionId: chartDescriptionId,
            }}
          />
        </div>

        {averageLine ? (
          <p className="mt-3 flex items-center gap-2 text-label text-fg2">
            <span
              aria-hidden="true"
              className="h-0 w-5 border-t-2 border-dashed border-fg2"
            />
            {averageLine.label}
          </p>
        ) : null}

        <p
          id={chartDescriptionId}
          className={totalDescription ? "mt-1 text-label text-fg2" : "sr-only"}
        >
          {totalDescription}
          {hasParameterDescription ? (
            <span className="sr-only">
              {" "}Rincian bulanan ada di tabel Temuan per parameter.
            </span>
          ) : null}
        </p>

        {paramDatasets.length > 0 ? (
          <ParameterTable
            labels={labels}
            datasets={paramDatasets}
            runningIndex={runningIndex}
          />
        ) : null}

        <AgentComparisonTableView comparisonTable={comparisonTable} embedded />
      </CardContent>
    </Card>
  );
}


/** Temuan per parameter per bulan, terbanyak dulu, dengan arah dalam kata. */
function ParameterTable({
  labels,
  datasets,
  runningIndex,
}: {
  labels: string[];
  datasets: TrendDataset[];
  /** Kolom periode berjalan, -1 bila tidak ada. */
  runningIndex: number;
}) {
  const rows = datasets
    .map((ds) => ({
      label: ds.label,
      values: labels.map((_, i) => ds.data[i] ?? 0),
    }))
    .map((row) => ({
      ...row,
      total: row.values.reduce((sum, value) => sum + value, 0),
      direction: parameterDirection(row.values, runningIndex),
    }))
    .sort(
      (a, b) => b.total - a.total || a.label.localeCompare(b.label, "id"),
    );

  return (
    <section
      aria-labelledby="agent-parameter-table-title"
      className="mt-8 flex min-w-0 flex-col gap-2 border-t border-border pt-6"
    >
      <h3
        id="agent-parameter-table-title"
        className="font-display text-h3 font-bold tracking-tight text-foreground"
      >
        Temuan per parameter
      </h3>
      <div
        role="region"
        aria-label="Gulir tabel temuan per parameter"
        tabIndex={0}
        className="min-w-0 overflow-x-auto rounded-xl border border-border focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        <table className="w-full border-collapse text-left text-body">
          <caption className="sr-only">Temuan per parameter</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-caption font-medium text-muted-foreground">
                Parameter
              </th>
              {labels.map((label, i) => (
                <th
                  key={label}
                  scope="col"
                  className="whitespace-nowrap px-3 py-2 text-right text-caption font-medium text-muted-foreground"
                >
                  {label}
                  {i === runningIndex ? (
                    <span className="block text-warning"> berjalan</span>
                  ) : null}
                </th>
              ))}
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-right text-caption font-medium text-muted-foreground">
                Total
              </th>
              <th scope="col" className="whitespace-nowrap px-3 py-2 text-caption font-medium text-muted-foreground">
                Arah
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.label}
                className="border-b border-border last:border-0 even:bg-muted/50"
              >
                <th
                  scope="row"
                  className="min-w-[12rem] px-3 py-2 font-medium text-foreground"
                >
                  {row.label}
                </th>
                {row.values.map((value, i) => (
                  <td
                    key={labels[i]}
                    className={cn(
                      "px-3 py-2 text-right tabular-nums",
                      value === 0 ? "text-muted-foreground" : "text-foreground",
                    )}
                  >
                    {value}
                  </td>
                ))}
                <td className="px-3 py-2 text-right font-semibold tabular-nums text-foreground">
                  {row.total}
                </td>
                <td className="whitespace-nowrap px-3 py-2">
                  {row.direction.tone === "neutral" ? (
                    <span className="text-fg2">{row.direction.label}</span>
                  ) : (
                    <SidakStatusText tone={row.direction.tone}>
                      {row.direction.label}
                    </SidakStatusText>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
