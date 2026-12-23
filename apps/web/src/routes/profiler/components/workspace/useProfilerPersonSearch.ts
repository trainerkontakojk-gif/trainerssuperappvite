import { useEffect, useMemo, useState } from "react";
import type {
  ProfilerFolder,
  ProfilerPesertaSearchItem,
} from "@trainers/types";

import { profilerApi } from "../../../../lib/profilerService";

export const MIN_PERSON_QUERY = 2;
const DEBOUNCE_MS = 250;

export type PersonSearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; items: ProfilerPesertaSearchItem[]; total: number };

/**
 * Cari nama peserta di semua folder tahun aktif lewat backend
 * (`GET /profiler/peserta/search?q=&year_id=`). Backend membatasi hasil ke
 * scope pengguna dan hanya mengirim id, nama, jabatan, dan folder.
 *
 * `retryKey` dinaikkan pemanggil untuk mengulang pencarian yang gagal.
 */
export function useProfilerPersonSearch(
  query: string,
  selectedYearId: string | null,
  retryKey = 0,
  employment = "active",
): PersonSearchState {
  const term = query.trim();
  const [state, setState] = useState<PersonSearchState>({ status: "idle" });

  useEffect(() => {
    if (
      (term.length < MIN_PERSON_QUERY &&
        (term || !["resigned", "scheduled"].includes(employment))) ||
      !selectedYearId
    ) {
      setState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    const timer = window.setTimeout(() => {
      profilerApi
        .searchPeserta(term, selectedYearId, employment)
        .then(({ items, total }) => {
          if (!cancelled) setState({ status: "done", items, total });
        })
        .catch(() => {
          if (!cancelled) setState({ status: "error" });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, selectedYearId, retryKey, employment]);

  return state;
}

/** "Tim › Folder" untuk nama folder; folder tanpa induk ditulis apa adanya. */
export function useFolderPath(folders: ProfilerFolder[]) {
  return useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    const byName = new Map(folders.map((folder) => [folder.name, folder]));
    return (batchName: string): string => {
      const folder = byName.get(batchName);
      if (!folder) return batchName;
      const parent = folder.parent_id ? byId.get(folder.parent_id) : null;
      return parent ? `${parent.name} › ${folder.name}` : folder.name;
    };
  }, [folders]);
}
