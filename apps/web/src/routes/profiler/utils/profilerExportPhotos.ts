import type { ProfilerPeserta } from "@trainers/types";
import { profilerApi } from "../../../lib/profilerService";

/**
 * Exports can start long after the list was loaded. Refresh photos in batches.
 * `yearId`: the archived year the rows come from, if any.
 */
export async function refreshProfilerExportPhotos(rows: ProfilerPeserta[], yearId?: string): Promise<ProfilerPeserta[]> {
  const batches = new Set(rows.filter((row) => row.foto_url).map((row) => row.batch_name));
  if (batches.size === 0) return rows;
  const refreshed = await Promise.all([...batches].map((batch) => profilerApi.getPesertaByBatch(batch, yearId)));
  const urls = new Map(refreshed.flat().map((row) => [row.id, row.foto_url]));
  return rows.map((row) => ({ ...row, foto_url: urls.get(row.id) ?? null }));
}
