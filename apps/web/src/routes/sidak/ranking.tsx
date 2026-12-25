import {
  useState,
  useMemo,
  useEffect,
  useCallback,
  type CSSProperties,
} from "react";
import { Link } from "@tanstack/react-router";
import { useApi } from "../../hooks/useApi";
import { DEFAULT_SERVICE_FOLDER_MAP } from "../../lib/scoring";
import type {
  SidakRankedAgent,
  QAPeriod,
  ServiceType,
  SidakRankingParameter,
} from "@trainers/types";
import {
  SidakPageHeader,
  SidakScopeLine,
  formatSidakMonthRange,
} from "../../components/sidak/SidakPageHeader";
import { RankingSortSheet } from "../../components/sidak/RankingSortSheet";
import { RankingDownloadMenu } from "../../components/sidak/RankingDownloadMenu";
import {
  DEFAULT_MATRIX_SETTINGS,
  type MatrixSettings,
} from "../../components/sidak/agent-quadrant";
import { SIDAK_ALL_TEAMS, useSidakScope } from "../../hooks/useSidakScope";
import { useSidakDefaultTeam } from "../../hooks/useSidakDefaultTeam";
import {
  buildSidakFolderSelectGroups,
  findPrimarySidakFolderByName,
  normalizeSidakFolderOptions,
  type NormalizedSidakFolderOption,
} from "../../lib/sidak-folder-options";
import { ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import {
  downloadRankingXlsx,
  isNameSort,
  rankChangeLabel as describeRankChange,
  rankChangeTone,
  rankingSortSentence,
  sortRankings,
  type RankingSort,
} from "../../utils/sidakRanking";
import StatePanel from "@/components/ui/state-panel";
import { FilterSelect } from "../../components/sidak/FilterSelect";
import { FilterSheet } from "../../components/ui/filter-sheet";
import { MonthRangePicker } from "../../components/ui/MonthRangePicker";
import { Button } from "@/components/ui/button";
import { PersonPhoto } from "@/components/ui/person-photo";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import AgentQuadrantMatrix from "../../components/sidak/AgentQuadrantMatrix";
import { SIDAK_SCORE_TEXT, sidakScoreTone } from "../../utils/sidakScoreStatus";

const SERVICE_LABELS: Record<string, string> = {
  call: "Call",
  chat: "Chat",
  email: "Email",
  cso: "CSO",
  pencatatan: "Pencatatan",
  bko: "BKO",
  slik: "SLIK",
};

/** Ranking selalu dibaca per rentang bulan cakupan bersama. */
const RANGE_PERIOD = "range";
const scoreFormat = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const pad2 = (month: number) => String(month).padStart(2, "0");

interface RankingResponse {
  rankings: SidakRankedAgent[];
  periods: QAPeriod[];
  folders: { id: string; name: string; parent_id?: string | null }[];
  availableYears: number[];
  availableServices?: string[];
  /** Rentang pembanding "Perubahan posisi", mis. "Jan–Sep 2026". */
  comparison?: { label: string } | null;
  /** Parameter yang punya temuan, untuk pilihan di tab Matriks. */
  parameters?: SidakRankingParameter[];
}

/** Judul kolom yang bisa diklik: urutan pertama, lalu kebalikannya. */
const COLUMN_SORTS = {
  nama: ["name_asc", "name_desc"],
  defects: ["most_findings", "least_findings"],
  score: ["highest_score", "lowest_score"],
} as const satisfies Record<string, readonly [RankingSort, RankingSort]>;
type SortColumn = keyof typeof COLUMN_SORTS;
const ASCENDING: readonly RankingSort[] = [
  "name_asc",
  "least_findings",
  "lowest_score",
];

export default function SidakRankingPage() {
  // Layanan, tahun, rentang bulan, dan tim mengikuti cakupan bersama SIDAK
  // (query URL + sesi).
  const { scope, setScope, resetScope } = useSidakScope();
  const { dari: startMonth, sampai: endMonth } = scope;
  const selectedService: string = scope.layanan;
  const selectedYear = scope.tahun;
  const selectedFolder = scope.tim ?? SIDAK_ALL_TEAMS;
  const setSelectedService = useCallback(
    (service: string) => setScope({ layanan: service as ServiceType }),
    [setScope],
  );
  const setSelectedFolder = useCallback(
    (folder: string) => setScope({ tim: folder }),
    [setScope],
  );
  const [view, setView] = useState<"tabel" | "matriks">("tabel");
  // Disimpan di halaman supaya unduhan slide memakai pilihan tab Matriks.
  const [matrixSettings, setMatrixSettings] = useState<MatrixSettings>(
    DEFAULT_MATRIX_SETTINGS,
  );
  const [sort, setSort] = useState<RankingSort>("most_findings");
  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("period", RANGE_PERIOD);
    p.set("startMonth", String(startMonth));
    p.set("endMonth", String(endMonth));
    p.set("service_type", selectedService);
    p.set("year", String(selectedYear));
    p.set("folder", selectedFolder);
    return p.toString();
  }, [selectedService, startMonth, endMonth, selectedYear, selectedFolder]);

  const teamReady = useSidakDefaultTeam(scope, setScope);
  const { data, loading: dataLoading } = useApi<RankingResponse>(
    teamReady ? `/sidak/ranking?${queryParams}` : null,
    { reuseRecent: true },
  );
  // Memilih tim bawaan bagian dari pemuatan pertama, bukan keadaan "kosong".
  const loading = dataLoading || !teamReady;

  const [allFolders, setAllFolders] = useState<NormalizedSidakFolderOption[]>(
    [],
  );

  useEffect(() => {
    if (data?.folders) {
      const normalizedFolders = normalizeSidakFolderOptions(data.folders);
      if (
        selectedFolder === "ALL" ||
        normalizedFolders.length > allFolders.length
      ) {
        setAllFolders(normalizedFolders);
      }
    }
  }, [data?.folders, selectedFolder, allFolders.length]);

  const availableServices = useMemo(
    () => data?.availableServices ?? [],
    [data?.availableServices],
  );
  const leaderLockedService =
    availableServices.length === 1 ? availableServices[0] : undefined;
  const effectiveService = leaderLockedService ?? selectedService;

  const { groupedFolders, standaloneFolders } = useMemo(
    () => buildSidakFolderSelectGroups(allFolders),
    [allFolders],
  );

  // Normalize invalid selections
  useEffect(() => {
    if (loading || !data) return;
    if (
      availableServices.length > 0 &&
      !availableServices.includes(selectedService)
    ) {
      setSelectedService(availableServices[0]);
    }
  }, [availableServices, selectedService, loading, data, setSelectedService]);

  useEffect(() => {
    if (loading) return;
    const folders = allFolders;
    if (folders.length > 0) {
      if (selectedFolder !== "ALL") {
        const valid = folders.some((f) => f.id === selectedFolder);
        if (!valid) setSelectedFolder("ALL");
      }
    }
  }, [allFolders, selectedFolder, loading, setSelectedFolder]);

  const rankings = data?.rankings;
  const sortedRankings = useMemo(
    () => (rankings ? sortRankings(rankings, sort) : []),
    [rankings, sort],
  );
  const showChange = !isNameSort(sort);

  // Excel mengikuti urutan tabel yang tampil; galat ditangani menu Unduh.
  const handleExport = () =>
    downloadRankingXlsx({
      agents: sortedRankings,
      sort,
      fileName: `ranking-sidak-${effectiveService}-${selectedYear}-${pad2(startMonth)}-${pad2(endMonth)}.xlsx`,
    });

  const toggleSort = (column: SortColumn) => {
    const [first, second] = COLUMN_SORTS[column];
    setSort(sort === first ? second : first);
  };

  const sortState = (column: SortColumn) => {
    const [first, second] = COLUMN_SORTS[column];
    if (sort !== first && sort !== second) return "none";
    return ASCENDING.includes(sort) ? "ascending" : "descending";
  };

  const renderSortIcon = (column: SortColumn) => {
    const state = sortState(column);
    if (state === "none") {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-40" />;
    }
    return state === "ascending" ? (
      <ArrowUp className="w-3.5 h-3.5" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5" />
    );
  };

  const renderRow = (agent: SidakRankedAgent, index: number) => {
    const rank = agent.rank;
    const rankChange = agent.rankChange;
    const tone = rankChangeTone(sort, rankChange);
    const rankChangeClass = tone
      ? SIDAK_SCORE_TEXT[tone]
      : "text-muted-foreground";
    const rankChangeLabel = describeRankChange(rankChange);
    const rankChangeText = !rankChange
      ? rankChangeLabel
      : `${rankChange > 0 ? "▲" : "▼"} ${rankChangeLabel}`;
    const teamLabel =
      [agent.tim?.trim(), agent.batch?.trim()].filter(Boolean).join(" · ") ||
      "—";
    return (
      <tr
        key={agent.agentId}
        style={{ "--i": index } as CSSProperties}
        className="ranking-row relative grid min-h-[60px] grid-cols-[24px_minmax(0,1fr)_48px_52px] items-center gap-x-2 border-b border-border px-3 py-2.5 last:border-0 hover:bg-muted/20 lg:static lg:table-row lg:px-0 lg:py-0"
      >
        <td className="px-0 py-0 text-center align-middle lg:table-cell lg:px-4 lg:py-4 lg:text-left">
          <span
            className={`font-mono text-label font-semibold ${
              rank === 1 ? "text-primary" : "text-muted-foreground"
            }`}
          >
            {rank}
          </span>
        </td>
        <td className="min-w-0 px-0 py-0 align-middle lg:table-cell lg:px-4 lg:py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <PersonPhoto
              name={agent.nama}
              src={agent.foto_url}
              personId={agent.agentId}
              frame={agent.photo_frame}
              size="md"
              alt=""
              lazy
              className="shrink-0"
            />
            <div className="min-w-0 flex-1">
              <Link
                to="/sidak/agents/$id"
                params={{ id: agent.agentId }}
                // HP: seluruh baris jadi area ketuk lewat lapisan ::after
                // yang menutupi <tr>; desktop tetap hanya nama yang bertaut.
                className="block break-words font-semibold leading-snug text-foreground [-webkit-tap-highlight-color:transparent] after:absolute after:inset-0 hover:text-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-primary/50 lg:after:hidden"
              >
                {agent.nama}
              </Link>
              <div className="mt-0.5 text-caption text-muted-foreground lg:hidden">
                {/* Pembaca layar membaca sel "Perubahan posisi" di bawah. */}
                {showChange && rankChange !== undefined ? (
                  <span
                    aria-hidden="true"
                    data-testid="rank-change-short"
                    className={`block font-semibold tabular-nums ${rankChangeClass}`}
                  >
                    {rankChangeText}
                  </span>
                ) : null}
                {/* Satu tim terpilih sudah tertulis di filter di atas. */}
                {selectedFolder === SIDAK_ALL_TEAMS ? (
                  <span className="block break-words">{teamLabel}</span>
                ) : null}
              </div>
            </div>
          </div>
        </td>
        <td className="hidden px-4 py-4 align-middle text-label text-fg2 lg:table-cell">
          {teamLabel}
        </td>
        <td className="px-0 py-0 text-right align-middle font-mono font-semibold text-foreground lg:table-cell lg:px-4 lg:py-4">
          <span className="sr-only lg:hidden">Temuan </span>
          {agent.defects}
        </td>
        <td
          className={`px-0 py-0 text-right align-middle text-label font-semibold tabular-nums lg:table-cell lg:px-4 lg:py-4 lg:text-body ${scoreColor(agent.score)}`}
        >
          <span className="sr-only lg:hidden">Skor QA </span>
          {scoreFormat.format(agent.score)}%
        </td>
        {showChange ? (
          <td className="sr-only lg:not-sr-only lg:table-cell lg:px-4 lg:py-4 lg:text-left lg:align-middle">
            <span
              className={`text-caption font-semibold tabular-nums ${rankChangeClass}`}
            >
              {rankChangeText}
            </span>
          </td>
        ) : null}
      </tr>
    );
  };

  const scoreColor = (score: number) => SIDAK_SCORE_TEXT[sidakScoreTone(score)];

  const scoreColumnLabel =
    startMonth !== endMonth ? "Rata-rata Skor QA" : "Skor QA";

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto p-4 pb-14 md:p-8 md:pb-10 lg:pb-8">
        <div className="max-w-7xl mx-auto space-y-6">
          <SidakPageHeader
            title="Ranking"
            description="Temuan dan skor QA tiap agen, dengan perubahan posisinya."
            scope={
              <SidakScopeLine
                layanan={effectiveService}
                timLabel={
                  selectedFolder === SIDAK_ALL_TEAMS
                    ? null
                    : (allFolders.find((f) => f.id === selectedFolder)?.name ??
                      "Tim terpilih")
                }
                tahun={selectedYear}
                dari={startMonth}
                sampai={endMonth}
              />
            }
            actions={
              <RankingDownloadMenu
                disabled={loading || sortedRankings.length === 0}
                fileBase={`ranking-sidak-${effectiveService}-${selectedYear}-${pad2(startMonth)}-${pad2(endMonth)}`}
                onExcel={handleExport}
                slidesInput={() => ({
                  agents: sortedRankings,
                  sort,
                  parameters: data?.parameters ?? [],
                  settings: matrixSettings,
                  scopeLabel: [
                    SERVICE_LABELS[effectiveService] ?? effectiveService,
                    selectedFolder === SIDAK_ALL_TEAMS
                      ? "Semua tim"
                      : (allFolders.find((f) => f.id === selectedFolder)
                          ?.name ?? "Tim terpilih"),
                    formatSidakMonthRange(startMonth, endMonth, selectedYear),
                  ].join(" · "),
                })}
              />
            }
          />

          {/* FILTER BAR: cakupan ringkas seperti halaman SIDAK lain; di HP
              menjadi satu tombol yang membuka lembar filter. */}
          <FilterSheet
            summary={[
              SERVICE_LABELS[effectiveService] ?? effectiveService,
              selectedFolder === SIDAK_ALL_TEAMS
                ? "Semua tim"
                : (allFolders.find((f) => f.id === selectedFolder)?.name ??
                  "Tim terpilih"),
              formatSidakMonthRange(startMonth, endMonth, selectedYear),
            ].join(" · ")}
          >
            <section
              aria-label="Filter ranking"
              className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-end"
            >
              <FilterSelect
                className="flex min-w-0 flex-col gap-1.5 lg:w-36"
                id="sidak-ranking-service"
                label="Layanan"
                value={leaderLockedService ?? selectedService}
                disabled={!!leaderLockedService}
                items={(leaderLockedService
                  ? [leaderLockedService]
                  : availableServices.length > 0
                    ? availableServices
                    : Object.keys(SERVICE_LABELS)
                ).map((st) => ({ value: st, label: SERVICE_LABELS[st] || st }))}
                onValueChange={(svc) => {
                  if (leaderLockedService) return;
                  const matchedFolder = findPrimarySidakFolderByName(
                    allFolders,
                    DEFAULT_SERVICE_FOLDER_MAP[svc],
                  );
                  setScope({
                    layanan: svc as ServiceType,
                    tim: matchedFolder?.id ?? SIDAK_ALL_TEAMS,
                  });
                }}
              />

              <FilterSelect
                className="flex min-w-0 flex-col gap-1.5 lg:w-28"
                id="sidak-ranking-year"
                label="Tahun"
                value={String(selectedYear)}
                onValueChange={(y) => setScope({ tahun: Number(y) })}
                items={(data?.availableYears ?? []).map((y) => ({
                  value: String(y),
                  label: String(y),
                }))}
              />

              <div className="flex min-w-0 flex-col gap-1.5 lg:w-52">
                <label
                  htmlFor="sidak-ranking-months"
                  className="text-caption font-medium text-fg2"
                >
                  Bulan
                </label>
                <MonthRangePicker
                  id="sidak-ranking-months"
                  selectedYear={selectedYear}
                  startMonth={startMonth}
                  endMonth={endMonth}
                  onRangeChange={(start, end) =>
                    setScope({ dari: start ?? 1, sampai: end ?? 12 })
                  }
                />
              </div>

              <FilterSelect
                className="flex min-w-0 flex-col gap-1.5 lg:w-64"
                id="sidak-ranking-folder"
                label="Tim"
                value={selectedFolder}
                onValueChange={setSelectedFolder}
                items={[
                  { value: "ALL", label: "Semua Tim" },
                  ...standaloneFolders.map((f) => ({
                    value: f.id,
                    label: f.nama,
                  })),
                ]}
                groups={groupedFolders.map((group) => ({
                  label: `${group.parent.nama} (gabungan + batch)`,
                  items: [
                    {
                      value: group.parent.id,
                      label: `${group.parent.nama} — Semua batch`,
                    },
                    ...group.children.map((child) => ({
                      value: child.id,
                      label: `↳ ${child.nama}`,
                    })),
                  ],
                }))}
              />
              <Button
                type="button"
                variant="ghost"
                onClick={resetScope}
                className="min-h-[44px] self-start px-3 text-fg2 lg:self-end"
              >
                Atur ulang
              </Button>
            </section>
          </FilterSheet>

          <Tabs
            value={view}
            onValueChange={(next) =>
              setView(next === "matriks" ? "matriks" : "tabel")
            }
            className="gap-5"
          >
            <TabsList
              variant="line"
              aria-label="Tampilan ranking"
              className="relative w-full justify-start border-b border-border px-0.5 py-1"
            >
              {(["tabel", "matriks"] as const).map((key) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="h-[44px] flex-none rounded-md px-3 text-muted-foreground hover:bg-muted hover:text-foreground data-active:text-foreground after:hidden"
                >
                  {key === "tabel" ? "Tabel" : "Matriks"}
                </TabsTrigger>
              ))}
              <TabsIndicator />
            </TabsList>
            <TabsContent value="matriks" className="motion-panel">
              {loading ? (
                <Skeleton className="h-[420px] w-full rounded-xl" />
              ) : sortedRankings.length > 0 ? (
                <AgentQuadrantMatrix
                  agents={sortedRankings}
                  parameters={data?.parameters ?? []}
                  settings={matrixSettings}
                  onSettingsChange={setMatrixSettings}
                />
              ) : (
                <StatePanel
                  type="empty"
                  title="Data ranking belum tersedia untuk filter ini"
                  description="Ubah layanan, periode, tahun, atau folder untuk menampilkan matriks agen."
                  className="mx-auto max-w-md text-left"
                />
              )}
            </TabsContent>
            <TabsContent value="tabel" className="motion-panel space-y-6">
              {!loading && sortedRankings.length > 0 ? (
                <div>
                  <div className="mb-3 lg:hidden">
                    <RankingSortSheet sort={sort} onSortChange={setSort} />
                  </div>
                  <p className="mb-2 hidden text-label text-fg2 lg:block">
                    {rankingSortSentence(sort)}
                  </p>
                  <p
                    data-testid="ranking-count"
                    className="text-label text-fg2 tabular-nums"
                  >
                    {sortedRankings.length} agen ·{" "}
                    {data?.comparison
                      ? `perubahan posisi dibanding ${data.comparison.label}`
                      : "belum ada periode pembanding untuk perubahan posisi"}
                  </p>
                </div>
              ) : null}

              <section
                aria-label="Daftar ranking agen"
                className="overflow-hidden rounded-xl border border-border bg-surface-elevated"
              >
                {/* Di dalam kartu, dengan kolom yang sama seperti baris agen. */}
                {!loading && sortedRankings.length > 0 ? (
                  <div
                    aria-hidden="true"
                    data-testid="ranking-mobile-head"
                    className="grid grid-cols-[24px_minmax(0,1fr)_48px_52px] gap-x-2 border-b border-border bg-surface-sunken px-3 py-2 text-caption text-fg2 lg:hidden"
                  >
                    <span className="col-start-2">Agen</span>
                    <span className="text-right">Temuan</span>
                    <span className="text-right">Skor</span>
                  </div>
                ) : null}
                <div className="overflow-x-hidden lg:overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="hidden lg:table-header-group">
                      <tr className="border-b border-border">
                        <th className="px-4 py-3 text-caption font-semibold text-muted-foreground w-16">
                          No.
                        </th>
                        <th
                          aria-sort={sortState("nama")}
                          className="px-4 py-1 text-caption font-semibold text-muted-foreground"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => toggleSort("nama")}
                            className="-ml-2 h-[44px] gap-1.5 px-2 text-caption font-semibold text-muted-foreground"
                          >
                            Agen
                            {renderSortIcon("nama")}
                          </Button>
                        </th>
                        <th className="px-4 py-3 text-caption font-semibold text-muted-foreground">
                          Tim · Batch
                        </th>
                        <th
                          aria-sort={sortState("defects")}
                          className="px-4 py-1 text-right text-caption font-semibold text-muted-foreground"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => toggleSort("defects")}
                            className="-mr-2 h-[44px] gap-1.5 px-2 text-caption font-semibold text-muted-foreground"
                          >
                            Temuan
                            {renderSortIcon("defects")}
                          </Button>
                        </th>
                        <th
                          aria-sort={sortState("score")}
                          className="px-4 py-1 text-right text-caption font-semibold text-muted-foreground"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => toggleSort("score")}
                            className="-mr-2 h-[44px] gap-1.5 px-2 text-caption font-semibold text-muted-foreground"
                          >
                            {scoreColumnLabel}
                            {renderSortIcon("score")}
                          </Button>
                        </th>
                        {showChange ? (
                          <th className="px-4 py-3 text-left text-caption font-semibold text-muted-foreground">
                            Perubahan posisi
                          </th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody className="block lg:table-row-group">
                      {loading ? (
                        Array.from({ length: 8 }).map((_, i) => (
                          <tr key={`skeleton-${i}`}>
                            <td colSpan={6} className="px-6 py-8">
                              <Skeleton className="h-6 w-full rounded-lg" />
                            </td>
                          </tr>
                        ))
                      ) : sortedRankings.length > 0 ? (
                        sortedRankings.map((agent, index) =>
                          renderRow(agent, index),
                        )
                      ) : (
                        <tr>
                          <td colSpan={6} className="px-6 py-24 text-center">
                            <StatePanel
                              type="empty"
                              title="Data ranking belum tersedia untuk filter ini"
                              description="Ubah layanan, periode, tahun, atau folder untuk menampilkan data ranking agen."
                              className="mx-auto max-w-md text-left"
                            />
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
