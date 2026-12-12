import { useEffect, useMemo, useRef } from "react";
import { FolderCog, LayoutGrid } from "lucide-react";
import type { ProfilerFolder } from "@trainers/types";
import { cn } from "@/lib/utils";

import { Button } from "@/components/ui/button";

interface ProfilerTeamSwitcherProps {
  folders: ProfilerFolder[];
  counts: Record<string, number>;
  selectedYearId: string | null;
  activeBatch: string;
  isReadOnly: boolean;
  onSelectBatch: (name: string) => void;
  onShowOverview: () => void;
  onManage: () => void;
}

const FOCUS =
  "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
// Strip tim bisa digeser (overflow memotong ring luar), jadi cincin fokusnya di dalam.
const FOCUS_INSET =
  "outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50";

/**
 * Pindah tim dan folder tanpa membuka pohon: satu baris tombol tim, dan di
 * bawahnya chip folder milik tim aktif. Mengganti tim membuka folder
 * pertamanya (atau tim itu sendiri bila tanpa subfolder), jadi setiap tim
 * selalu bisa dibuka dalam satu klik.
 *
 * Ini navigasi URL (`?batch=`), bukan panel tab, sehingga memakai `nav` dengan
 * `aria-current`, bukan pola ARIA tablist.
 */
export default function ProfilerTeamSwitcher({
  folders,
  counts,
  selectedYearId,
  activeBatch,
  isReadOnly,
  onSelectBatch,
  onShowOverview,
  onManage,
}: ProfilerTeamSwitcherProps) {
  const teams = useMemo(() => {
    if (!selectedYearId) return [];
    return folders
      .filter(
        (folder) => folder.year_id === selectedYearId && !folder.parent_id,
      )
      .map((team) => {
        const batches = folders.filter(
          (folder) => folder.parent_id === team.id,
        );
        const names =
          batches.length > 0 ? batches.map((b) => b.name) : [team.name];
        return {
          team,
          batches,
          opens: names[0] ?? team.name,
          count: names.reduce((sum, name) => sum + (counts[name] ?? 0), 0),
        };
      });
  }, [folders, counts, selectedYearId]);

  const active = teams.find(
    ({ team, batches }) =>
      team.name === activeBatch || batches.some((b) => b.name === activeBatch),
  );

  // Strip bisa digeser di layar sempit; tim aktif dibawa ke dalam pandangan
  // tanpa menggeser halaman.
  const navRef = useRef<HTMLElement | null>(null);
  const activeRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const strip = navRef.current;
    const tab = activeRef.current;
    if (!strip || !tab) return;
    const stripBox = strip.getBoundingClientRect();
    const tabBox = tab.getBoundingClientRect();
    if (tabBox.left < stripBox.left) {
      strip.scrollBy({ left: tabBox.left - stripBox.left });
    } else if (tabBox.right > stripBox.right) {
      strip.scrollBy({ left: tabBox.right - stripBox.right });
    }
  }, [active?.team.id]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          onClick={onShowOverview}
          className="min-h-[44px] shrink-0 px-3"
        >
          <LayoutGrid data-icon="inline-start" aria-hidden="true" />
          <span className="max-sm:sr-only">Ringkasan tahun</span>
        </Button>
        <nav
          ref={navRef}
          aria-label="Pilih tim"
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto overscroll-x-contain border-b border-border"
        >
          {teams.map(({ team, opens, count }) => {
            const isActive = team.id === active?.team.id;
            return (
              <button
                key={team.id}
                ref={isActive ? activeRef : undefined}
                type="button"
                aria-current={isActive ? "true" : undefined}
                onClick={() => onSelectBatch(opens)}
                className={cn(
                  "relative inline-flex min-h-[44px] shrink-0 items-center gap-2 px-3.5 text-label whitespace-nowrap motion-safe:transition-colors",
                  FOCUS_INSET,
                  isActive
                    ? "font-semibold text-foreground after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-module-profiler after:content-['']"
                    : "font-medium text-fg2 hover:text-foreground",
                )}
              >
                {team.name}
                <span
                  className={cn(
                    "min-w-6 rounded-full px-1.5 text-center font-mono text-caption leading-5 tabular-nums",
                    isActive
                      ? "bg-module-profiler-bg text-module-profiler"
                      : "bg-surface-sunken text-fg2",
                  )}
                >
                  {count}
                  <span className="sr-only"> peserta</span>
                </span>
              </button>
            );
          })}
        </nav>
        {!isReadOnly && (
          <Button
            type="button"
            variant="outline"
            onClick={onManage}
            className="min-h-[44px] shrink-0 px-3"
          >
            <FolderCog data-icon="inline-start" aria-hidden="true" />
            <span className="max-sm:sr-only">Kelola folder</span>
          </Button>
        )}
      </div>

      {active && active.batches.length > 0 && (
        <div
          role="group"
          aria-label={`Folder ${active.team.name}`}
          className="flex flex-wrap items-center gap-2"
        >
          {active.batches.map((batch) => {
            const isActive = batch.name === activeBatch;
            return (
              <button
                key={batch.id}
                type="button"
                aria-current={isActive ? "true" : undefined}
                onClick={() => onSelectBatch(batch.name)}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3.5 text-label font-medium motion-safe:transition-colors min-h-9 any-pointer-coarse:min-h-[44px]",
                  FOCUS,
                  isActive
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-surface-elevated text-foreground hover:border-fg3",
                )}
              >
                {batch.name}
                <span className="font-mono text-caption tabular-nums opacity-80">
                  {counts[batch.name] ?? 0}
                  <span className="sr-only"> peserta</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
