import { historyFields, withEmployment, type History } from "./employment";
import { supabaseAdmin } from "../lib/supabase";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllPages } from "../lib/supabase-pagination";
import { UserFacingError } from "../lib/user-facing-error";
import { normalizeRole, wibToday } from "@trainers/types";
import {
  getLinkedPesertaId,
  resolveDataScope,
  scopePesertaIds,
} from "./access/scope";
import {
  canonicalProfilerPhotoUrl,
  removeUnusedProfilerPhoto,
  validateProfilerPhotoUrl,
} from "./profiler-photo-storage";
import { quotedInList } from "./postgrest-filters";
import { loadYearView } from "./profiler-year-view";
import { invalidateSidakTemuanCaches } from "./sidak/agent-directory";
import type {
  AgentKtpSelf,
  ProfilerPeserta,
  ProfilerNikCheckResult,
  ProfilerMoveStart,
  ProfilerNikDuplicate,
  ProfilerPesertaSearchResult,
  ProfilerUpcomingBirthday,
} from "@trainers/types";

export * from "./profiler-folder-service";
export * from "./profiler-team-service";

export async function getAccessiblePesertaIds(
  userId: string,
  role: string,
): Promise<string[] | null> {
  return scopePesertaIds(
    await resolveDataScope({ id: userId, role: normalizeRole(role) }, "ktp"),
  );
}

export async function getPeserta(
  params: {
    batch_name?: string;
    tim?: string;
    search?: string;
    limit?: number;
    offset?: number;
  },
  accessibleIds?: string[] | null,
): Promise<{ data: ProfilerPeserta[]; total: number }> {
  let query = supabaseAdmin
    .from("profiler_peserta")
    .select("*, departed:profiler_resignations()", { count: "exact" })
    .eq("departed.status", "open")
    .lt("departed.last_working_date", wibToday())
    .is("departed", null);

  if (accessibleIds !== null && accessibleIds !== undefined) {
    if (accessibleIds.length === 0) return { data: [], total: 0 };
    query = query.in("id", accessibleIds);
  }

  if (params.batch_name) query = query.eq("batch_name", params.batch_name);
  if (params.tim) query = query.eq("tim", params.tim);
  if (params.search) query = query.ilike("nama", `%${params.search}%`);

  query = query.order("nomor_urut").order("nama");

  if (params.limit) {
    const from = params.offset ?? 0;
    query = query.range(from, from + params.limit - 1);
  }

  const { data, count, error } = await query;
  if (error) throw new Error(error.message);
  return { data: data ?? [], total: count ?? 0 };
}

/** `%`, `_`, dan `\\` bukan karakter pencarian di `ilike`. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

export const PESERTA_SEARCH_LIMIT = 20;

/**
 * Cari nama peserta di semua folder satu tahun, untuk kotak cari workspace.
 * Hanya kolom yang dipakai daftar hasil yang dibaca (tanpa data pribadi), dan
 * `accessibleIds` (scope leader) membatasi siapa yang boleh muncul.
 */
export async function searchPeserta(
  params: { q: string; yearId: string; employment?: string },
  accessibleIds?: string[] | null,
): Promise<ProfilerPesertaSearchResult> {
  if (accessibleIds?.length === 0) return { items: [], total: 0 };

  const [view, people] = await Promise.all([
    loadYearView(accessibleIds),
    fetchAllPages<{ id: string; nama: string; jabatan: string | null }>({
      build: ({ from, to }) => {
        const query = supabaseAdmin
          .from("profiler_peserta")
          .select("id, nama, jabatan")
          .order("nama")
          .order("id")
          .range(from, to);
        return params.q
          ? query.ilike("nama", `%${escapeLike(params.q)}%`)
          : query;
      },
    }),
  ]);
  const members = new Map(
    view.members(params.yearId).map((member) => [member.id, member]),
  );
  // Tanpa pilihan status, hanya peserta yang masih bekerja.
  const wanted = params.employment ?? "active";
  const matches = people.flatMap(({ id, nama, jabatan }) => {
    const member = members.get(id);
    if (!member) return [];
    const { status } = member.employment;
    const shown =
      wanted === "all" ||
      (wanted === "active" ? status !== "resigned" : status === wanted);
    return shown
      ? [{ id, nama, jabatan: jabatan ?? "", batch_name: member.batch_name }]
      : [];
  });
  return {
    items: params.q ? matches.slice(0, PESERTA_SEARCH_LIMIT) : matches,
    total: matches.length,
  };
}

const NIK_CHECK_LIMIT = 5;

/**
 * Peserta lain di folder tahun `yearId` yang memakai NIK OJK yang sama.
 * Hanya tahun itu: salinan folder lama di tahun lain wajar memuat NIK sama.
 */
export async function findNikDuplicates(
  params: { nik: string; yearId: string; excludeId?: string },
  accessibleIds?: string[] | null,
): Promise<ProfilerNikCheckResult> {
  if (accessibleIds?.length === 0) return { matches: [] };

  const [view, { data, error }] = await Promise.all([
    loadYearView(accessibleIds),
    supabaseAdmin
      .from("profiler_peserta")
      .select("id, nama")
      .eq("nik_ojk", params.nik)
      .order("nama")
      .order("id"),
  ]);
  if (error) throw new Error(error.message);
  const members = new Map(
    view.members(params.yearId).map((member) => [member.id, member]),
  );
  const matches = (data ?? []).flatMap(({ id, nama }): ProfilerNikDuplicate[] => {
    const member = members.get(id);
    return member && id !== params.excludeId
      ? [{ id, nama, batch_name: member.batch_name }]
      : [];
  });
  return { matches: matches.slice(0, NIK_CHECK_LIMIT) };
}

export async function getUpcomingBirthdays(
  limit = 5,
  accessibleIds?: string[] | null,
): Promise<ProfilerUpcomingBirthday[]> {
  const rows = await fetchAllPages<{
    id: string;
    nama: string;
    tgl_lahir: string | null;
    batch_name: string;
  }>({
    build: ({ from, to }) => {
      let q = supabaseAdmin
        .from("profiler_peserta")
        .select(
          "id, nama, tgl_lahir, batch_name, departed:profiler_resignations()",
        )
        .eq("departed.status", "open")
        .lt("departed.last_working_date", wibToday())
        .is("departed", null)
        .not("tgl_lahir", "is", null)
        .order("batch_name")
        .order("nama")
        .order("id", { ascending: true })
        .range(from, to);

      if (accessibleIds !== null && accessibleIds !== undefined) {
        if (accessibleIds.length === 0) {
          return Promise.resolve({ data: [], error: null });
        }
        q = q.in("id", accessibleIds);
      }

      return q;
    },
  });

  // "Hari ini" dalam WIB, dan tanggal lahir dibaca sebagai teks: jam server
  // (UTC di produksi) tidak boleh menggeser hitungan hari.
  const [ty, tm, td] = wibToday().split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const todayMs = Date.UTC(ty, tm - 1, td);

  const enriched = rows
    .filter((r) => r.tgl_lahir)
    .map((r) => {
      const [by, bm, bd] = r.tgl_lahir!.slice(0, 10).split("-").map(Number) as [
        number,
        number,
        number,
      ];
      // 29 Feb di tahun bukan kabisat jatuh ke 1 Mar (overflow Date.UTC).
      let next = Date.UTC(ty, bm - 1, bd);
      if (next < todayMs) next = Date.UTC(ty + 1, bm - 1, bd);
      const daysUntil = Math.round((next - todayMs) / 86400000);
      const age = new Date(next).getUTCFullYear() - by;
      return {
        id: r.id,
        nama: r.nama || "Unknown",
        tgl_lahir: r.tgl_lahir!,
        batch_name: r.batch_name,
        daysUntil,
        age,
      };
    });

  return enriched.sort((a, b) => a.daysUntil - b.daysUntil).slice(0, limit);
}

export type ProfilerPesertaOption = Pick<
  ProfilerPeserta,
  "id" | "nama" | "tim" | "batch_name"
>;

export function escapePesertaSearchLiteral(input: string): string {
  return input.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export async function searchPesertaOptions(
  search: string,
  accessibleIds?: string[] | null,
  client: SupabaseClient = supabaseAdmin,
): Promise<ProfilerPesertaOption[]> {
  const trimmed = (search ?? "").trim();
  if (trimmed.length < 2 || trimmed.length > 100) {
    throw new UserFacingError("Pencarian minimal 2 dan maksimal 100 karakter");
  }
  if (
    accessibleIds !== null &&
    accessibleIds !== undefined &&
    accessibleIds.length === 0
  ) {
    return [];
  }
  const escaped = escapePesertaSearchLiteral(trimmed);
  let query = client
    .from("profiler_peserta")
    .select("id, nama, tim, batch_name")
    .ilike("nama", `%${escaped}%`)
    .order("nama", { ascending: true })
    .order("id", { ascending: true })
    .limit(20);
  if (accessibleIds !== null && accessibleIds !== undefined) {
    query = query.in("id", accessibleIds);
  }
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as ProfilerPesertaOption[];
}

/** The participant row linked to this account (1:1 `akun_id`), all fields. */
export async function getOwnPeserta(userId: string): Promise<AgentKtpSelf> {
  const pesertaId = await getLinkedPesertaId(userId);
  if (!pesertaId) return { linked: false, peserta: null };
  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select("*")
    .eq("id", pesertaId)
    .eq("akun_id", userId)
    .maybeSingle();
  if (error) throw new UserFacingError("Profil peserta tidak dapat dimuat");
  return data
    ? { linked: true, peserta: data }
    : { linked: false, peserta: null };
}

export async function getPesertaById(
  id: string,
  accessibleIds?: string[] | null,
): Promise<ProfilerPeserta> {
  if (
    accessibleIds !== null &&
    accessibleIds !== undefined &&
    !accessibleIds.includes(id)
  ) {
    throw new UserFacingError("Peserta tidak ditemukan");
  }

  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select(`*,${historyFields}`)
    .eq("id", id)
    .single();
  if (error) throw new UserFacingError("Peserta tidak ditemukan");
  return withEmployment(data as ProfilerPeserta & History);
}

/** Isi satu folder di satu tahun KTP (tahun berjalan bila tidak disebut). */
export async function getPesertaByBatch(
  batchName: string,
  accessibleIds?: string[] | null,
  yearId?: string,
): Promise<ProfilerPeserta[]> {
  if (accessibleIds?.length === 0) return [];
  const view = await loadYearView(accessibleIds);
  const members = new Map(
    view
      .members(yearId)
      .filter((member) => member.batch_name === batchName)
      .map((member) => [member.id, member]),
  );
  if (members.size === 0) return [];
  // Yang sudah pindah kini tersimpan di folder lain.
  const storedIn = [
    ...new Set([...members.values()].map((member) => member.current_batch_name)),
  ];
  const rows = await fetchAllPages<ProfilerPeserta>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_peserta")
        .select("*")
        .filter("batch_name", "in", quotedInList(storedIn))
        .order("nomor_urut")
        .order("nama")
        .order("id", { ascending: true })
        .range(from, to),
  });
  return rows.flatMap((row) => {
    const member = members.get(row.id);
    return member
      ? [
          {
            ...row,
            batch_name: member.batch_name,
            tim: member.tim ?? row.tim,
            employment: member.employment,
          },
        ]
      : [];
  });
}

function cleanEmptyStrings(obj: any) {
  const cleaned: any = {};
  for (const [key, val] of Object.entries(obj)) {
    cleaned[key] = val === "" ? null : val;
  }
  return cleaned;
}

export async function createPeserta(
  peserta: Partial<ProfilerPeserta>,
  actorId: string,
): Promise<ProfilerPeserta> {
  const cleaned = cleanEmptyStrings(peserta);
  const fotoUrl = await validateProfilerPhotoUrl(cleaned.foto_url, { actorId });
  try {
    return await insertPeserta(cleaned, fotoUrl);
  } catch (error) {
    // Foto diunggah sebelum baris peserta ada.
    await removeUnusedProfilerPhoto(fotoUrl);
    throw error;
  }
}

async function insertPeserta(
  cleaned: any,
  fotoUrl: string | null,
): Promise<ProfilerPeserta> {
  if (cleaned.batch_name && cleaned.nama) {
    const { data: existing, error: existingError } = await supabaseAdmin
      .from("profiler_peserta")
      .select("id")
      .eq("batch_name", cleaned.batch_name)
      .eq("nama", cleaned.nama)
      .limit(1)
      .maybeSingle();

    if (existingError) throw new Error(existingError.message);
    if (existing) {
      throw new UserFacingError(
        `Peserta dengan nama "${cleaned.nama}" sudah terdaftar di batch "${cleaned.batch_name}"`,
      );
    }
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("profiler_peserta")
      .insert({
        batch_name: cleaned.batch_name,
        nomor_urut: cleaned.nomor_urut ?? 0,
        nama: cleaned.nama,
        tim: cleaned.tim,
        jabatan: cleaned.jabatan,
        foto_url: fotoUrl,
        photo_frame: cleaned.photo_frame ?? null,
        nik_ojk: cleaned.nik_ojk ?? null,
        bergabung_date: cleaned.bergabung_date ?? null,
        email_ojk: cleaned.email_ojk ?? null,
        no_telepon: cleaned.no_telepon ?? null,
        no_telepon_darurat: cleaned.no_telepon_darurat ?? null,
        nama_kontak_darurat: cleaned.nama_kontak_darurat ?? null,
        hubungan_kontak_darurat: cleaned.hubungan_kontak_darurat ?? null,
        jenis_kelamin: cleaned.jenis_kelamin ?? null,
        agama: cleaned.agama ?? null,
        tgl_lahir: cleaned.tgl_lahir ?? null,
        status_perkawinan: cleaned.status_perkawinan ?? null,
        pendidikan: cleaned.pendidikan ?? null,
        no_ktp: cleaned.no_ktp ?? null,
        no_npwp: cleaned.no_npwp ?? null,
        nomor_rekening: cleaned.nomor_rekening ?? null,
        nama_bank: cleaned.nama_bank ?? null,
        alamat_tinggal: cleaned.alamat_tinggal ?? null,
        status_tempat_tinggal: cleaned.status_tempat_tinggal ?? null,
        nama_lembaga: cleaned.nama_lembaga ?? null,
        jurusan: cleaned.jurusan ?? null,
        previous_company: cleaned.previous_company ?? null,
        pengalaman_cc: cleaned.pengalaman_cc ?? null,
        catatan_tambahan: cleaned.catatan_tambahan ?? null,
        keterangan: cleaned.keterangan ?? null,
      })
      .select()
      .single();
    if (error) throw error;
    invalidateSidakTemuanCaches();
    return data;
  } catch (error: any) {
    if (error.code === "23505") {
      throw new UserFacingError(
        `Peserta dengan nama "${cleaned.nama}" sudah terdaftar di batch "${cleaned.batch_name}"`,
        { cause: error },
      );
    }
    throw new Error(error.message || String(error), { cause: error });
  }
}

export async function updatePeserta(
  id: string,
  updates: Partial<ProfilerPeserta>,
  actorId: string,
): Promise<ProfilerPeserta> {
  // Identity and account-link columns are never editable through the KTP
  // form; the account link changes only through the admin user endpoints.
  const {
    employment: _employment,
    id: _id,
    akun_id: _akunId,
    trainer_id: _trainerId,
    created_at: _createdAt,
    ...editable
  } = (updates ?? {}) as Partial<ProfilerPeserta> & { created_at?: unknown };
  const cleaned = cleanEmptyStrings(editable);
  let previousPhoto: string | null | undefined;
  if ("foto_url" in cleaned) {
    previousPhoto = (await getPesertaById(id)).foto_url;
    cleaned.foto_url = await validateProfilerPhotoUrl(cleaned.foto_url, {
      actorId,
      participantId: id,
      currentPhoto: async () => previousPhoto,
    });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from("profiler_peserta")
      .update(cleaned)
      .eq("id", id)
      .select(`*,${historyFields}`)
      .single();
    if (error) throw error;
    invalidateSidakTemuanCaches();
    if ("foto_url" in cleaned) await removeUnusedProfilerPhoto(previousPhoto);
    return withEmployment(data as ProfilerPeserta & History);
  } catch (error: any) {
    await removeUnusedProfilerPhoto(cleaned.foto_url);
    if (error.code === "23505") {
      let nama = updates.nama;
      let batchName = updates.batch_name;
      if (!nama || !batchName) {
        const existing = await getPesertaById(id).catch(() => null);
        nama = nama || existing?.nama || "";
        batchName = batchName || existing?.batch_name || "";
      }
      throw new UserFacingError(
        `Peserta dengan nama "${nama}" sudah terdaftar di batch "${batchName}"`,
        { cause: error },
      );
    }
    throw new Error(error.message || String(error), { cause: error });
  }
}

/** `photoRemoved: false` = peserta terhapus, tetapi file fotonya mungkin tertinggal. */
export async function deletePeserta(
  id: string,
): Promise<{ photoRemoved: boolean }> {
  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .delete()
    .eq("id", id)
    .select("foto_url")
    .maybeSingle();
  if (error)
    throw new UserFacingError(
      "Peserta tidak dapat dihapus. Pertahankan riwayat QA dan gunakan Tandai Resign.",
    );
  invalidateSidakTemuanCaches();
  return { photoRemoved: await removeUnusedProfilerPhoto(data?.foto_url) };
}

export async function bulkCreatePeserta(
  items: Partial<ProfilerPeserta>[],
): Promise<ProfilerPeserta[]> {
  if (items.length === 0) {
    throw new UserFacingError("Tidak ada data peserta untuk diimpor");
  }

  const batchNames = Array.from(
    new Set(items.map((item) => item.batch_name).filter(Boolean) as string[]),
  );

  const existingNamesByBatch: Record<string, Set<string>> = {};
  if (batchNames.length > 0) {
    const existing = await fetchAllPages<{ batch_name: string; nama: string }>({
      build: ({ from, to }) =>
        supabaseAdmin
          .from("profiler_peserta")
          .select("batch_name, nama")
          .in("batch_name", batchNames)
          .order("batch_name", { ascending: true })
          .order("nama", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
    });

    for (const p of existing) {
      if (!existingNamesByBatch[p.batch_name]) {
        existingNamesByBatch[p.batch_name] = new Set();
      }
      existingNamesByBatch[p.batch_name].add(p.nama.toLowerCase().trim());
    }
  }

  const uniqueRowsToInsert: typeof items = [];
  const processedKeys = new Set<string>();

  for (const item of items) {
    if (!item.batch_name || !item.nama) continue;
    const batch = item.batch_name;
    const name = item.nama;
    const key = `${batch.toLowerCase().trim()}::${name.toLowerCase().trim()}`;

    const isExistingInDb =
      existingNamesByBatch[batch]?.has(name.toLowerCase().trim()) ?? false;
    const isExistingInImport = processedKeys.has(key);

    if (!isExistingInDb && !isExistingInImport) {
      uniqueRowsToInsert.push(item);
      processedKeys.add(key);
    }
  }

  if (uniqueRowsToInsert.length === 0) {
    throw new UserFacingError(
      "Semua peserta dalam daftar sudah terdaftar di batch masing-masing",
    );
  }

  const rows = uniqueRowsToInsert.map((item) => ({
    batch_name: item.batch_name,
    nomor_urut: item.nomor_urut ?? 0,
    nama: item.nama,
    tim: item.tim,
    jabatan: item.jabatan,
    foto_url: canonicalProfilerPhotoUrl(item.foto_url),
    nik_ojk: item.nik_ojk ?? null,
    bergabung_date: item.bergabung_date ?? null,
    email_ojk: item.email_ojk ?? null,
    no_telepon: item.no_telepon ?? null,
    no_telepon_darurat: item.no_telepon_darurat ?? null,
    nama_kontak_darurat: item.nama_kontak_darurat ?? null,
    hubungan_kontak_darurat: item.hubungan_kontak_darurat ?? null,
    jenis_kelamin: item.jenis_kelamin ?? null,
    agama: item.agama ?? null,
    tgl_lahir: item.tgl_lahir ?? null,
    status_perkawinan: item.status_perkawinan ?? null,
    pendidikan: item.pendidikan ?? null,
    no_ktp: item.no_ktp ?? null,
    no_npwp: item.no_npwp ?? null,
    nomor_rekening: item.nomor_rekening ?? null,
    nama_bank: item.nama_bank ?? null,
    alamat_tinggal: item.alamat_tinggal ?? null,
    status_tempat_tinggal: item.status_tempat_tinggal ?? null,
    nama_lembaga: item.nama_lembaga ?? null,
    jurusan: item.jurusan ?? null,
    previous_company: item.previous_company ?? null,
    pengalaman_cc: item.pengalaman_cc ?? null,
    catatan_tambahan: item.catatan_tambahan ?? null,
    keterangan: item.keterangan ?? null,
  }));

  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .insert(rows)
    .select();

  if (error) {
    if (error.code === "23505") {
      throw new UserFacingError("Ada peserta yang sudah terdaftar di batch");
    }
    throw new Error(error.message);
  }
  invalidateSidakTemuanCaches();
  return data ?? [];
}

export async function copyPesertaToFolder(
  pesertaIds: string[],
  targetBatchName: string,
): Promise<ProfilerPeserta[]> {
  const { data: sourcePeserta } = await supabaseAdmin
    .from("profiler_peserta")
    .select(`*,${historyFields}`)
    .in("id", pesertaIds);
  if (
    sourcePeserta?.some((person) =>
      person.exits.some((x: { status: string }) => x.status === "open"),
    )
  )
    throw new UserFacingError(
      "Peserta resign atau terjadwal resign tidak dapat disalin.",
    );

  if (!sourcePeserta || sourcePeserta.length === 0)
    throw new UserFacingError("Peserta tidak ditemukan");

  const existingPeserta = await fetchAllPages<{ nama: string }>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_peserta")
        .select("nama")
        .eq("batch_name", targetBatchName)
        .order("nama", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
  });

  const existingNames = new Set(
    existingPeserta.map((p) => p.nama.toLowerCase().trim()),
  );

  const uniqueRowsToInsert: typeof sourcePeserta = [];
  const processedNames = new Set<string>();

  for (const p of sourcePeserta) {
    const normName = p.nama.toLowerCase().trim();
    if (!existingNames.has(normName) && !processedNames.has(normName)) {
      uniqueRowsToInsert.push(p);
      processedNames.add(normName);
    }
  }

  if (uniqueRowsToInsert.length === 0) {
    throw new UserFacingError(
      `Semua peserta yang disalin sudah terdaftar di batch "${targetBatchName}"`,
    );
  }

  const rows = uniqueRowsToInsert.map((p) => ({
    batch_name: targetBatchName,
    nomor_urut: p.nomor_urut,
    nama: p.nama,
    tim: p.tim,
    jabatan: p.jabatan,
    foto_url: canonicalProfilerPhotoUrl(p.foto_url),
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

  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .insert(rows)
    .select();
  if (error) {
    if (error.code === "23505") {
      throw new UserFacingError(
        `Ada peserta yang sudah terdaftar di batch "${targetBatchName}"`,
      );
    }
    throw new Error(error.message);
  }
  invalidateSidakTemuanCaches();
  return data ?? [];
}

function mapReorderError(message: string): Error {
  const lower = message.toLowerCase();
  if (
    lower.includes("unauthorized") ||
    lower.includes("akses ditolak") ||
    lower.includes("permission denied")
  ) {
    return new UserFacingError(
      "Konfigurasi reorder belum sinkron. Hubungi administrator.",
    );
  }
  if (
    lower.includes("duplikat") ||
    lower.includes("payload reorder tidak valid") ||
    lower.includes("invalid")
  ) {
    return new UserFacingError(
      "Payload urutan tidak valid. Muat ulang data lalu coba lagi.",
    );
  }
  if (lower.includes("tidak ditemukan") || lower.includes("tidak ter-update")) {
    return new UserFacingError(
      "Sebagian peserta tidak ditemukan. Muat ulang folder lalu coba lagi.",
    );
  }
  return new Error(message || "Gagal menyimpan urutan peserta");
}

export async function reorderPeserta(pesertaIds: string[]): Promise<void> {
  const updates = pesertaIds.map((id, index) => ({
    id,
    nomor_urut: index + 1,
  }));

  const { error } = await supabaseAdmin.rpc("bulk_reorder_profiler_peserta", {
    p_updates: updates,
  });

  if (error) {
    throw mapReorderError(error.message);
  }
}

export async function bulkReorderPeserta(
  updates: { id: string; nomor_urut: number }[],
): Promise<void> {
  const { error } = await supabaseAdmin.rpc("bulk_reorder_profiler_peserta", {
    p_updates: updates,
  });
  if (error) {
    throw mapReorderError(error.message);
  }
}

/** Kode galat `move_profiler_peserta` yang bisa diperbaiki pengguna. */
function moveErrorMessage(
  { code, message }: { code?: string; message: string },
  start: ProfilerMoveStart | null,
): string | null {
  if (code === "23505")
    return "Folder tujuan sudah berisi peserta dengan nama yang sama.";
  switch (message) {
    case "folder_missing":
      return "Folder tujuan tidak ditemukan.";
    case "invalid_period":
      return "Periode mulai tidak valid.";
    case "year_missing":
      return `Tambahkan tahun ${start?.year} di KTP dulu, lalu pindahkan lagi.`;
    case "folder_too_new":
      return "Folder tujuan baru ada di tahun sesudahnya. Pilih periode mulai di tahun folder itu.";
    case "later_move":
      return "Perpindahan dengan periode mulai yang lebih baru sudah tercatat untuk peserta ini. Pilih periode yang sama atau sesudahnya.";
    case "peserta_missing":
      return "Ada peserta yang tidak ditemukan. Muat ulang halaman, lalu coba lagi.";
    default:
      return null;
  }
}

/**
 * Pindahkan peserta ke folder lain mulai periode QA `start`; tim lama tetap
 * dipakai untuk periode sebelumnya. `null` = salah folder, betulkan semua periode.
 */
export async function movePesertaToBatch(params: {
  pesertaIds: string[];
  targetBatchName: string;
  tim?: string;
  start: ProfilerMoveStart | null;
  actorId: string;
}): Promise<number> {
  const { data: folder, error: folderError } = await supabaseAdmin
    .from("profiler_folders")
    .select("id")
    .eq("name", params.targetBatchName)
    .maybeSingle();
  if (folderError) throw new Error(folderError.message);
  if (!folder) throw new UserFacingError("Folder tujuan tidak ditemukan.");

  const { data, error } = await supabaseAdmin.rpc("move_profiler_peserta", {
    p_peserta_ids: params.pesertaIds,
    p_folder_id: folder.id,
    p_tim: params.tim ?? null,
    p_from_year: params.start?.year ?? null,
    p_from_month: params.start?.month ?? null,
    p_actor: params.actorId,
  });
  if (error) {
    const message = moveErrorMessage(error, params.start);
    if (message) throw new UserFacingError(message, { cause: error });
    throw new Error("Gagal memindahkan peserta: " + error.message);
  }
  invalidateSidakTemuanCaches();
  return Number(data);
}

export async function getGlobalPesertaPool(
  excludeBatch?: string,
  accessibleIds?: string[] | null,
): Promise<ProfilerPeserta[]> {
  return fetchAllPages<ProfilerPeserta>({
    build: ({ from, to }) => {
      let q = supabaseAdmin
        .from("profiler_peserta")
        .select("*, departed:profiler_resignations()")
        .eq("departed.status", "open")
        .is("departed", null)
        .order("batch_name")
        .order("nama")
        .order("id", { ascending: true })
        .range(from, to);

      if (accessibleIds !== null && accessibleIds !== undefined) {
        if (accessibleIds.length === 0) {
          return Promise.resolve({ data: [], error: null });
        }
        q = q.in("id", accessibleIds);
      }

      if (excludeBatch) q = q.neq("batch_name", excludeBatch);

      return q;
    },
  });
}
