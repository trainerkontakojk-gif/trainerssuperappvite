import type { ProfilerFolder } from "@trainers/types";
import { ChevronRight } from "lucide-react";

import { RowMenu } from "./ProfilerLibraryNav";

export interface TeamRow {
  team: ProfilerFolder;
  /** Folder yang tampil (sudah tersaring kata kunci). */
  batches: ProfilerFolder[];
  /** Tim tanpa subfolder dibuka langsung sebagai folder. */
  isSolo: boolean;
  total: number;
}

interface ProfilerTeamTableProps {
  rows: TeamRow[];
  /** Total peserta tim terbesar di tahun ini, dasar panjang batang. */
  maxTotal: number;
  counts: Record<string, number>;
  isReadOnly: boolean;
  emptyMessage: string;
  onSelectBatch: (name: string) => void;
  onAddFolder: (yearId: string, parentId?: string) => void;
  onRenameFolder: (folder: ProfilerFolder) => void;
  onDeleteFolder: (folder: ProfilerFolder) => void;
  onDuplicateFolder: (folder: ProfilerFolder) => void;
}

const ROW_GRID =
  "grid grid-cols-[minmax(0,15rem)_minmax(0,1fr)_7rem_2.75rem] items-center gap-x-4 @max-[760px]:grid-cols-[minmax(0,1fr)_6rem_2.75rem] @max-[760px]:gap-y-2";

/** Beranda: satu baris per tim — nama, folder, jumlah peserta, menu aksi. */
export default function ProfilerTeamTable({
  rows,
  maxTotal,
  counts,
  isReadOnly,
  emptyMessage,
  onSelectBatch,
  onAddFolder,
  onRenameFolder,
  onDeleteFolder,
  onDuplicateFolder,
}: ProfilerTeamTableProps) {
  return (
    <div className="@container overflow-hidden rounded-xl border border-border bg-surface-elevated">
      <div
        aria-hidden="true"
        className={`${ROW_GRID} border-b border-border px-4 py-2.5 text-caption font-medium text-fg3 @max-[760px]:hidden`}
      >
        <span>Tim</span>
        <span>Folder</span>
        <span className="text-right">Peserta</span>
        <span />
      </div>

      <nav aria-label="Daftar tim dan folder">
        {rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-label text-fg3">
            {emptyMessage}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map(({ team, batches, isSolo, total }) => {
              const width =
                maxTotal > 0 ? Math.round((total / maxTotal) * 100) : 0;
              return (
                <li key={team.id} className={`${ROW_GRID} min-h-14 px-4 py-2`}>
                  {isSolo ? (
                    <button
                      type="button"
                      onClick={() => onSelectBatch(team.name)}
                      className="-mx-2 flex min-h-[44px] @max-[760px]:col-start-1 @max-[760px]:row-start-1 min-w-0 items-center gap-1 justify-self-start rounded-md px-2 text-left outline-none transition-[background-color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:bg-muted active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="truncate font-semibold text-foreground">
                        {team.name}
                      </span>
                      <ChevronRight
                        aria-hidden="true"
                        className="size-4 shrink-0 text-fg3"
                      />
                    </button>
                  ) : (
                    <span className="min-w-0 truncate font-semibold text-foreground @max-[760px]:col-start-1 @max-[760px]:row-start-1">
                      {team.name}
                    </span>
                  )}

                  <div className="min-w-0 @max-[760px]:col-span-3 @max-[760px]:row-start-2">
                    {isSolo ? (
                      <span className="text-label text-fg3">Tanpa subfolder</span>
                    ) : (
                      <div
                        role="group"
                        aria-label={`Folder ${team.name}`}
                        className="flex flex-wrap gap-1.5"
                      >
                        {batches.map((batch) => (
                            <button
                              key={batch.id}
                              type="button"
                              onClick={() => onSelectBatch(batch.name)}
                              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-border bg-surface px-3 text-label text-foreground outline-none transition-[background-color,border-color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:border-fg3/40 hover:bg-muted active:scale-[0.97] motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                              <span className="max-w-[16rem] truncate">
                                {batch.name}
                              </span>
                              <span className="font-mono text-caption tabular-nums text-fg3">
                                {counts[batch.name] ?? 0}
                              </span>
                            </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1.5 @max-[760px]:col-start-2 @max-[760px]:row-start-1">
                    <span className="font-mono text-label tabular-nums text-foreground">
                      {total}
                      <span className="sr-only"> peserta</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-1 w-full overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="block h-full rounded-full bg-module-profiler"
                        style={{ width: `${width}%` }}
                      />
                    </span>
                  </div>

                  <div className="flex justify-end @max-[760px]:col-start-3 @max-[760px]:row-start-1">
                    {!isReadOnly && (
                      <RowMenu
                        name={team.name}
                        onAddBatch={() => onAddFolder(team.year_id!, team.id)}
                        onDuplicate={() => onDuplicateFolder(team)}
                        onRename={() => onRenameFolder(team)}
                        onDelete={() => onDeleteFolder(team)}
                      />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </nav>
    </div>
  );
}
