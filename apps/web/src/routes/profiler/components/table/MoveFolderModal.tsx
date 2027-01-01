import { apiErrorMessage } from "@/lib/api";
import React, { useId, useMemo, useState } from "react";
import { Check, FolderInput, Inbox, Loader2 } from "lucide-react";
import {
  getSidakOpenPeriod,
  type ProfilerFolder,
  type ProfilerYear,
} from "@trainers/types";
import { profilerApi } from "../../../../lib/profilerService";
import { notify } from "../../../../lib/toast";
import { Button } from "../../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "../../../../components/ui/empty";

import { moveStartOptions } from "./move-start";

/** Nilai "Berlaku mulai" untuk folder yang salah sejak awal. */
const ALL_PERIODS = "semua";
const KEEP_TEAM = "";
const SELECT_CLASS =
  "min-h-[44px] w-full rounded-md border bg-background px-3 text-label any-pointer-coarse:text-[16px]";

function rootId(folder: ProfilerFolder, folders: ProfilerFolder[]): string {
  const parent = folders.find((item) => item.id === folder.parent_id);
  return parent ? rootId(parent, folders) : folder.id;
}

interface MoveFolderModalProps {
  selectedIds: string[];
  currentBatch: string;
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  onClose: () => void;
  onMoved: (ids: string[], targetFolder: string) => void;
}

export const MoveFolderModal: React.FC<MoveFolderModalProps> = ({
  selectedIds,
  currentBatch,
  folders,
  years,
  onClose,
  onMoved,
}) => {
  const [targetFolder, setTargetFolder] = useState("");
  const [moving, setMoving] = useState(false);
  const fieldId = useId();
  const otherFolders = folders.filter((folder) => folder.name !== currentBatch);

  const startOptions = useMemo(() => moveStartOptions(), []);
  const open = getSidakOpenPeriod();
  const [startValue, setStartValue] = useState(`${open.year}-${open.month}`);
  const start = startOptions.find((option) => option.value === startValue);
  const startsLater =
    start !== undefined &&
    start.start.year * 12 + start.start.month > open.year * 12 + open.month;

  // Kolom Tim hanya ditanyakan bila pindah ke tim induk lain.
  const target = folders.find((folder) => folder.name === targetFolder);
  const source = folders.find((folder) => folder.name === currentBatch);
  const changesTeam =
    target !== undefined &&
    source !== undefined &&
    rootId(target, folders) !== rootId(source, folders);
  const teamNames = [
    ...new Set(folders.map((folder) => folder.tim).filter(Boolean)),
  ].sort() as string[];
  const [pickedTeam, setPickedTeam] = useState<string | null>(null);
  const team = pickedTeam ?? target?.tim ?? KEEP_TEAM;

  const pickFolder = (name: string) => {
    setTargetFolder(name);
    setPickedTeam(null);
  };

  const handleMove = async () => {
    if (!targetFolder) return;
    setMoving(true);
    try {
      await profilerApi.movePesertaToBatch({
        peserta_ids: selectedIds,
        target_batch_name: targetFolder,
        effective_from: start?.start ?? null,
        ...(changesTeam && team !== KEEP_TEAM ? { tim: team } : {}),
      });
      onMoved(selectedIds, targetFolder);
      onClose();
    } catch (err) {
      notify.error("Peserta belum dipindahkan. " + apiErrorMessage(err, "Coba lagi."));
    } finally {
      setMoving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg !flex h-[min(92dvh,52rem)] max-h-[calc(100dvh-2rem)] min-h-0 flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border px-5 py-5 sm:px-6">
          <DialogTitle className="flex items-center gap-2 text-h3">
            <FolderInput className="size-5 text-primary" aria-hidden="true" />
            Pindah folder
          </DialogTitle>
          <DialogDescription>
            {selectedIds.length} peserta terpilih. Pilih folder tujuan.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6">
          {otherFolders.length === 0 ? (
            <Empty className="border-0 py-10">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Inbox aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>Folder tujuan belum tersedia</EmptyTitle>
                <EmptyDescription>
                  Buat folder baru terlebih dahulu untuk memindahkan peserta.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className="grid gap-5">
              {years.map((year) => {
                const rootFolders = otherFolders.filter(
                  (folder) => folder.year_id === year.id && !folder.parent_id,
                );
                if (rootFolders.length === 0) return null;
                return (
                  <section key={year.id} className="grid gap-2">
                    <h3 className="px-1 text-caption font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                      {year.label}
                    </h3>
                    <div className="grid gap-2">
                      {rootFolders.map((folder) => {
                        const subFolders = otherFolders.filter(
                          (subFolder) => subFolder.parent_id === folder.id,
                        );
                        return (
                          <React.Fragment key={folder.id}>
                            <Button
                              type="button"
                              variant={
                                targetFolder === folder.name
                                  ? "default"
                                  : "outline"
                              }
                              aria-pressed={targetFolder === folder.name}
                              size="lg"
                              className="min-h-[44px] justify-between text-left"
                              onClick={() => pickFolder(folder.name)}
                            >
                              <span className="flex min-w-0 items-center gap-2 truncate">
                                <Inbox
                                  className="size-4 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{folder.name}</span>
                              </span>
                              {targetFolder === folder.name ? (
                                <Check aria-hidden="true" />
                              ) : null}
                            </Button>
                            {subFolders.map((subFolder) => (
                              <Button
                                key={subFolder.id}
                                type="button"
                                variant={
                                  targetFolder === subFolder.name
                                    ? "default"
                                    : "outline"
                                }
                                aria-pressed={targetFolder === subFolder.name}
                                size="lg"
                                className="ml-4 min-h-[44px] justify-between text-left"
                                onClick={() => pickFolder(subFolder.name)}
                              >
                                <span className="flex min-w-0 items-center gap-2 truncate">
                                  <Inbox
                                    className="size-3.5 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="truncate">
                                    {subFolder.name}
                                  </span>
                                </span>
                                {targetFolder === subFolder.name ? (
                                  <Check aria-hidden="true" />
                                ) : null}
                              </Button>
                            ))}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </div>

        {otherFolders.length > 0 ? (
          <div className="grid shrink-0 gap-3 border-t border-border px-5 py-4 sm:px-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <label htmlFor={`${fieldId}-start`} className="text-label">
                  Berlaku mulai
                </label>
                <select
                  id={`${fieldId}-start`}
                  aria-describedby={`${fieldId}-hint`}
                  className={SELECT_CLASS}
                  value={startValue}
                  onChange={(event) => setStartValue(event.target.value)}
                >
                  {startOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                  <option value={ALL_PERIODS}>
                    Salah folder, betulkan semua periode
                  </option>
                </select>
              </div>
              {changesTeam ? (
                <div className="grid gap-1.5">
                  <label htmlFor={`${fieldId}-team`} className="text-label">
                    Tim
                  </label>
                  <select
                    id={`${fieldId}-team`}
                    className={SELECT_CLASS}
                    value={team}
                    onChange={(event) => setPickedTeam(event.target.value)}
                  >
                    {teamNames.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                    <option value={KEEP_TEAM}>Tidak berubah</option>
                  </select>
                </div>
              ) : null}
            </div>
            <p id={`${fieldId}-hint`} className="text-caption text-fg2">
              {start
                ? `Temuan sebelum ${start.label} tetap dihitung ke tim lama.`
                : "Temuan dan KTP periode lama ikut pindah ke folder ini."}
              {startsLater
                ? " Folder di KTP dan akses leader berubah sekarang juga."
                : ""}
            </p>
          </div>
        ) : null}

        <DialogFooter className="mx-0 mb-0 shrink-0 px-5 sm:px-6">
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="min-h-[44px]"
            onClick={onClose}
          >
            Batal
          </Button>
          <Button
            type="button"
            size="lg"
            className="min-h-[44px]"
            onClick={handleMove}
            disabled={!targetFolder || moving}
          >
            {moving ? (
              <Loader2 className="animate-spin" aria-hidden="true" />
            ) : (
              <Check aria-hidden="true" />
            )}
            {moving ? "Memindahkan…" : "Konfirmasi pemindahan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
