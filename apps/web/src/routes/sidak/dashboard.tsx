import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import StatePanel from "@/components/ui/state-panel";
import { useApi } from "../../hooks/useApi";
import { useManualRefresh } from "../../hooks/useManualRefresh";
import { sidakClient, unwrapResponse } from "../../lib/api";
import { notify } from "../../lib/toast";
import {
  getSidakOpenPeriod,
  VALID_SERVICE_TYPES,
  type DashboardData,
  type ServiceType,
  type SidakBatchForecastSnapshot,
  type SidakForecastLookupResult,
  type SidakForecastLookupStatus,
} from "@trainers/types";
import { RefreshCw, Loader2, ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import KpiCard from "../../components/sidak/KpiCard";
import { formatOneDecimal } from "../../lib/format-number";
import { buildKpiDelta } from "../../lib/sidak-kpi-delta";
import { hasSidakForecastHistory } from "../../utils/forecastFormat";
import { SIDAK_QA_TARGET } from "../../utils/sidakScoreStatus";
import { SERVICE_LABELS, DEFAULT_SERVICE_FOLDER_MAP } from "../../lib/scoring";
import {
  findPrimarySidakFolderByName,
  normalizeSidakFolderOptions,
  type NormalizedSidakFolderOption,
} from "../../lib/sidak-folder-options";
import { buildParetoViewModel } from "../../components/sidak/pareto-view-model";
import ParamTrendChart from "../../components/sidak/ParamTrendChart";
import SidakDashboardQuadrant from "../../components/sidak/SidakDashboardQuadrant";
import ForecastSeriesPicker from "../../components/sidak/forecast/ForecastSeriesPicker";
import { useForecastSeries } from "../../components/sidak/forecast/useForecastSeries";
import { sidakRankingUrl } from "../../lib/sidak-ranking-url";
import DashboardFilters from "../../components/sidak/DashboardFilters";
import SidakForecastLine from "../../components/sidak/SidakForecastLine";
import SidakDashboardHeatmap from "../../components/sidak/SidakDashboardHeatmap";
import SidakDashboardBrief from "../../components/sidak/SidakDashboardBrief";
import SidakDashboardPanel from "../../components/sidak/SidakDashboardPanel";
import SidakParameterRanking from "../../components/sidak/SidakParameterRanking";
import { SidakPageHeader } from "../../components/sidak/SidakPageHeader";
import {
  SIDAK_ALL_TEAMS,
  defaultSidakScope,
  useSidakScope,
} from "../../hooks/useSidakScope";
import { useSidakDefaultTeam } from "../../hooks/useSidakDefaultTeam";

function DashboardSkeleton() {
  return (
    <div
      data-testid="sidak-dashboard-skeleton"
      className="space-y-6 motion-safe:animate-pulse"
    >
      <div className="rounded-2xl border border-border bg-surface p-3">
        <div className="h-[120px] rounded-xl bg-muted/40" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="min-h-[170px] rounded-xl border border-border bg-surface p-4"
          >
            <div className="flex items-start justify-between">
              <div className="h-12 w-12 rounded-full bg-muted/60" />
              <div className="h-8 w-20 rounded-full bg-muted/60" />
            </div>
            <div className="mt-6 space-y-3">
              <div className="h-3 w-32 rounded-full bg-muted/60" />
              <div className="h-12 w-40 rounded-full bg-muted/60" />
              <div className="h-4 w-48 rounded-full bg-muted/60" />
            </div>
            <div className="mt-8 h-16 rounded-b-2xl bg-muted/40" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="h-[560px] rounded-2xl border border-border bg-surface" />
          <div className="h-[420px] rounded-2xl border border-border bg-surface" />
        </div>
        <div className="space-y-6">
          <div className="h-[520px] rounded-2xl border border-border bg-surface" />
          <div className="h-[360px] rounded-2xl border border-border bg-surface" />
          <div className="h-[320px] rounded-2xl border border-border bg-surface" />
        </div>
      </div>
    </div>
  );
}

export default function SidakDashboardPage() {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Layanan, tim, tahun, dan rentang bulan adalah cakupan bersama SIDAK
  // (query URL + sesi), bukan state lokal halaman ini.
  const { scope, setScope, resetScope } = useSidakScope();
  const selectedService: string = scope.layanan;
  const selectedFolder = scope.tim ?? SIDAK_ALL_TEAMS;
  const selectedYear = scope.tahun;
  const startMonth: number | null = scope.dari;
  const endMonth: number | null = scope.sampai;
  const setSelectedService = useCallback(
    (service: string) => setScope({ layanan: service as ServiceType }),
    [setScope],
  );
  const setSelectedFolder = useCallback(
    (folder: string) => setScope({ tim: folder }),
    [setScope],
  );
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastStatus, setForecastStatus] =
    useState<SidakForecastLookupStatus>("missing");
  const [forecastResult, setForecastResult] =
    useState<SidakBatchForecastSnapshot | null>(null);
  const forecastRequestId = useRef(0);

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("year", String(selectedYear));
    p.set("service_type", selectedService);
    if (selectedFolder !== "ALL") p.set("folder_ids", selectedFolder);
    if (startMonth !== null) p.set("startMonth", String(startMonth));
    if (endMonth !== null) p.set("endMonth", String(endMonth));
    return p.toString();
  }, [selectedService, selectedFolder, selectedYear, startMonth, endMonth]);

  const teamReady = useSidakDefaultTeam(scope, setScope);
  const {
    data,
    loading: dataLoading,
    error,
    refetch,
  } = useApi<DashboardData>(
    teamReady ? `/sidak/dashboard?${queryParams}` : null,
    { reuseRecent: true },
  );
  // Memilih tim bawaan bagian dari pemuatan pertama, bukan keadaan "kosong".
  const { refreshing, refresh } = useManualRefresh(refetch);
  const loading = dataLoading || refreshing || !teamReady;

  const [allFolders, setAllFolders] = useState<NormalizedSidakFolderOption[]>(
    [],
  );

  useEffect(() => {
    if (data?.folders) {
      const mapped = normalizeSidakFolderOptions(data.folders as any[]);
      if (selectedFolder === "ALL" || mapped.length > allFolders.length) {
        setAllFolders(mapped);
      }
    }
  }, [data?.folders, selectedFolder, allFolders.length]);

  const folders = allFolders;

  const forecastFilters = useMemo(
    () => ({
      year: selectedYear,
      serviceType: selectedService === "all" ? undefined : selectedService,
      folderIds: selectedFolder === "ALL" ? undefined : [selectedFolder],
      periodIds: (data?.periods ?? [])
        .filter(
          (period) =>
            period.year === selectedYear &&
            (!startMonth || period.month >= startMonth) &&
            (!endMonth || period.month <= endMonth),
        )
        .map((period) => period.id),
    }),
    [
      data?.periods,
      selectedYear,
      selectedService,
      selectedFolder,
      startMonth,
      endMonth,
    ],
  );

  const hasForecastHistory = hasSidakForecastHistory(
    data?.paramTrend.labels ?? [],
    selectedYear,
  );

  const requestForecast = useCallback(
    async (options: { forceRefresh?: boolean; cacheOnly?: boolean }) => {
      if (!hasForecastHistory) {
        setForecastResult(null);
        setForecastStatus("missing");
        return null;
      }
      const requestId = ++forecastRequestId.current;
      const response = await sidakClient.dashboard.forecast.$post({
        json: {
          filters: forecastFilters,
          horizonMonths: 3,
          forceRefresh: options.forceRefresh ?? false,
          cacheOnly: options.cacheOnly ?? false,
        },
      });
      const result = (await unwrapResponse(
        response,
      )) as SidakForecastLookupResult;
      if (requestId === forecastRequestId.current) {
        setForecastResult(result.snapshot);
        setForecastStatus(result.status);
      }
      return result;
    },
    [hasForecastHistory, forecastFilters],
  );

  const handleUpdateForecast = async () => {
    if (!hasForecastHistory) {
      notify.error("Data tidak cukup untuk membuat proyeksi.");
      return;
    }

    setForecastLoading(true);
    try {
      await requestForecast({ forceRefresh: true });
    } catch (err: any) {
      console.error("Forecast error:", err);
      notify.error(err.message || "Gagal memperbarui proyeksi.");
    } finally {
      setForecastLoading(false);
    }
  };

  const forecastLookupKey = useMemo(
    () =>
      JSON.stringify({
        filters: forecastFilters,
        labels: data?.paramTrend.labels ?? [],
        datasets: (data?.paramTrend.datasets ?? []).map((dataset) => ({
          label: dataset.label,
          data: dataset.data,
        })),
      }),
    [forecastFilters, data?.paramTrend],
  );

  useEffect(() => {
    if (!hasForecastHistory) {
      forecastRequestId.current += 1;
      setForecastResult(null);
      setForecastStatus("missing");
      return;
    }
    setForecastResult(null);
    setForecastStatus("missing");
    void requestForecast({ cacheOnly: true }).catch((error) => {
      console.error("Forecast cache lookup error:", error);
    });
  }, [forecastLookupKey, hasForecastHistory, requestForecast]);

  const totalForecastSummary = forecastResult?.series.total.summary;
  // Satu seri grafik seperti Forecast; kembali ke total saat cakupan berubah.
  const {
    selectedSeries,
    selectSeries,
    parameterLabels,
    chartDatasets,
    forecastResults,
  } = useForecastSeries({
    datasets: data?.paramTrend.datasets,
    series: forecastResult?.series ?? null,
    resetKey: queryParams,
  });

  // Kuadran agen memakai seluruh ranking cakupan yang sama dengan Ranking;
  // `topAgents` dashboard dibatasi sehingga hitungannya akan salah.
  const rankingQuery = useMemo(() => {
    const p = new URLSearchParams();
    p.set("period", "range");
    if (startMonth !== null) p.set("startMonth", String(startMonth));
    if (endMonth !== null) p.set("endMonth", String(endMonth));
    p.set("service_type", selectedService);
    p.set("year", String(selectedYear));
    p.set("folder", selectedFolder);
    return p.toString();
  }, [selectedService, startMonth, endMonth, selectedYear, selectedFolder]);

  const availableServices = useMemo(
    () => data?.availableServices ?? [],
    [data?.availableServices],
  );
  const availableYears = data?.availableYears ?? [getSidakOpenPeriod().year];
  const heatmapServiceType = VALID_SERVICE_TYPES.find(
    (service): service is ServiceType => service === selectedService,
  );

  // Normalize invalid selections
  useEffect(() => {
    if (loading || !data) return;
    if (
      availableServices.length > 0 &&
      !(availableServices as string[]).includes(selectedService)
    ) {
      setSelectedService(availableServices[0]);
    }
  }, [availableServices, selectedService, loading, data, setSelectedService]);

  useEffect(() => {
    if (loading || !data) return;
    if (folders.length > 0) {
      if (selectedFolder !== "ALL") {
        const valid = folders.some((f) => f.id === selectedFolder);
        if (!valid) setSelectedFolder("ALL");
      }
    }
  }, [folders, selectedFolder, loading, data, setSelectedFolder]);

  // Compute leader locked service
  const leaderLockedService = useMemo(() => {
    if (availableServices.length === 1) return availableServices[0];
    return null;
  }, [availableServices]);

  const handleReset = useCallback(() => {
    setScope({
      ...defaultSidakScope(),
      layanan: (leaderLockedService ?? "call") as ServiceType,
    });
  }, [leaderLockedService, setScope]);

  const summary = data?.summary;
  const hasSummary = summary && summary.totalAgents > 0;
  const hasNoData = !data && !loading;
  const hasNoPeriods = data && !hasSummary && !loading;

  const paretoViewModel = useMemo(
    // The ranked list owns its eight-row limit and must still find a focus
    // parameter below the old chart's twelve-row cap.
    () =>
      buildParetoViewModel(data?.paretoData, {
        displayLimit: data?.paretoData.length ?? 0,
      }),
    [data?.paretoData],
  );

  const sparklines = data?.sparklines ?? {};
  const buildDelta = (
    id: string,
    unit: "relative-percent" | "percentage-point",
    lowerIsBetter: boolean,
  ) => {
    const points = sparklines[id];
    if (!points || points.length < 2) return null;
    const previous = points[points.length - 2];
    const current = points[points.length - 1];
    return buildKpiDelta({
      current: current.value,
      previous: previous.value,
      previousLabel: previous.label,
      unit,
      lowerIsBetter,
    });
  };

  const percentLabel = (value: number) => `${formatOneDecimal(value)}%`;
  const numberLabel = (value: number) =>
    value.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  const latestMetric = data?.periodMetrics?.at(-1);
  const previousMetric = data?.periodMetrics?.at(-2);
  const perAudited =
    latestMetric &&
    previousMetric &&
    latestMetric.totalAudited > 0 &&
    previousMetric.totalAudited > 0
      ? {
          latest: latestMetric.total / latestMetric.totalAudited,
          previous: previousMetric.total / previousMetric.totalAudited,
        }
      : null;

  const KPI_CARDS = [
    {
      id: "total-defects",
      label: "Total temuan",
      value: summary?.totalDefects ?? 0,
      info: perAudited
        ? `Setiap parameter bermasalah dihitung satu. Per agen diaudit: ${numberLabel(perAudited.latest)}, sebelumnya ${numberLabel(perAudited.previous)}.`
        : "Setiap parameter bermasalah dihitung satu.",
      deltaUnit: "relative-percent" as const,
      lowerIsBetter: true,
    },
    {
      id: "total-tickets",
      label: "Tiket dengan temuan",
      value: summary?.totalTickets ?? 0,
      info: "Tiket dengan minimal satu temuan.",
      deltaUnit: "relative-percent" as const,
      lowerIsBetter: true,
    },
    {
      id: "avg-score",
      label: "Rata-rata skor",
      value: summary?.avgAgentScore ?? 0,
      format: percentLabel,
      info: `Target ${SIDAK_QA_TARGET}.`,
      deltaUnit: "percentage-point" as const,
      lowerIsBetter: false,
    },
    {
      id: "compliance",
      label: "Agen memenuhi target",
      value: summary?.complianceRate ?? 0,
      format: percentLabel,
      info: `${Math.round(summary?.complianceCount ?? 0)} agen dengan skor ${SIDAK_QA_TARGET} ke atas${startMonth !== endMonth ? ", rata-rata per bulan" : ""}.`,
      deltaUnit: "percentage-point" as const,
      lowerIsBetter: false,
    },
  ];

  return (
    <div className="bg-background min-h-full">
      <div className="@container/dashboard mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        <SidakPageHeader
          title="Dashboard"
          headingRef={headingRef}
          actions={
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              aria-busy={loading}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-md border border-border bg-surface px-4 py-2 text-label font-medium text-foreground transition-colors hover:bg-muted active:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-4 ${loading ? "motion-safe:animate-spin" : ""}`}
              />
              {loading ? "Memperbarui data…" : "Perbarui data"}
            </button>
          }
        />

        {/* Filter Bar */}
        <DashboardFilters
          showHeader={false}
          selectedService={selectedService}
          onServiceChange={(svc) => {
            const matchedFolder = findPrimarySidakFolderByName(
              folders,
              DEFAULT_SERVICE_FOLDER_MAP[svc],
            );
            setScope({
              layanan: svc as ServiceType,
              tim: matchedFolder?.id ?? SIDAK_ALL_TEAMS,
            });
          }}
          selectedFolder={selectedFolder}
          onFolderChange={setSelectedFolder}
          selectedYear={selectedYear}
          onYearChange={(year) => setScope({ tahun: year })}
          startMonth={startMonth}
          endMonth={endMonth}
          onMonthRangeChange={(start, end) =>
            setScope({ dari: start ?? 1, sampai: end ?? 12 })
          }
          folders={folders}
          availableYears={availableYears}
          leaderLockedService={leaderLockedService}
          availableServices={availableServices}
          onReset={resetScope}
        />

        {error && data && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="text-label font-semibold text-foreground">
                Pembaruan data gagal.
              </p>
              <p className="mt-1 text-label text-muted-foreground">
                Data terakhir yang berhasil dimuat tetap ditampilkan.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-border px-4 py-2 text-label font-medium text-foreground transition-colors hover:bg-muted active:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
            >
              Coba lagi
            </button>
          </div>
        )}

        {/* Loading (initial) */}
        {loading && !data && <DashboardSkeleton />}

        {/* Error */}
        {hasNoData && (
          <StatePanel
            type="error"
            title="Data dashboard belum bisa dimuat"
            description={error || "Coba lagi beberapa saat lagi."}
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => void refresh()}
              >
                Coba lagi
              </Button>
            }
          />
        )}

        {/* No Data */}
        {hasNoPeriods && (
          <StatePanel
            type="empty"
            title="Belum ada rekaman QA untuk filter ini"
            description="Ubah layanan, tim, tahun, atau bulan untuk melihat data."
            action={
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={handleReset}
              >
                Atur ulang filter
              </Button>
            }
          />
        )}

        {data && hasSummary && (
          <div className="space-y-5">
            {loading && (
              <p
                role="status"
                className="flex items-center gap-2 text-label text-muted-foreground"
              >
                <Loader2
                  aria-hidden="true"
                  className="size-4 text-foreground motion-safe:animate-spin"
                />
                Memperbarui data…
              </p>
            )}

            <SidakDashboardBrief
              insights={data.insights ?? null}
              serviceType={selectedService}
              selectedYear={selectedYear}
            />
            <section
              aria-labelledby="sidak-kpi-title"
              className="rounded-xl border border-border bg-surface-elevated"
            >
              <h2 id="sidak-kpi-title" className="sr-only">
                Indikator utama
              </h2>
              <div className="grid grid-cols-2 @[1040px]/dashboard:grid-cols-4 [&>*]:border-border [&>*:nth-child(even)]:border-l [&>*:nth-child(n+3)]:border-t @[1040px]/dashboard:[&>*:nth-child(n+2)]:border-l @[1040px]/dashboard:[&>*:nth-child(n+3)]:border-t-0">
                {KPI_CARDS.map((kpi) => (
                  <KpiCard
                    key={kpi.id}
                    label={kpi.label}
                    value={kpi.value}
                    format={"format" in kpi ? kpi.format : undefined}
                    delta={buildDelta(kpi.id, kpi.deltaUnit, kpi.lowerIsBetter)}
                    info={kpi.info}
                    sparklineData={sparklines[kpi.id]}
                  />
                ))}
              </div>
            </section>

            <SidakDashboardPanel
              id="sidak-trend-title"
              title="Tren temuan"
              action={
                <SidakForecastLine
                  summary={totalForecastSummary ?? null}
                  status={forecastStatus}
                  loading={forecastLoading}
                  hasEnoughPeriods={hasForecastHistory}
                  onUpdate={handleUpdateForecast}
                />
              }
              busy={forecastLoading}
            >
              {!data.paramTrend || !data.paramTrend.labels?.length ? (
                <div className="flex h-[300px] items-center justify-center rounded-lg border border-dashed border-border">
                  <p className="text-label text-muted-foreground">
                    Data tren tidak tersedia untuk filter ini
                  </p>
                </div>
              ) : (
                <>
                  <ForecastSeriesPicker
                    selected={selectedSeries}
                    parameterLabels={parameterLabels}
                    onSelect={selectSeries}
                  />
                  <div className="relative mt-4 h-[320px] w-full">
                    {forecastLoading && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-surface-elevated/80">
                        <Loader2
                          aria-hidden="true"
                          className="size-6 text-foreground motion-safe:animate-spin"
                        />
                      </div>
                    )}
                    <ParamTrendChart
                      forecastYear={selectedYear}
                      labels={data.paramTrend.labels}
                      datasets={chartDatasets}
                      showParameters={true}
                      forecastResults={forecastResults}
                      parameterRange
                      showForecastAnnotations
                    />
                  </div>
                </>
              )}
            </SidakDashboardPanel>

            <SidakDashboardQuadrant
              rankingQuery={teamReady ? rankingQuery : null}
              rankingUrl={sidakRankingUrl(selectedService, selectedYear)}
            />

            <div className="grid items-stretch gap-5 @[1040px]/dashboard:grid-cols-2">
              <SidakParameterRanking
                viewModel={paretoViewModel}
                insights={data.insights}
                severity={data.donutData}
              />
              <SidakDashboardHeatmap
                year={selectedYear}
                serviceType={heatmapServiceType}
                folderId={
                  selectedFolder === SIDAK_ALL_TEAMS ? null : selectedFolder
                }
                startMonth={startMonth}
                endMonth={endMonth}
                onSelectService={setSelectedService}
              />
            </div>
          </div>
        )}
        <button
          type="button"
          aria-label="Kembali ke atas"
          onClick={(event) => {
            const reducedMotion = window.matchMedia(
              "(prefers-reduced-motion: reduce)",
            ).matches;
            headingRef.current?.focus({ preventScroll: true });
            event.currentTarget
              .closest<HTMLElement>('[aria-label="Konten halaman"]')
              ?.scrollTo({
                top: 0,
                behavior: reducedMotion ? "auto" : "smooth",
              });
          }}
          className="ml-auto flex min-h-[44px] items-center justify-center gap-2 rounded-md px-3 py-2 text-label font-medium text-fg2 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <ArrowUp aria-hidden="true" className="size-4" />
          Kembali ke atas
        </button>
      </div>
    </div>
  );
}
