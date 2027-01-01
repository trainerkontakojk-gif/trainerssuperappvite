/**
 * Profiler years and folders (batches): listing within the caller's data
 * scope, create/rename/delete/duplicate, and per-folder participant counts.
 */

import { supabaseAdmin } from "../lib/supabase";
import { fetchAllPages } from "../lib/supabase-pagination";
import { UserFacingError } from "../lib/user-facing-error";
import { invalidateSidakTemuanCaches } from "./sidak/agent-directory";
import { quotedInList } from "./postgrest-filters";
import { loadYearView } from "./profiler-year-view";
import type {
  ProfilerYear,
  ProfilerFolder,
  ProfilerPeserta,
} from "@trainers/types";

export async function getYears(
  accessibleIds?: string[] | null,
): Promise<ProfilerYear[]> {
  if (accessibleIds?.length === 0) return [];
  return (await loadYearView(accessibleIds)).years();
}

export async function createYear(year: number): Promise<ProfilerYear> {
  const label = `Tahun ${year}`;
  const { data, error } = await supabaseAdmin
    .from("profiler_years")
    .insert({ year, label })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

/** Folder atau tahun yang masih berisi peserta tidak boleh dihapus (keputusan Fajar 2026-12-09). */
export class FolderNotEmptyError extends UserFacingError {
  constructor(readonly pesertaCount: number, target: "folder" | "tahun") {
    super(
      `${target === "folder" ? "Folder" : "Tahun"} ini masih berisi ${pesertaCount} peserta. ` +
        "Pindahkan atau hapus pesertanya dulu, lalu hapus lagi.",
    );
    this.name = "FolderNotEmptyError";
  }
}

/**
 * Folder yang masih jadi tim lama seseorang tidak boleh dihapus: temuan dan KTP
 * tahun lalu dihitung ke folder itu (`profiler_team_history`).
 */
export class FolderInHistoryError extends UserFacingError {
  constructor(target: "folder" | "tahun") {
    super(
      target === "folder"
        ? "Folder ini tidak bisa dihapus karena masih dipakai riwayat perpindahan tim. Data periode dan tahun lama dihitung ke folder ini."
        : "Tahun ini tidak bisa dihapus karena foldernya masih dipakai riwayat perpindahan tim.",
    );
    this.name = "FolderInHistoryError";
  }
}

export class FolderNotFoundError extends UserFacingError {
  constructor() {
    super("Folder tidak ditemukan.");
    this.name = "FolderNotFoundError";
  }
}

type FolderNode = Pick<ProfilerFolder, "id" | "name" | "parent_id" | "year_id">;

async function getFolderTree(): Promise<FolderNode[]> {
  return fetchAllPages<FolderNode>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_folders")
        .select("id, name, parent_id, year_id")
        .order("id", { ascending: true })
        .range(from, to),
  });
}

/** Folder akar beserta semua turunannya (penghapusan ber-cascade lewat parent_id). */
function withDescendants(roots: FolderNode[], all: FolderNode[]): FolderNode[] {
  const found: FolderNode[] = [];
  const seen = new Set<string>();
  const queue = [...roots];
  while (queue.length > 0) {
    const folder = queue.shift()!;
    if (seen.has(folder.id)) continue;
    seen.add(folder.id);
    found.push(folder);
    queue.push(...all.filter((child) => child.parent_id === folder.id));
  }
  return found;
}

/**
 * `profiler_peserta.batch_name` ber-`ON DELETE CASCADE` ke folder, dan temuan QA
 * ber-cascade ke peserta; menghapus folder berisi peserta akan ikut menghapus
 * data itu, jadi ditolak di sini.
 */
async function assertDeletable(
  folders: FolderNode[],
  target: "folder" | "tahun",
): Promise<void> {
  if (folders.length === 0) return;
  const { count, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select("id", { count: "exact", head: true })
    .filter("batch_name", "in", quotedInList(folders.map((folder) => folder.name)));
  if (error) throw new Error(`Gagal menghitung peserta: ${error.message}`);
  if (count === null) throw new Error("Jumlah peserta tidak diketahui");
  if (count > 0) throw new FolderNotEmptyError(count, target);

  const { count: formerCount, error: historyError } = await supabaseAdmin
    .from("profiler_team_history")
    .select("id", { count: "exact", head: true })
    .in(
      "folder_id",
      folders.map((folder) => folder.id),
    );
  if (historyError || formerCount === null)
    throw new Error(`Gagal memeriksa riwayat tim: ${historyError?.message}`);
  if (formerCount > 0) throw new FolderInHistoryError(target);
}

export async function deleteYear(id: string): Promise<void> {
  const all = await getFolderTree();
  await assertDeletable(
    withDescendants(
      all.filter((folder) => folder.year_id === id),
      all,
    ),
    "tahun",
  );
  const { error } = await supabaseAdmin
    .from("profiler_years")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** Folders with the years that show them (`year_ids`); parents included. */
export async function getFolders(
  accessibleIds?: string[] | null,
): Promise<ProfilerFolder[]> {
  if (accessibleIds?.length === 0) return [];
  return (await loadYearView(accessibleIds)).folders();
}

export async function createFolder(params: {
  name: string;
  year_id?: string;
  parent_id?: string;
}): Promise<ProfilerFolder> {
  const { data, error } = await supabaseAdmin
    .from("profiler_folders")
    .insert({
      name: params.name,
      year_id: params.year_id ?? null,
      parent_id: params.parent_id ?? null,
    })
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function renameFolder(
  id: string,
  name: string,
): Promise<ProfilerFolder> {
  const { data: folder, error: fetchError } = await supabaseAdmin
    .from("profiler_folders")
    .select("name")
    .eq("id", id)
    .single();
  if (fetchError) throw new UserFacingError("Folder tidak ditemukan");

  const oldName = folder.name;

  const { data, error } = await supabaseAdmin
    .from("profiler_folders")
    .update({ name })
    .eq("id", id)
    .select()
    .single();
  if (error) throw new Error(error.message);

  // Sync batch_name on all peserta in this folder
  const { error: pesertaErr } = await supabaseAdmin
    .from("profiler_peserta")
    .update({ batch_name: name })
    .eq("batch_name", oldName);
  if (pesertaErr)
    console.error("Gagal update batch_name peserta:", pesertaErr.message);
  invalidateSidakTemuanCaches();

  return data;
}

export async function deleteFolder(id: string): Promise<void> {
  const all = await getFolderTree();
  const folder = all.find((f) => f.id === id);
  if (!folder) throw new FolderNotFoundError();
  await assertDeletable(withDescendants([folder], all), "folder");

  // Subfolder kosong ikut terhapus lewat `parent_id ON DELETE CASCADE`.
  const { error } = await supabaseAdmin
    .from("profiler_folders")
    .delete()
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function duplicateFolder(
  folderId: string,
  targetYearId: string,
): Promise<{
  folder: ProfilerFolder;
  participants: ProfilerPeserta[];
  skipped: number;
}> {
  const { data: source, error: fetchError } = await supabaseAdmin
    .from("profiler_folders")
    .select("*")
    .eq("id", folderId)
    .single();
  if (fetchError) throw new UserFacingError("Folder tidak ditemukan");

  // Handle name conflict in target year
  let newName = source.name;
  const { data: existing } = await supabaseAdmin
    .from("profiler_folders")
    .select("name")
    .eq("year_id", targetYearId)
    .eq("name", newName);

  if (existing && existing.length > 0) {
    newName = `${source.name} (Copy)`;
  }

  const { data: folder, error } = await supabaseAdmin
    .from("profiler_folders")
    .insert({ name: newName, year_id: targetYearId })
    .select()
    .single();
  if (error) throw new Error(error.message);

  const candidates = await fetchAllPages<any>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_peserta")
        .select("*,exits:profiler_resignations(status)")
        .eq("batch_name", source.name)
        .order("nomor_urut", { ascending: true })
        .order("nama", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
  });

  const participants = candidates.filter(
    (p) => !p.exits?.some((x: { status: string }) => x.status === "open"),
  );
  const newParticipants: ProfilerPeserta[] = [];
  if (participants.length > 0) {
    const rows = participants.map((p) => ({
      batch_name: newName,
      nomor_urut: p.nomor_urut,
      nama: p.nama,
      tim: p.tim,
      jabatan: p.jabatan,
      foto_url: p.foto_url,
      nik_ojk: p.nik_ojk,
      bergabung_date: p.bergabung_date,
      email_ojk: p.email_ojk,
      no_telepon: p.no_telepon,
      no_telepon_darurat: p.no_telepon_darurat,
      nama_kontak_darurat: p.nama_kontak_darurat,
      hubungan_kontak_darurat: p.hubungan_kontak_darurat,
      jenis_kelamin: p.jenis_kelamin,
      agama: p.agama,
      tgl_lahir: p.tgl_lahir,
      status_perkawinan: p.status_perkawinan,
      pendidikan: p.pendidikan,
      no_ktp: p.no_ktp,
      no_npwp: p.no_npwp,
      nomor_rekening: p.nomor_rekening,
      nama_bank: p.nama_bank,
      alamat_tinggal: p.alamat_tinggal,
      status_tempat_tinggal: p.status_tempat_tinggal,
      nama_lembaga: p.nama_lembaga,
      jurusan: p.jurusan,
      previous_company: p.previous_company,
      pengalaman_cc: p.pengalaman_cc,
      catatan_tambahan: p.catatan_tambahan,
      keterangan: p.keterangan,
    }));
    const { data: inserted, error: insErr } = await supabaseAdmin
      .from("profiler_peserta")
      .insert(rows)
      .select();
    if (insErr)
      throw new UserFacingError(
        "Folder dibuat, tetapi penyalinan peserta gagal.",
      );
    if (inserted) {
      newParticipants.push(...inserted);
    }
  }
  invalidateSidakTemuanCaches();

  return {
    folder,
    participants: newParticipants,
    skipped: candidates.length - participants.length,
  };
}

/** Working participants per folder in one year, the running one by default. */
export async function getFolderCounts(
  accessibleIds?: string[] | null,
  yearId?: string,
): Promise<Record<string, number>> {
  if (accessibleIds?.length === 0) return {};
  return (await loadYearView(accessibleIds)).counts(yearId);
}
