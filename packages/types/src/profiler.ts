export interface ProfilerYear {
  id: string;
  year: number;
  label: string;
  created_at?: string;
}

export interface ProfilerFolder {
  id: string;
  name: string;
  trainer_id?: string | null;
  year_id?: string | null;
  parent_id?: string | null;
  created_at?: string;
  /**
   * Tahun KTP yang menampilkan folder ini: tahunnya sendiri dan tahun sesudahnya
   * selama masih dipakai. Tanpa nilai: hanya `year_id`.
   */
  year_ids?: string[];
  /** Tim yang paling banyak dipakai di tim induk folder ini, untuk usulan saat pindah. */
  tim?: string | null;
}

/** Periode QA pertama yang memakai tim baru. */
export interface ProfilerMoveStart {
  year: number;
  month: number;
}

/**
 * Tahun KTP yang sedang berjalan: tahun terbaru yang sudah ada sampai `today`,
 * atau yang tertua bila semuanya di masa depan. Tahun sebelumnya adalah arsip.
 */
export function getProfilerCurrentYear<Y extends Pick<ProfilerYear, "year">>(
  years: Y[],
  today: string,
): Y | null {
  const sorted = [...years].sort((a, b) => b.year - a.year);
  const calendarYear = Number(today.slice(0, 4));
  return sorted.find((y) => y.year <= calendarYear) ?? sorted.at(-1) ?? null;
}

export interface PhotoFrameValue {
  scale?: number;
  x?: number;
  y?: number;
}

export interface ProfilerPeserta {
  employment?: import("./employment").Employment;
  id: string;
  trainer_id?: string | null;
  /** App account linked to this participant; written only by the admin API. */
  akun_id?: string | null;
  batch_name: string;
  nomor_urut: number;
  nama: string;
  tim: string;
  jabatan: string;
  foto_url?: string | null;
  photo_frame?: PhotoFrameValue | null;
  nik_ojk?: string | null;
  bergabung_date?: string | null;
  email_ojk?: string | null;
  no_telepon?: string | null;
  no_telepon_darurat?: string | null;
  nama_kontak_darurat?: string | null;
  hubungan_kontak_darurat?: string | null;
  jenis_kelamin?: string | null;
  agama?: string | null;
  tgl_lahir?: string | null;
  status_perkawinan?: string | null;
  pendidikan?: string | null;
  no_ktp?: string | null;
  no_npwp?: string | null;
  nomor_rekening?: string | null;
  nama_bank?: string | null;
  alamat_tinggal?: string | null;
  status_tempat_tinggal?: string | null;
  nama_lembaga?: string | null;
  jurusan?: string | null;
  previous_company?: string | null;
  pengalaman_cc?: string | null;
  catatan_tambahan?: string | null;
  keterangan?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** `GET /api/v1/profiler/me` ("KTP saya"): the caller's own row, read-only. */
export type AgentKtpSelf =
  { linked: true; peserta: ProfilerPeserta } | { linked: false; peserta: null };

export interface ProfilerTim {
  id: string;
  nama: string;
  trainer_id?: string | null;
  created_at?: string;
}

/** Satu hasil pencarian nama: hanya kolom yang dipakai daftar hasil, tanpa data pribadi. */
export type ProfilerPesertaSearchItem = Pick<
  ProfilerPeserta,
  "id" | "nama" | "jabatan" | "batch_name"
>;

/** Peserta lain di tahun yang sama dengan NIK OJK yang sama (peringatan di form Edit). */
export type ProfilerNikDuplicate = Pick<
  ProfilerPeserta,
  "id" | "nama" | "batch_name"
>;

export interface ProfilerNikCheckResult {
  matches: ProfilerNikDuplicate[];
}

export interface ProfilerPesertaSearchResult {
  items: ProfilerPesertaSearchItem[];
  /** Jumlah semua yang cocok; lebih besar dari `items.length` bila hasil dipotong. */
  total: number;
}

export interface ProfilerUpcomingBirthday {
  id: string;
  nama: string;
  tgl_lahir: string;
  batch_name: string;
  daysUntil: number;
  age: number;
}

export type JabatanKey =
  | "operation_manager"
  | "spv"
  | "team_leader"
  | "trainer"
  | "wfm"
  | "qa"
  | "cca_senior"
  | "cca"
  | "cso";

export const labelJabatan: Record<string, string> = {
  operation_manager: "Operation Manager",
  spv: "Supervisor",
  team_leader: "Team Leader",
  trainer: "Trainer",
  wfm: "WFM",
  qa: "QA",
  cca_senior: "CCA Senior",
  cca: "CCA",
  cso: "CSO",
};

export const labelTim: Record<string, string> = {
  telepon: "Tim Telepon",
  chat: "Tim Chat",
  email: "Tim Email",
};
