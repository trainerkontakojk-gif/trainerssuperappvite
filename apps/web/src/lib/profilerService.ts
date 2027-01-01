import { profilerClient, unwrapResponse } from "./api";
import type {
  ProfilerYear,
  ProfilerFolder,
  ProfilerPeserta,
  ProfilerMoveStart,
  ProfilerNikCheckResult,
  ProfilerPesertaSearchResult,
  ProfilerTim,
  ProfilerUpcomingBirthday,
} from "@trainers/types";

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Foto gagal dibaca."));
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Foto gagal dibaca."));
    };
    reader.readAsDataURL(file);
  });
}

const yearQuery = (yearId?: string) =>
  yearId ? { query: { year_id: yearId } } : {};

export const profilerApi = {
  getYears: (): Promise<ProfilerYear[]> =>
    unwrapResponse(profilerClient.years.$get()) as Promise<ProfilerYear[]>,
  createYear: (year: number): Promise<ProfilerYear> =>
    unwrapResponse(profilerClient.years.$post({ json: { year } })) as Promise<ProfilerYear>,
  deleteYear: (id: string): Promise<void> =>
    unwrapResponse(profilerClient.years[":id"].$delete({ param: { id } })) as Promise<void>,

  getFolders: (): Promise<ProfilerFolder[]> =>
    unwrapResponse(profilerClient.folders.$get()) as Promise<ProfilerFolder[]>,
  createFolder: (data: {
    name: string;
    year_id?: string;
    parent_id?: string;
  }): Promise<ProfilerFolder> =>
    unwrapResponse(profilerClient.folders.$post({ json: data })) as Promise<ProfilerFolder>,
  renameFolder: (id: string, name: string): Promise<ProfilerFolder> =>
    unwrapResponse(
      profilerClient.folders[":id"].$put({ param: { id }, json: { name } }),
    ) as Promise<ProfilerFolder>,
  deleteFolder: (id: string): Promise<void> =>
    unwrapResponse(profilerClient.folders[":id"].$delete({ param: { id } })) as Promise<void>,

  /** `yearId` hanya untuk tahun selain tahun berjalan. */
  getFolderCounts: (yearId?: string): Promise<Record<string, number>> =>
    unwrapResponse(profilerClient.counts.$get(yearQuery(yearId))) as Promise<Record<string, number>>,

  getPeserta: (params?: {
    batch_name?: string;
    tim?: string;
    search?: string;
  }): Promise<{ items: ProfilerPeserta[]; total: number }> =>
    unwrapResponse(
      profilerClient.peserta.$get({ query: params ?? {} }),
    ) as Promise<{ items: ProfilerPeserta[]; total: number }>,
  /** Cari nama di semua folder satu tahun; hanya kolom ringkas, dipotong 20 baris. */
  searchPeserta: (
    q: string,
    yearId: string,
    employment = "active",
  ): Promise<ProfilerPesertaSearchResult> =>
    unwrapResponse(
      profilerClient.peserta.search.$get({
        query: {
          q,
          year_id: yearId,
          // Backend menampilkan yang masih bekerja bila status tidak dikirim.
          ...(employment === "active" ? {} : { employment }),
        },
      }),
    ) as Promise<ProfilerPesertaSearchResult>,
  /** Peserta lain di tahun itu dengan NIK OJK yang sama (peringatan di form Edit). */
  checkNik: (params: {
    nik: string;
    yearId: string;
    excludeId?: string;
  }): Promise<ProfilerNikCheckResult> =>
    unwrapResponse(
      profilerClient.peserta["nik-check"].$get({
        query: {
          nik: params.nik,
          year_id: params.yearId,
          ...(params.excludeId ? { exclude_id: params.excludeId } : {}),
        },
      }),
    ) as Promise<ProfilerNikCheckResult>,
  getPesertaById: (id: string): Promise<ProfilerPeserta> =>
    unwrapResponse(profilerClient.peserta[":id"].$get({ param: { id } })) as Promise<ProfilerPeserta>,
  /** `yearId` hanya untuk tahun selain tahun berjalan. */
  getPesertaByBatch: (
    batchName: string,
    yearId?: string,
  ): Promise<ProfilerPeserta[]> =>
    unwrapResponse(
      profilerClient.peserta.batch[":batchName"].$get({
        param: { batchName },
        ...yearQuery(yearId),
      }),
    ) as Promise<ProfilerPeserta[]>,
  createPeserta: (data: Partial<ProfilerPeserta>): Promise<ProfilerPeserta> =>
    unwrapResponse(profilerClient.peserta.$post({ json: data })) as Promise<ProfilerPeserta>,
  updatePeserta: (
    id: string,
    data: Partial<ProfilerPeserta>,
  ): Promise<ProfilerPeserta> =>
    unwrapResponse(
      profilerClient.peserta[":id"].$put({ param: { id }, json: data }),
    ) as Promise<ProfilerPeserta>,
  deletePeserta: (id: string): Promise<void> =>
    unwrapResponse(profilerClient.peserta[":id"].$delete({ param: { id } })) as Promise<void>,
  bulkCreatePeserta: (items: Partial<ProfilerPeserta>[]): Promise<ProfilerPeserta[]> =>
    unwrapResponse(profilerClient.peserta.bulk.$post({ json: { items } })) as Promise<ProfilerPeserta[]>,
  /** `effective_from: null` = salah folder, betulkan semua periode. */
  movePesertaToBatch: (data: {
    peserta_ids: string[];
    target_batch_name: string;
    effective_from: ProfilerMoveStart | null;
    tim?: string;
  }): Promise<{ moved: number }> =>
    unwrapResponse(
      profilerClient.peserta.move.$post({ json: data }),
    ) as Promise<{ moved: number }>,
  reorderPeserta: (peserta_ids: string[]): Promise<void> =>
    unwrapResponse(
      profilerClient.peserta.reorder.$put({ json: { peserta_ids } }),
    ) as Promise<void>,
  bulkReorderPeserta: (
    updates: { id: string; nomor_urut: number }[],
  ): Promise<void> =>
    unwrapResponse(
      profilerClient.peserta["bulk-reorder"].$post({ json: { updates } }),
    ) as Promise<void>,
  getUpcomingBirthdays: (limit = 5): Promise<ProfilerUpcomingBirthday[]> =>
    unwrapResponse(
      profilerClient.peserta["upcoming-birthdays"].$get({ query: { limit: String(limit) } }),
    ) as Promise<ProfilerUpcomingBirthday[]>,

  getTeams: (): Promise<ProfilerTim[]> =>
    unwrapResponse(profilerClient.teams.$get()) as Promise<ProfilerTim[]>,
  createTeam: (nama: string): Promise<ProfilerTim> =>
    unwrapResponse(profilerClient.teams.$post({ json: { nama } })) as Promise<ProfilerTim>,
  deleteTeam: (id: string): Promise<void> =>
    unwrapResponse(profilerClient.teams[":id"].$delete({ param: { id } })) as Promise<void>,

  // File Upload
  // The API validates and stores the photo; the browser never writes to Storage.
  uploadFoto: async (file: File, pesertaId: string): Promise<string> => {
    const image = await readFileAsDataUrl(file);
    const { url } = (await unwrapResponse(
      profilerClient.foto.$post({ json: { peserta_id: pesertaId, image } }),
    )) as { url: string };
    return url;
  },
};
