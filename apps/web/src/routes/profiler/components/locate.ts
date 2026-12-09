import type { ProfilerFolder, ProfilerYear } from "@trainers/types";

export interface FolderLocation {
  yearId: string | null;
  yearLabel: string | null;
  teamName: string | null;
  /** "Tim › Folder", atau nama folder saja bila folder itu sendiri tim. */
  folderPath: string;
}

/** Tahun dan tim tempat folder `batchName` berada. */
export function locateFolder(
  batchName: string,
  folders: ProfilerFolder[],
  years: ProfilerYear[],
): FolderLocation {
  const folder = folders.find((f) => f.name === batchName);
  const team = folder?.parent_id
    ? (folders.find((f) => f.id === folder.parent_id) ?? null)
    : null;
  const year = folder ? years.find((y) => y.id === folder.year_id) : undefined;
  return {
    yearId: folder?.year_id ?? null,
    yearLabel: year?.label ?? null,
    teamName: team?.name ?? null,
    folderPath: team ? `${team.name} › ${batchName}` : batchName,
  };
}
