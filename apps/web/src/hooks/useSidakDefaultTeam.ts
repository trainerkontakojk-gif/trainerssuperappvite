/**
 * Tim bawaan untuk kunjungan tanpa `tim`. Dipilih SEBELUM halaman memuat data,
 * supaya data dimuat sekali.
 * Detail: docs/catatan-teknis/sidak.md#tim-bawaan
 */

import { useEffect, useState } from "react";
import { useApi } from "./useApi";
import type { SidakScope } from "./useSidakScope";
import { DEFAULT_SERVICE_FOLDER_MAP } from "../lib/scoring";
import {
  findPrimarySidakFolderByName,
  type SidakFolderOption,
} from "../lib/sidak-folder-options";

/** `true` bila halaman boleh memuat data dengan cakupan tim sekarang. */
export function useSidakDefaultTeam(
  scope: SidakScope,
  setScope: (patch: Partial<SidakScope>) => void,
): boolean {
  const unresolved = scope.tim === null;
  const { data: folders, error } = useApi<SidakFolderOption[]>(
    unresolved ? "/sidak/folders" : null,
    { reuseRecent: true },
  );
  const [resolvedService, setResolvedService] = useState<string | null>(null);

  useEffect(() => {
    if (!unresolved) return;
    if (error) {
      setResolvedService(scope.layanan);
      return;
    }
    if (!folders) return;
    const match = findPrimarySidakFolderByName(
      folders,
      DEFAULT_SERVICE_FOLDER_MAP[scope.layanan],
    );
    if (match) setScope({ tim: match.id });
    else setResolvedService(scope.layanan);
  }, [unresolved, folders, error, scope.layanan, setScope]);

  return !unresolved || resolvedService === scope.layanan;
}
