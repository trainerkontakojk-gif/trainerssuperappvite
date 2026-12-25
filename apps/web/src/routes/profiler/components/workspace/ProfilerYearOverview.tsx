import { useMemo, useState, type ComponentProps } from "react";
import { pageTitleClass } from "@/components/ui/page-header";
import { CalendarDays, Plus, Search } from "lucide-react";
import { labelJabatan } from "@trainers/types";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import GlobalBirthdaysWidget from "./GlobalBirthdaysWidget";
import type ProfilerLibraryNav from "./ProfilerLibraryNav";
import ProfilerTeamTable, { type TeamRow } from "./ProfilerTeamTable";
import {
  MIN_PERSON_QUERY,
  useFolderPath,
  useProfilerPersonSearch,
} from "./useProfilerPersonSearch";
import { cleanYearLabel } from "./workspace-utils";

interface ProfilerYearOverviewProps {
  yearLabel: string | null;
  /** Data dan aksi yang sama dengan laci "Kelola folder". */
  navProps: ComponentProps<typeof ProfilerLibraryNav>;
  /** Membuka folder peserta dan menandai peserta di URL. */
  onOpenPeserta: (batchName: string, pesertaId: string) => void;
}

/**
 * Beranda saat belum ada folder terpilih: deret tahun, satu kotak cari
 * (nama, tim, atau layanan), ulang tahun terdekat, dan satu baris per tim.
 */
export default function ProfilerYearOverview({
  yearLabel,
  navProps,
  onOpenPeserta,
}: ProfilerYearOverviewProps) {
  const {
    years,
    folders,
    counts,
    selectedYearId,
    isReadOnly,
    onSelectYear,
    onSelectBatch,
    onAddYear,
    onAddFolder,
    onRenameFolder,
    onDeleteFolder,
    onDuplicateFolder,
  } = navProps;

  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const [retryKey, setRetryKey] = useState(0);
  const [employment, setEmployment] = useState("active");
  const people = useProfilerPersonSearch(
    query,
    selectedYearId,
    retryKey,
    employment,
  );
  const pathOf = useFolderPath(folders);

  const sortedYears = useMemo(
    () => [...years].sort((left, right) => right.year - left.year),
    [years],
  );

  // Semua tim tahun aktif; tim tanpa folder dipakai langsung sebagai folder.
  const allRows = useMemo<TeamRow[]>(() => {
    if (!selectedYearId) return [];
    return folders
      .filter(
        (folder) => folder.year_id === selectedYearId && !folder.parent_id,
      )
      .map((team) => {
        const batches = folders.filter(
          (folder) => folder.parent_id === team.id,
        );
        const isSolo = batches.length === 0;
        const total = isSolo
          ? (counts[team.name] ?? 0)
          : batches.reduce((sum, batch) => sum + (counts[batch.name] ?? 0), 0);
        return { team, batches, isSolo, total };
      });
  }, [folders, counts, selectedYearId]);

  // Kata kunci mencocokkan nama tim (= layanan) atau nama folder.
  const rows = useMemo(() => {
    if (!needle) return allRows;
    return allRows.flatMap((row) => {
      if (row.team.name.toLowerCase().includes(needle)) return [row];
      const batches = row.batches.filter((batch) =>
        batch.name.toLowerCase().includes(needle),
      );
      return batches.length > 0 ? [{ ...row, batches }] : [];
    });
  }, [allRows, needle]);

  const summary = useMemo(
    () => ({
      teams: allRows.length,
      folders: allRows.reduce(
        (sum, row) => sum + (row.isSolo ? 1 : row.batches.length),
        0,
      ),
      peserta: allRows.reduce((sum, row) => sum + row.total, 0),
    }),
    [allRows],
  );
  const maxTotal = Math.max(0, ...allRows.map((row) => row.total));

  const archive = ["scheduled", "resigned"].includes(employment);
  const searchingPeople =
    needle.length >= MIN_PERSON_QUERY || (archive && !needle);
  const personItems = people.status === "done" ? people.items : [];
  const personTotal = people.status === "done" ? people.total : 0;
  const noPeople = people.status === "done" && personItems.length === 0;
  const emptyMessage = !needle
    ? "Belum ada tim di tahun ini."
    : noPeople
      ? `Tidak ada nama, tim, atau layanan yang cocok dengan “${query.trim()}”.`
      : searchingPeople && personItems.length > 0
        ? "Tidak ada tim atau layanan yang cocok. Lihat peserta di atas."
        : "Tidak ada tim atau layanan yang cocok.";

  const title = yearLabel ? `Peserta ${yearLabel}` : "Profiler";

  return (
    <section
      aria-labelledby="profiler-overview-title"
      className="mx-auto flex w-full max-w-6xl flex-col gap-8 p-4 sm:p-6 lg:p-8"
    >
      <header className="flex flex-col gap-5">
        {sortedYears.length > 0 && (
          <nav aria-label="Tahun data" className="flex flex-wrap gap-1.5">
            {sortedYears.map((year) => {
              const isActive = year.id === selectedYearId;
              return (
                <button
                  key={year.id}
                  type="button"
                  aria-current={isActive ? "true" : undefined}
                  onClick={() => onSelectYear(year.id)}
                  className={cn(
                    "min-h-[44px] min-w-16 rounded-lg px-3 font-mono text-label tabular-nums outline-none transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                    isActive
                      ? "bg-foreground font-semibold text-background"
                      : "text-fg2 hover:bg-muted hover:text-foreground",
                  )}
                >
                  {cleanYearLabel(year.label)}
                </button>
              );
            })}
            {!isReadOnly && (
              <button
                type="button"
                onClick={onAddYear}
                aria-label="Tambah tahun"
                title="Tambah tahun"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-dashed border-border text-fg3 outline-none transition-[background-color,color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:bg-muted hover:text-foreground active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                <Plus aria-hidden="true" className="size-4" />
              </button>
            )}
          </nav>
        )}

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex min-w-0 flex-col gap-1">
            <h1
              id="profiler-overview-title"
              className={`${pageTitleClass}`}
            >
              {title}
            </h1>
            {summary.folders > 0 && (
              <p className="text-label text-fg2 tabular-nums">
                {summary.peserta} peserta · {summary.teams} tim ·{" "}
                {summary.folders} folder
              </p>
            )}
          </div>
          {!isReadOnly && selectedYearId && (
            <Button
              type="button"
              size="lg"
              onClick={() => onAddFolder(selectedYearId)}
              className="min-h-[44px]"
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              Tim baru
            </Button>
          )}
        </div>

        {selectedYearId && (
          <label className="flex flex-wrap items-center gap-2 text-label">
            Status peserta
            <select
              className="min-h-[44px] rounded-md border bg-background px-3 any-pointer-coarse:text-[16px]"
              value={employment}
              onChange={(e) => setEmployment(e.target.value)}
            >
              <option value="active">Aktif</option>
              <option value="scheduled">Akan Resign</option>
              <option value="resigned">Resign</option>
              <option value="all">Semua</option>
            </select>
          </label>
        )}
        {archive && noPeople && (
          <p role="status">Tidak ada peserta dengan status ini.</p>
        )}
        {selectedYearId && allRows.length > 0 && (
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-fg2"
            />
            <Input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Cari nama, tim, atau layanan"
              placeholder="Cari nama, tim, atau layanan"
              className="h-12 rounded-lg bg-surface-elevated pl-11 text-body"
            />
          </div>
        )}
      </header>

      {years.length === 0 ? (
        <Empty className="min-h-56 border border-dashed border-border p-8">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CalendarDays aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>Belum ada arsip tahun</EmptyTitle>
            <EmptyDescription>
              Arsip tahun menampung tim dan folder peserta.
            </EmptyDescription>
          </EmptyHeader>
          {!isReadOnly && (
            <Button
              type="button"
              size="lg"
              onClick={onAddYear}
              className="min-h-[44px]"
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              Tambah tahun
            </Button>
          )}
        </Empty>
      ) : (
        <>
          {searchingPeople &&
            (people.status === "error" || personItems.length > 0) && (
              <section
                aria-labelledby="profiler-people-title"
                className="flex flex-col gap-3"
              >
                <h2
                  id="profiler-people-title"
                  className="font-outfit text-body font-semibold text-foreground"
                >
                  {people.status === "done"
                    ? `Peserta cocok (${personTotal})`
                    : "Peserta cocok"}
                </h2>
                {people.status === "error" ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <p
                      role="alert"
                      className="text-label text-destructive-text"
                    >
                      Pencarian nama gagal.
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      onClick={() => setRetryKey((key) => key + 1)}
                      className="min-h-[44px]"
                    >
                      Coba lagi
                    </Button>
                  </div>
                ) : (
                  <>
                    <ul className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-2">
                      {personItems.map((peserta) => (
                        <li key={peserta.id} className="flex">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenPeserta(peserta.batch_name, peserta.id)
                            }
                            className="flex min-h-14 w-full min-w-0 flex-col items-start gap-0.5 rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5 text-left outline-none transition-[background-color,border-color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:border-fg3/40 hover:bg-muted active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                          >
                            <span className="w-full truncate text-label font-semibold text-foreground">
                              {peserta.nama}
                            </span>
                            <span className="w-full truncate text-caption text-fg3">
                              {labelJabatan[peserta.jabatan ?? ""] ?? "Peserta"}{" "}
                              · {pathOf(peserta.batch_name)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {personTotal > personItems.length && (
                      <p role="status" className="text-caption text-fg3">
                        Menampilkan {personItems.length} dari {personTotal}.
                        Ketik nama lebih lengkap untuk mempersempit.
                      </p>
                    )}
                  </>
                )}
              </section>
            )}

          {/* Tetap terpasang selama mencari agar tidak memuat ulang saat kotak dikosongkan. */}
          <div hidden={needle.length > 0}>
            <GlobalBirthdaysWidget
              folders={folders}
              onOpenPeserta={onOpenPeserta}
            />
          </div>

          <div className="flex flex-col gap-2">
            <ProfilerTeamTable
              rows={rows}
              maxTotal={maxTotal}
              counts={counts}
              isReadOnly={isReadOnly}
              emptyMessage={emptyMessage}
              onSelectBatch={onSelectBatch}
              onAddFolder={onAddFolder}
              onRenameFolder={onRenameFolder}
              onDeleteFolder={onDeleteFolder}
              onDuplicateFolder={onDuplicateFolder}
            />
            {allRows.length > 0 && (
              <p className="text-caption text-fg3">
                {`Batang menunjukkan jumlah peserta dibanding tim terbesar (${maxTotal}).`}
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
