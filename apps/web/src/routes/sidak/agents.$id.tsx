import { useCallback, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { AlertTriangle, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAgentDetail,
  type AgentDetailScope,
} from "../../hooks/useAgentDetail";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useSidakScope } from "../../hooks/useSidakScope";
import { useAgentQuickview } from "../../hooks/useAgentQuickview";
import AgentAuditDossier from "../../components/sidak/AgentAuditDossier";
import AgentMatrixPosition from "../../components/sidak/AgentMatrixPosition";
import AgentStatStrip from "../../components/sidak/AgentStatStrip";
import AgentPositionSummary from "../../components/sidak/AgentPositionSummary";
import AgentProfileSidebar from "../../components/sidak/AgentProfileSidebar";
import AgentSwitcher from "../../components/sidak/AgentSwitcher";
import AgentTemuanTab, {
  type TemuanFocusRequest,
} from "../../components/sidak/AgentTemuanTab";
import AgentTrendTab from "../../components/sidak/AgentTrendTab";
import ContextControlBar, {
  TemuanFilters,
  TrendRangeFilter,
} from "../../components/sidak/ContextControlBar";
import EditTemuanModal from "../../components/sidak/EditTemuanModal";
import MonthRail from "../../components/sidak/MonthRail";
import StatePanel from "@/components/ui/state-panel";
import SidakAgentDetailTabs from "../../components/sidak/SidakAgentDetailTabs";
import SidakAgentHeatmapPanel from "../../components/sidak/SidakAgentHeatmapPanel";
import type { SidakAgentDetailTab } from "../../components/sidak/sidak-agent-detail-tabs.constants";
import SidakSimulationHistory from "../../components/sidak/SidakSimulationHistory";
import {
  EMPTY_TEMUAN_FILTER,
  filterTemuan,
  isTemuanFilterActive,
  temuanMonthOptions,
  type TemuanFilter,
} from "../../utils/sidakTemuanFilter";
import { SIDAK_QA_TARGET } from "../../utils/sidakScoreStatus";
import { isSidakRunningPeriod } from "../../utils/sidakRunningPeriod";
import { SERVICE_LABELS } from "../../lib/scoring";
import { LG_MEDIA_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import {
  VALID_SERVICE_TYPES,
  type ServiceType,
  type SidakHeatmapTicketRef,
} from "@trainers/types";

function isServiceType(value: string): value is ServiceType {
  return (VALID_SERVICE_TYPES as readonly string[]).includes(value);
}

export default function SidakAgentDetailPage() {
  const { id } = useParams({ from: "/sidak/agents/$id" });
  // Tahun dan rentang tren mengikuti cakupan bersama SIDAK. Layanan selalu
  // dibuka di layanan terbaru agen; perubahan di sini ikut ditulis kembali.
  const { explicit: explicitScope, setScope } = useSidakScope();
  const [initialScope] = useState(() => ({
    year: explicitScope.tahun,
    service: explicitScope.layanan,
    startMonth: explicitScope.dari,
    endMonth: explicitScope.sampai,
  }));
  const handleScopeChange = useCallback(
    (patch: AgentDetailScope) =>
      setScope({
        ...(patch.year !== undefined ? { tahun: patch.year } : {}),
        ...(patch.service && isServiceType(patch.service)
          ? { layanan: patch.service }
          : {}),
        ...(patch.startMonth !== undefined ? { dari: patch.startMonth } : {}),
        ...(patch.endMonth !== undefined ? { sampai: patch.endMonth } : {}),
      }),
    [setScope],
  );
  const {
    data,
    loading,
    refetch,
    role,
    selectedYear,
    selectedService,
    selectedMonth,
    trendStartMonth,
    trendEndMonth,
    monthlySummaries,
    latestPeriod,
    previousPeriod,
    temuanDisplayItems,
    phantomSessionDisplayItems,
    topTickets,
    activeRootCauses,
    availableServiceTypes,
    monthsFull,
    editingTemuan,
    editForm,
    isSubmitting,
    deletingId,
    deleteConfirmer,
    setEditForm,
    setEditingTemuan,
    handleYearChange,
    handleServiceChange,
    handleMonthSelect,
    handleTrendRangeChange,
    handleExport,
    handleInputAudit,
    handleEdit,
    handleEditSave,
    handleDelete,
    handleAgentChange,
  } = useAgentDetail(id, initialScope, handleScopeChange);
  const {
    data: quickviewData,
    loading: quickviewLoading,
    error: quickviewError,
    refetch: refetchQuickview,
  } = useAgentQuickview(id, selectedYear, selectedService);
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  // Tab aktif disimpan di alamat (`?tab=`) supaya bisa dibagikan dan bertahan
  // saat dimuat ulang.
  const search = useSearch({ from: "/sidak/agents/$id" });
  const navigate = useNavigate({ from: "/sidak/agents/$id" });
  // Agents open only their own detail (route guard); staff tools stay hidden.
  const isStaff = role === "trainer" || role === "admin" || role === "leader";
  // Tab Matriks memuat skor agen lain, jadi alamat ?tab=matrix dari agen
  // jatuh ke Ringkasan.
  const requestedTab: SidakAgentDetailTab = search.tab ?? "summary";
  const urlTab: SidakAgentDetailTab =
    requestedTab === "matrix" && !isStaff ? "summary" : requestedTab;
  // Tab berganti seketika di state lokal (fokus ke tiket butuh panelnya sudah
  // tampil); alamat menyusul lewat navigate. Back/forward ikut lewat urlTab.
  const [activeTab, setActiveTab] = useState<SidakAgentDetailTab>(urlTab);
  const [mountedTabs, setMountedTabs] = useState<Set<SidakAgentDetailTab>>(
    () => new Set<SidakAgentDetailTab>(["summary", urlTab]),
  );
  const [syncedUrlTab, setSyncedUrlTab] = useState(urlTab);
  if (urlTab !== syncedUrlTab) {
    setSyncedUrlTab(urlTab);
    setActiveTab(urlTab);
    if (!mountedTabs.has(urlTab)) {
      setMountedTabs(new Set(mountedTabs).add(urlTab));
    }
  }

  const handleTabChange = useCallback(
    (tab: SidakAgentDetailTab) => {
      setActiveTab(tab);
      void navigate({
        search: (prev) => ({
          ...prev,
          tab: tab === "summary" ? undefined : tab,
        }),
        replace: true,
      });
      setMountedTabs((current) => {
        if (current.has(tab)) return current;
        return new Set(current).add(tab);
      });
    },
    [navigate],
  );

  const [temuanFocus, setTemuanFocus] = useState<TemuanFocusRequest | null>(
    null,
  );
  const [temuanFilter, setTemuanFilter] =
    useState<TemuanFilter>(EMPTY_TEMUAN_FILTER);
  const temuanMonths = useMemo(
    () => temuanMonthOptions(temuanDisplayItems),
    [temuanDisplayItems],
  );
  // Bulan yang tidak ada lagi (tahun/layanan berganti) dianggap Semua bulan.
  const effectiveTemuanFilter = useMemo<TemuanFilter>(
    () =>
      temuanFilter.month !== null && !temuanMonths.includes(temuanFilter.month)
        ? { ...temuanFilter, month: null }
        : temuanFilter,
    [temuanFilter, temuanMonths],
  );
  const filteredTemuan = useMemo(
    () =>
      filterTemuan(
        temuanDisplayItems,
        phantomSessionDisplayItems,
        effectiveTemuanFilter,
      ),
    [temuanDisplayItems, phantomSessionDisplayItems, effectiveTemuanFilter],
  );
  const handleTicketSelect = useCallback(
    (ticketKey: string) => {
      if (!selectedMonth) return;
      setTemuanFilter(EMPTY_TEMUAN_FILTER);
      setTemuanFocus((current) => ({
        month: selectedMonth,
        year: selectedYear,
        ticketKey,
        nonce: (current?.nonce ?? 0) + 1,
      }));
      handleTabChange("temuan");
    },
    [selectedMonth, selectedYear, handleTabChange],
  );

  // Tanggal di tab Heatmap membuka tiketnya di tab Temuan (bulan periode QA).
  const handleHeatmapTicket = useCallback(
    (ticket: SidakHeatmapTicketRef) => {
      setTemuanFilter(EMPTY_TEMUAN_FILTER);
      setTemuanFocus((current) => ({
        month: ticket.month,
        year: ticket.year,
        ticketKey: ticket.noTiket,
        nonce: (current?.nonce ?? 0) + 1,
      }));
      handleTabChange("temuan");
    },
    [handleTabChange],
  );

  const handleRefresh = useCallback(() => {
    void refetch();
    void refetchQuickview();
  }, [refetch, refetchQuickview]);

  if (loading && !data) {
    return (
      <div
        className="mx-auto flex min-h-full max-w-7xl flex-col gap-5 px-4 py-5 sm:px-6 sm:py-6 lg:px-8"
        role="status"
        aria-label="Memuat profil agen"
      >
        <Skeleton className="size-[44px] rounded-xl motion-reduce:animate-none" />
        <Skeleton className="h-28 rounded-xl motion-reduce:animate-none" />
        <Skeleton className="h-20 rounded-xl motion-reduce:animate-none" />
        <Skeleton className="h-12 rounded-xl motion-reduce:animate-none" />
        <Skeleton className="min-h-[24rem] rounded-xl motion-reduce:animate-none" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto flex min-h-full max-w-7xl items-center justify-center px-4 py-16 text-center sm:px-6 lg:px-8">
        <Empty className="max-w-lg border-0">
          <EmptyHeader>
            <EmptyMedia
              variant="icon"
              className="size-14 rounded-xl bg-muted text-muted-foreground"
            >
              <AlertTriangle className="size-7" aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle className="font-display text-xl font-bold">
              Agen tidak ditemukan
            </EmptyTitle>
            <EmptyDescription>
              Agen ini mungkin sudah dihapus, atau Anda tidak punya akses ke
              profilnya.
            </EmptyDescription>
          </EmptyHeader>
          {isStaff ? (
            <Button
              render={<Link to="/sidak/agents" />}
              nativeButton={false}
              variant="outline"
              size="lg"
              className="min-h-[44px]"
            >
              <ArrowLeft
                data-icon="inline-start"
                className="size-4"
                aria-hidden="true"
              />
              Kembali ke daftar agen
            </Button>
          ) : null}
        </Empty>
      </div>
    );
  }

  const activeLabel =
    latestPeriod && selectedMonth
      ? (monthsFull[selectedMonth - 1]?.slice(0, 3) ?? "") + " " + selectedYear
      : undefined;
  const rootCauseScopeLabel =
    latestPeriod && selectedMonth
      ? selectedMonth === 1
        ? activeLabel
        : "Jan–" +
          (monthsFull[selectedMonth - 1]?.slice(0, 3) ?? "") +
          " " +
          selectedYear
      : undefined;
  const activeTitle =
    latestPeriod && selectedMonth
      ? (monthsFull[selectedMonth - 1] ?? "") + " " + selectedYear
      : undefined;
  const latestSummary = monthlySummaries[monthlySummaries.length - 1] ?? null;
  const serviceLabel = selectedService
    ? (SERVICE_LABELS[selectedService as ServiceType] ?? selectedService)
    : "—";
  const quickviewScopeLabel = "tahun " + selectedYear + " · " + serviceLabel;
  // Periode berjalan belum final, jadi tidak ikut dinilai terhadap target.
  const finishedMonths = monthlySummaries.filter(
    (summary) => !isSidakRunningPeriod(summary),
  );
  const runningMonth = monthlySummaries.find(isSidakRunningPeriod);
  const belowTargetMonths = finishedMonths.filter(
    (summary) => summary.finalScore < SIDAK_QA_TARGET,
  ).length;
  const scoreSentences = [
    finishedMonths.length === 0
      ? null
      : belowTargetMonths > 0
        ? `${belowTargetMonths} dari ${finishedMonths.length} bulan di bawah target.`
        : `Semua bulan${runningMonth ? " yang sudah selesai" : ""} memenuhi target ${SIDAK_QA_TARGET}%.`,
    runningMonth
      ? `${monthsFull[runningMonth.month - 1]} masih berjalan.`
      : null,
    "Pilih bulan untuk melihat rinciannya.",
  ]
    .filter(Boolean)
    .join(" ");
  // Posisi agen dirender sekali: di sidebar (desktop) atau di awal Ringkasan.
  const positionSummary = (
    <AgentPositionSummary
      compact={!isDesktop}
      quickview={{
        data: quickviewData,
        loading: quickviewLoading,
        error: quickviewError,
        scopeLabel: quickviewScopeLabel,
        onRetry: refetchQuickview,
      }}
      efekTraining={quickviewData?.efekTraining}
    />
  );

  return (
    <div className="min-w-0 overflow-x-clip pb-16">
      <div className="mx-auto grid min-w-0 max-w-7xl items-start gap-8 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-10 lg:px-8">
        <AgentProfileSidebar
          backAction={
            isStaff ? (
              <Button
                render={<Link to="/sidak/agents" />}
                nativeButton={false}
                variant="outline"
                size="icon-lg"
                aria-label="Kembali ke daftar agen"
                title="Kembali ke daftar agen"
                className="size-10 shrink-0 text-muted-foreground any-pointer-coarse:size-[44px]"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
              </Button>
            ) : null
          }
          nama={data.peserta.nama}
          tim={data.peserta.tim}
          batchName={data.peserta.batch_name}
          jabatan={data.peserta.jabatan}
          bergabungDate={data.peserta.bergabung_date}
          fotoUrl={data.peserta.foto_url}
          pesertaId={data.peserta.id}
          photoFrame={data.peserta.photo_frame}
          role={role}
          onRefresh={handleRefresh}
          refreshing={loading}
          onExport={(format, teamLabel) =>
            handleExport(
              format,
              {
                selectedMonth,
                trendStartMonth,
                trendEndMonth,
                quickview: quickviewData,
                isStaff,
              },
              teamLabel,
            )
          }
          onInputAudit={handleInputAudit}
          switcher={
            <AgentSwitcher
              currentAgentId={id}
              year={selectedYear}
              onAgentChange={handleAgentChange}
            />
          }
          details={isDesktop ? positionSummary : null}
          stats={
            isDesktop ? null : (
              <AgentStatStrip
                latest={
                  latestSummary
                    ? {
                        monthName: monthsFull[latestSummary.month - 1] ?? "",
                        score: latestSummary.finalScore,
                        running: isSidakRunningPeriod(latestSummary),
                      }
                    : null
                }
                quickview={quickviewData}
              />
            )
          }
        />

        <SidakAgentDetailTabs
          activeTab={activeTab}
          mountedTabs={mountedTabs}
          onTabChange={handleTabChange}
          counts={loading ? undefined : { temuan: temuanDisplayItems.length }}
          showStaffTabs={isStaff}
          scope={
            activeTab === "simulations" ? null : (
              <ContextControlBar
                selectedYear={selectedYear}
                availableYears={data.availableYears}
                onYearChange={handleYearChange}
                selectedService={selectedService}
                availableServices={availableServiceTypes}
                onServiceChange={handleServiceChange}
              />
            )
          }
          panels={{
            summary: (
              <div className="flex min-w-0 flex-col gap-8">
                {isDesktop ? null : positionSummary}
                {monthlySummaries.length === 0 ? (
                  <StatePanel
                    type="empty"
                    title={
                      selectedService
                        ? `Belum ada audit ${serviceLabel} di ${selectedYear}`
                        : `Belum ada audit di ${selectedYear}`
                    }
                    description={
                      isStaff
                        ? "Pilih tahun atau layanan lain, atau tambahkan audit lewat Input audit."
                        : "Pilih tahun atau layanan lain."
                    }
                  />
                ) : (
                  <>
                    <section
                      aria-labelledby="agent-monthly-score-heading"
                      className="flex min-w-0 flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                        <h2
                          id="agent-monthly-score-heading"
                          className="font-display text-h2 font-bold tracking-tight text-foreground"
                        >
                          Skor per bulan
                        </h2>
                        <p className="text-label text-fg2">
                          {scoreSentences}
                        </p>
                      </div>
                      <MonthRail
                        summaries={monthlySummaries}
                        selectedMonth={selectedMonth}
                        onMonthSelect={handleMonthSelect}
                      />
                    </section>
                    {latestPeriod && selectedMonth && activeTitle ? (
                      <AgentAuditDossier
                        monthTitle={activeTitle}
                        month={selectedMonth}
                        year={selectedYear}
                        finalScore={latestPeriod.finalScore}
                        sessionCount={latestPeriod.sessionCount}
                        findingsCount={latestPeriod.findingsCount}
                        previousScore={previousPeriod?.finalScore ?? null}
                        previousMonthName={
                          previousPeriod
                            ? monthsFull[previousPeriod.month - 1]
                            : undefined
                        }
                        findings={temuanDisplayItems}
                        tickets={topTickets}
                        causes={activeRootCauses}
                        rootCauseMonthLabel={rootCauseScopeLabel}
                        onTicketSelect={handleTicketSelect}
                      />
                    ) : null}
                  </>
                )}
              </div>
            ),
            trend: (
              <div className="flex min-w-0 flex-col gap-6">
                <TrendRangeFilter
                  selectedYear={selectedYear}
                  startMonth={trendStartMonth}
                  endMonth={trendEndMonth}
                  onRangeChange={handleTrendRangeChange}
                />
                <AgentTrendTab
                  labels={data.personalTrend.labels}
                  year={selectedYear}
                  datasets={data.personalTrend.datasets}
                  loading={loading}
                  comparisonTable={data.comparisonTable}
                />
              </div>
            ),
            // Hanya staf: tab ini tidak tampil untuk agen (`showStaffTabs`).
            matrix: isStaff ? (
              <div className="flex min-w-0 flex-col gap-6">
                <TrendRangeFilter
                  id="sidak-matrix-range"
                  ariaLabel="Rentang bulan matriks"
                  selectedYear={selectedYear}
                  startMonth={trendStartMonth}
                  endMonth={trendEndMonth}
                  onRangeChange={handleTrendRangeChange}
                />
                {selectedService ? (
                  <AgentMatrixPosition
                    key={id}
                    agentId={id}
                    agentName={data.peserta.nama}
                    year={selectedYear}
                    service={selectedService}
                    startMonth={trendStartMonth}
                    endMonth={trendEndMonth}
                    team={
                      quickviewLoading && !quickviewData
                        ? undefined
                        : quickviewData?.combinedTeam?.scopeId
                          ? {
                              id: quickviewData.combinedTeam.scopeId,
                              label: quickviewData.combinedTeam.scopeLabel,
                            }
                          : null
                    }
                  />
                ) : (
                  <StatePanel
                    type="empty"
                    title={`Belum ada audit di ${selectedYear}`}
                    description="Pilih tahun atau layanan lain."
                  />
                )}
              </div>
            ) : null,
            temuan: (
              <div className="flex min-w-0 flex-col gap-5">
                <TemuanFilters
                  month={effectiveTemuanFilter.month}
                  months={temuanMonths}
                  onMonthChange={(month) =>
                    setTemuanFilter((current) => ({ ...current, month }))
                  }
                  query={temuanFilter.query}
                  onQueryChange={(query) =>
                    setTemuanFilter((current) => ({ ...current, query }))
                  }
                />
                <h2 className="sr-only">Temuan audit</h2>
                <AgentTemuanTab
                  key={`${selectedYear}-${selectedService}`}
                  items={filteredTemuan.items}
                  phantomSessions={filteredTemuan.sessions}
                  filtered={isTemuanFilterActive(effectiveTemuanFilter)}
                  loading={loading}
                  deletingId={deletingId}
                  canEdit={role === "trainer" || role === "admin"}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  focusRequest={temuanFocus}
                />
              </div>
            ),
            heatmap: (
              <SidakAgentHeatmapPanel
                agentId={id}
                year={selectedYear}
                serviceType={selectedService}
                onOpenTicket={handleHeatmapTicket}
              />
            ),
            simulations: <SidakSimulationHistory agentId={id} />,
          }}
        />
      </div>

      <EditTemuanModal
        open={!!editingTemuan}
        indicatorName={editingTemuan?.indicatorName ?? ""}
        form={editForm}
        serviceType={editingTemuan?.service_type}
        submitting={isSubmitting}
        onFormChange={(field, value) =>
          setEditForm((previous) => ({ ...previous, [field]: value }))
        }
        onSave={handleEditSave}
        onClose={() => setEditingTemuan(null)}
      />
      <ConfirmDialog
        open={deleteConfirmer.request !== null}
        title={deleteConfirmer.request?.title ?? ""}
        description={deleteConfirmer.request?.description ?? ""}
        confirmLabel={deleteConfirmer.request?.confirmLabel ?? "Lanjutkan"}
        onConfirm={() => deleteConfirmer.resolve(true)}
        onCancel={() => deleteConfirmer.resolve(false)}
      />
    </div>
  );
}
