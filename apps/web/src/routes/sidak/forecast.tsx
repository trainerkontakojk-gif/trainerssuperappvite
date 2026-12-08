import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  getSidakForecastMonthOffset,
  type ServiceType,
  type DashboardData,
  type SidakAgentForecastResponse,
  type SidakForecastLookupResult,
  type SidakForecastRefreshAllResult,
} from "@trainers/types";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "../../hooks/useApi";
import { sidakClient, unwrapResponse } from "../../lib/api";
import { notify } from "../../lib/toast";
import ParamTrendChart from "../../components/sidak/ParamTrendChart";
import QaStatePanel from "../../components/sidak/QaStatePanel";
import {
  SidakPageHeader,
  SidakScopeLine,
} from "../../components/sidak/SidakPageHeader";
import { SIDAK_ALL_TEAMS, useSidakScope } from "../../hooks/useSidakScope";
import { useSidakDefaultTeam } from "../../hooks/useSidakDefaultTeam";
import ForecastFilterBar from "../../components/sidak/forecast/ForecastFilterBar";
import ForecastAgentTabs from "../../components/sidak/forecast/ForecastAgentTabs";
import ForecastVerdict from "../../components/sidak/forecast/ForecastVerdict";
import ForecastSeriesPicker from "../../components/sidak/forecast/ForecastSeriesPicker";
import ForecastParameterPanel from "../../components/sidak/forecast/ForecastParameterPanel";
import ForecastReadingGuide from "../../components/sidak/forecast/ForecastReadingGuide";
import ForecastMethodNote from "../../components/sidak/forecast/ForecastMethodNote";
import { useForecastSeries } from "../../components/sidak/forecast/useForecastSeries";
import { DEFAULT_SERVICE_FOLDER_MAP, SERVICE_LABELS } from "../../lib/scoring";
import {
  findPrimarySidakFolderByName,
  normalizeSidakFolderOptions,
  type NormalizedSidakFolderOption,
} from "../../lib/sidak-folder-options";
import {
  getSidakForecastCutoffOffset,
  hasSidakForecastHistory,
  normalizeAvailableServices,
  safeLabel,
  toPeriodQueryParts,
} from "../../utils/forecastFormat";

export default function SidakForecastPage() {
  const currentYear = new Date().getFullYear();

  // Layanan, tim, tahun, dan rentang bulan adalah cakupan bersama SIDAK.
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
  const setSelectedYear = useCallback(
    (year: number) => setScope({ tahun: year }),
    [setScope],
  );
  const [selectedHorizon, setSelectedHorizon] = useState(3);
  const [serviceForecastLookup, setServiceForecastLookup] =
    useState<SidakForecastLookupResult | null>(null);
  const [serviceForecastLoading, setServiceForecastLoading] = useState(false);
  const [agentForecastLoading, setAgentForecastLoading] = useState(false);
  const [agentForecastResult, setAgentForecastResult] =
    useState<SidakAgentForecastResponse | null>(null);
  const [agentForecastError, setAgentForecastError] = useState<string | null>(
    null,
  );
  const [allFolders, setAllFolders] = useState<NormalizedSidakFolderOption[]>(
    [],
  );
  const forecastRequestId = useRef(0);
  const agentRequestId = useRef(0);

  const dashboardQuery = useMemo(
    () =>
      toPeriodQueryParts({
        year: selectedYear,
        serviceType: selectedService,
        folderId: selectedFolder,
        startMonth,
        endMonth,
      }),
    [selectedYear, selectedService, selectedFolder, startMonth, endMonth],
  );

  const teamReady = useSidakDefaultTeam(scope, setScope);
  const {
    data,
    loading: dataLoading,
    error,
    refetch,
  } = useApi<DashboardData>(
    teamReady ? `/sidak/dashboard?${dashboardQuery}` : null,
  );
  // Memilih tim bawaan bagian dari pemuatan pertama, bukan keadaan "kosong".
  const loading = dataLoading || !teamReady;

  const normalizedFolders = useMemo(
    () => normalizeSidakFolderOptions(data?.folders ?? []),
    [data?.folders],
  );
  useEffect(() => {
    if (data?.folders) {
      if (
        selectedFolder === "ALL" ||
        normalizedFolders.length > allFolders.length
      ) {
        setAllFolders(normalizedFolders);
      }
    }
  }, [data?.folders, normalizedFolders, selectedFolder, allFolders.length]);

  const folders = allFolders;
  const availableYears = useMemo(
    () => (data?.availableYears?.length ? data.availableYears : [currentYear]),
    [data, currentYear],
  );
  const availableServices = useMemo(
    () => normalizeAvailableServices(data?.availableServices),
    [data?.availableServices],
  );
  const leaderLockedService =
    availableServices.length === 1 ? String(availableServices[0]) : undefined;
  const effectiveService = leaderLockedService ?? selectedService;

  const activeTotalDataset = useMemo(
    () => data?.paramTrend.datasets.find((dataset) => dataset.isTotal) ?? null,
    [data?.paramTrend.datasets],
  );
  const serviceForecastSnapshot = serviceForecastLookup?.snapshot ?? null;
  const serviceForecastSeries = serviceForecastLookup?.series ?? null;
  const series = useForecastSeries({
    datasets: data?.paramTrend.datasets,
    series: serviceForecastSeries,
    resetKey: dashboardQuery,
  });
  const { selectedSeries, selectSeries, parameterLabels, chartDatasets, forecastResults } =
    series;

  const trendSectionRef = useRef<HTMLElement>(null);
  const selectParameterFromPanel = useCallback(
    (label: string) => {
      selectSeries(label);
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      trendSectionRef.current?.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    },
    [selectSeries],
  );

  useEffect(() => {
    if (!data) return;
    if (availableYears.length > 0 && !availableYears.includes(selectedYear)) {
      setSelectedYear(availableYears[0]);
    }
  }, [availableYears, data, selectedYear, setSelectedYear]);

  useEffect(() => {
    if (!data) return;
    if (
      availableServices.length > 0 &&
      !availableServices.includes(selectedService)
    ) {
      setSelectedService(String(availableServices[0]));
    }
  }, [availableServices, data, selectedService, setSelectedService]);

  useEffect(() => {
    if (!folders.length) return;

    if (selectedFolder !== "ALL") {
      const isValid = folders.some((folder) => folder.id === selectedFolder);
      if (!isValid) {
        setSelectedFolder("ALL");
      }
    }
  }, [folders, selectedFolder, setSelectedFolder]);

  const serviceForecastFilters = useMemo(
    () => ({
      year: selectedYear,
      serviceType: effectiveService as any,
      folderIds: selectedFolder === "ALL" ? undefined : [selectedFolder],
      startMonth: startMonth ?? undefined,
      endMonth: endMonth ?? undefined,
    }),
    [selectedYear, effectiveService, selectedFolder, startMonth, endMonth],
  );

  const agentForecastBody = useMemo(
    () => ({
      year: selectedYear,
      serviceType: effectiveService as any,
      folderIds: selectedFolder === "ALL" ? undefined : [selectedFolder],
      startMonth: startMonth ?? undefined,
      endMonth: endMonth ?? undefined,
      horizonMonths: selectedHorizon,
    }),
    [
      selectedYear,
      effectiveService,
      selectedFolder,
      startMonth,
      endMonth,
      selectedHorizon,
    ],
  );

  const serviceLookupKey = useMemo(
    () =>
      JSON.stringify({
        filters: serviceForecastFilters,
        labels: data?.paramTrend.labels ?? [],
        datasets: (data?.paramTrend.datasets ?? []).map((dataset) => ({
          label: dataset.label,
          data: dataset.data,
          isTotal: dataset.isTotal,
        })),
      }),
    [serviceForecastFilters, data?.paramTrend],
  );

  const agentLookupKey = useMemo(
    () =>
      JSON.stringify({
        filters: agentForecastBody,
        periods: (data?.periods ?? []).map((period) => period.id),
      }),
    [agentForecastBody, data?.periods],
  );

  const hasForecastHistory = Boolean(activeTotalDataset) &&
    hasSidakForecastHistory(data?.paramTrend.labels ?? [], selectedYear);

  /**
   * Lookup biasa (`refreshAll: false`) membaca snapshot dan selalu membawa
   * angka proyeksi terkini. `refreshAll` membuat ulang penjelasan AI filter
   * ini dan melengkapi semua layanan × tim yang punya data.
   */
  const requestServiceForecast = useCallback(
    async (options: { refreshAll: boolean }) => {
      if (!hasForecastHistory) {
        setServiceForecastLookup(null);
        return null;
      }

      const requestId = ++forecastRequestId.current;
      setServiceForecastLoading(true);
      try {
        let lookup: SidakForecastLookupResult;
        let refreshed: SidakForecastRefreshAllResult | null = null;
        if (options.refreshAll) {
          const response = await sidakClient.dashboard.forecast[
            "refresh-all"
          ].$post({
            json: {
              filters: serviceForecastFilters,
              horizonMonths: selectedHorizon,
            },
          });
          refreshed = (await unwrapResponse(
            response,
          )) as SidakForecastRefreshAllResult;
          lookup = refreshed.current;
        } else {
          const response = await sidakClient.dashboard.forecast.$post({
            json: {
              filters: serviceForecastFilters,
              horizonMonths: selectedHorizon,
              forceRefresh: false,
              cacheOnly: true,
            },
          });
          lookup = (await unwrapResponse(
            response,
          )) as SidakForecastLookupResult;
        }
        if (requestId === forecastRequestId.current) {
          setServiceForecastLookup(lookup);
        }
        return refreshed;
      } finally {
        if (requestId === forecastRequestId.current) {
          setServiceForecastLoading(false);
        }
      }
    },
    [hasForecastHistory, serviceForecastFilters, selectedHorizon],
  );

  const requestAgentForecast = useCallback(async () => {
    if (!data) {
      setAgentForecastResult(null);
      setAgentForecastError(null);
      return null;
    }

    const requestId = ++agentRequestId.current;
    setAgentForecastLoading(true);
    setAgentForecastError(null);
    try {
      const response = await sidakClient.forecast.agents.$post({
        json: agentForecastBody,
      });
      const result = (await unwrapResponse(
        response,
      )) as SidakAgentForecastResponse;
      if (requestId === agentRequestId.current) {
        setAgentForecastResult(result);
      }
      return result;
    } catch (e: any) {
      if (requestId === agentRequestId.current) {
        setAgentForecastError(e?.message ?? "Gagal memuat forecast agen.");
        setAgentForecastResult(null);
      }
      return null;
    } finally {
      if (requestId === agentRequestId.current) {
        setAgentForecastLoading(false);
      }
    }
  }, [agentForecastBody, data]);

  useEffect(() => {
    setServiceForecastLookup(null);
    if (loading || !data || !hasForecastHistory) {
      forecastRequestId.current += 1;
      setServiceForecastLoading(false);
      return;
    }

    void requestServiceForecast({ refreshAll: false }).catch((err: any) => {
      console.error("Service forecast lookup error:", err);
    });
  }, [
    serviceLookupKey,
    loading,
    data,
    hasForecastHistory,
    requestServiceForecast,
  ]);

  useEffect(() => {
    setAgentForecastResult(null);
    setAgentForecastError(null);
    if (loading || !data) return;

    void requestAgentForecast().catch((err: any) => {
      console.error("Agent forecast lookup error:", err);
    });
  }, [agentLookupKey, loading, data, requestAgentForecast]);

  const handleRefresh = async () => {
    if (!data) return;

    if (!hasForecastHistory) {
      notify.error("Proyeksi membutuhkan minimal 2 periode QA yang sudah selesai.");
      return;
    }

    try {
      const [refreshed] = await Promise.all([
        requestServiceForecast({ refreshAll: true }),
        requestAgentForecast(),
      ]);
      if (refreshed) {
        const { targets, failed } = refreshed.summary;
        if (failed > 0) {
          notify.error(
            `Penjelasan AI gagal dibuat untuk ${failed} dari ${targets} kombinasi layanan dan tim.`,
          );
        } else {
          notify.success(
            `Penjelasan AI siap untuk ${targets} kombinasi layanan dan tim.`,
          );
        }
      }
    } catch (err: any) {
      notify.error(err?.message || "Gagal memperbarui forecast.");
    }
  };

  const improvementLane = agentForecastResult?.improvingAgents ?? [];
  const decliningLane = agentForecastResult?.decliningAgents ?? [];
  const stableLane = agentForecastResult?.stableAgents ?? [];
  const watchlistLane = agentForecastResult?.watchlistAgents ?? [];
  const showAgentContext =
    new Set(
      [
        ...improvementLane,
        ...decliningLane,
        ...stableLane,
        ...watchlistLane,
      ].map((entry) => safeLabel(entry.batchName || entry.tim)),
    ).size > 1;
  const agentSummary = agentForecastResult?.summary;
  const hasAgentForecast = (agentSummary?.totalEligible ?? 0) > 0;
  const onlyWatchlist =
    hasAgentForecast &&
    (agentSummary?.improvingCount ?? 0) +
      (agentSummary?.decliningCount ?? 0) +
      (agentSummary?.stableCount ?? 0) ===
      0 &&
    (agentSummary?.watchlistCount ?? 0) > 0;
  const isRefreshing = serviceForecastLoading || agentForecastLoading;

  const handleServiceChange = (value: string) => {
    const nextFolderName = DEFAULT_SERVICE_FOLDER_MAP[value] ?? null;
    const matchedFolder = findPrimarySidakFolderByName(folders, nextFolderName);
    setScope({
      layanan: value as ServiceType,
      tim: matchedFolder?.id ?? SIDAK_ALL_TEAMS,
    });
  };

  const cutoffOffset = getSidakForecastCutoffOffset(selectedYear);
  const hasOpenPeriod = data?.paramTrend.labels.some(
    (label) => getSidakForecastMonthOffset(label, selectedYear) === cutoffOffset,
  );
  const runningIndex = data?.paramTrend.labels.findIndex(
    (label) => getSidakForecastMonthOffset(label, selectedYear) === cutoffOffset,
  ) ?? -1;
  const runningValue = runningIndex >= 0 ? activeTotalDataset?.data[runningIndex] : undefined;
  const runningPeriod =
    runningIndex >= 0 && runningValue !== undefined && data
      ? { label: data.paramTrend.labels[runningIndex], value: runningValue }
      : null;
  const showTrend = Boolean(activeTotalDataset) && (hasForecastHistory || hasOpenPeriod);

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <SidakPageHeader
          title="Forecast"
          description="Arah temuan layanan dan agen berdasarkan tren bulan-bulan sebelumnya."
          scope={
            <SidakScopeLine
              layanan={effectiveService}
              timLabel={
                selectedFolder === SIDAK_ALL_TEAMS
                  ? null
                  : (folders.find((folder) => folder.id === selectedFolder)
                      ?.name ?? "Tim terpilih")
              }
              tahun={selectedYear}
              dari={startMonth}
              sampai={endMonth}
            />
          }
          actions={
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="h-[44px] w-full sm:w-auto"
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(
                  isRefreshing && "animate-spin motion-reduce:animate-none",
                )}
                aria-hidden="true"
              />
              Perbarui
            </Button>
          }
        />

        <ForecastFilterBar
          selectedService={selectedService}
          onServiceChange={handleServiceChange}
          selectedFolder={selectedFolder}
          onFolderChange={setSelectedFolder}
          selectedYear={selectedYear}
          onYearChange={setSelectedYear}
          startMonth={startMonth}
          endMonth={endMonth}
          onMonthRangeChange={(start, end) =>
            setScope({ dari: start ?? 1, sampai: end ?? 12 })
          }
          folders={folders}
          availableYears={availableYears}
          leaderLockedService={leaderLockedService}
          availableServices={availableServices as string[]}
          horizon={selectedHorizon}
          onHorizonChange={setSelectedHorizon}
          onReset={resetScope}
        />

        <section
          ref={trendSectionRef}
          aria-labelledby="forecast-trend-title"
          className="border-y border-border py-4 sm:py-5"
        >
          <header>
            <h2
              id="forecast-trend-title"
              className="font-heading text-base font-semibold tracking-tight text-foreground"
            >
              Tren layanan
            </h2>
            {hasOpenPeriod && !hasForecastHistory ? (
              <p className="mt-1 text-sm text-muted-foreground">
                Proyeksi membutuhkan minimal 2 periode QA yang sudah selesai.
              </p>
            ) : (
              <ForecastVerdict
                lookup={serviceForecastLookup}
                serviceLabel={
                  SERVICE_LABELS[effectiveService as ServiceType] ?? effectiveService
                }
                runningPeriod={runningPeriod}
              />
            )}
          </header>

          <div className="flex flex-col gap-4 pt-4">
            {showTrend ? (
              <ForecastSeriesPicker
                selected={selectedSeries}
                parameterLabels={parameterLabels}
                onSelect={selectSeries}
              />
            ) : null}

            {loading && !data ? (
              <QaStatePanel
                type="loading"
                title="Memuat data layanan"
                description="Menarik periode, folder, dan trend dasar SIDAK."
              />
            ) : error ? (
              <QaStatePanel
                type="error"
                title="Data dashboard gagal dimuat"
                description="Periksa koneksi atau scope akses Anda."
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="lg"
                    onClick={() => void refetch()}
                    className="h-[44px]"
                  >
                    <RefreshCw data-icon="inline-start" aria-hidden="true" />
                    Coba lagi
                  </Button>
                }
              />
            ) : !showTrend ? (
              <QaStatePanel
                type="empty"
                title="Data historis minimal 2 periode diperlukan."
                description="Proyeksi layanan belum bisa dihitung untuk filter ini."
              />
            ) : serviceForecastLoading && !serviceForecastLookup ? (
              <div
                className="flex flex-col gap-3"
                aria-label="Memuat grafik forecast"
              >
                <Skeleton className="h-[320px] rounded-lg motion-reduce:animate-none" />
              </div>
            ) : (
              <>
                <div className="h-[320px] rounded-lg border border-border bg-background p-2 sm:h-[360px]">
                  <ParamTrendChart
                    forecastYear={selectedYear}
                    labels={data?.paramTrend.labels ?? []}
                    datasets={chartDatasets}
                    showParameters={true}
                    forecastResults={forecastResults}
                    parameterRange
                    colorMap={{
                      "Total Temuan": "var(--foreground)",
                      [selectedSeries]: "var(--primary)",
                    }}
                  />
                </div>

                {serviceForecastSeries ? (
                  <>
                    <ForecastMethodNote
                      method={serviceForecastSeries.total.summary.method}
                    />
                    <ForecastReadingGuide
                      total={serviceForecastSeries.total}
                      snapshot={serviceForecastSnapshot}
                      horizonMonths={selectedHorizon}
                    />
                  </>
                ) : null}
              </>
            )}
          </div>
        </section>

        {showTrend ? (
          <ForecastParameterPanel
            series={serviceForecastSeries}
            selectable={parameterLabels}
            selectedLabel={selectedSeries}
            onSelect={selectParameterFromPanel}
          />
        ) : null}

        <section
          aria-labelledby="forecast-agent-title"
          className="border-y border-border py-4 sm:py-5"
        >
          <header>
            <h2
              id="forecast-agent-title"
              className="font-heading text-base font-semibold tracking-tight text-foreground"
            >
              Prioritas agen
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {agentSummary
                ? `${agentSummary.totalEligible} agen siap diproyeksikan · periode ${selectedHorizon} bulan`
                : `Agen dikelompokkan berdasarkan arah tren · periode ${selectedHorizon} bulan`}
            </p>
          </header>

          <div className="pt-4">
            {agentForecastLoading && !agentForecastResult ? (
              <QaStatePanel
                type="loading"
                title="Memproses proyeksi agen"
                description="Menghitung proyeksi skor, temuan, dan critical findings per agen."
              />
            ) : agentForecastError ? (
              <QaStatePanel
                type="error"
                title="Forecast agen gagal dimuat"
                description={agentForecastError}
              />
            ) : onlyWatchlist ? (
              <QaStatePanel
                type="empty"
                title="Belum cukup periode audit untuk memproyeksikan agen."
                description="Semua agen saat ini masuk Pantauan karena jumlah periode yang tersedia masih terlalu sedikit."
              />
            ) : (
              <ForecastAgentTabs
                showAgentContext={showAgentContext}
                groups={[
                  {
                    status: "declining",
                    entries: decliningLane,
                    emptyMessage: "Belum ada agen yang diproyeksikan memburuk.",
                  },
                  {
                    status: "improving",
                    entries: improvementLane,
                    emptyMessage: "Belum ada agen yang diproyeksikan membaik.",
                  },
                  {
                    status: "stable",
                    entries: stableLane,
                    emptyMessage: "Belum ada agen yang stabil/stagnan pada filter ini.",
                  },
                  {
                    status: "watchlist",
                    entries: watchlistLane,
                    emptyMessage: "Belum ada agen Pantauan.",
                  },
                ]}
              />
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
