import { UserFacingError } from "../../lib/user-facing-error";

const errors = {
  KLASIK_ROOM_MISSING: [404, "Ruang tidak ditemukan. Periksa kode ruang."],
  KLASIK_ROOM_CLOSED: [
    409,
    "Sesi sudah berakhir. Keputusan baru tidak dapat dikirim.",
  ],
  KLASIK_ROOM_BUSY: [
    409,
    "Anda sudah memandu sesi aktif. Buka ulang Latihan bersama.",
  ],
  KLASIK_ROOM_HOST: [409, "Gunakan akun lain untuk bergabung sebagai peserta."],
  KLASIK_ROOM_LOCKED: [
    409,
    "Pembahasan tersedia setelah pemandu mengakhiri sesi.",
  ],

  KLASIK_SESSION_MISSING: [404, "Riwayat latihan tidak ditemukan."],
  KLASIK_SESSION_CONFLICT: [
    409,
    "Keputusan atau paket sudah berubah. Muat ulang untuk memeriksa riwayat.",
  ],
  KLASIK_WALKIN_MISSING: [404, "Data Walk-in ini sudah dihapus."],
  KLASIK_WALKIN_CONFLICT: [
    409,
    "Permohonan ini sudah diverifikasi. Buka hasilnya di Riwayat latihan.",
  ],
  KLASIK_WALKIN_PHOTO_DELETE: [
    502,
    "Fotonya belum bisa dihapus, jadi datanya juga masih ada. Coba lagi.",
  ],
  KLASIK_CASE_NOT_FOUND: [404, "Kasus ini sudah dihapus. Muat ulang daftar."],
  KLASIK_CASE_CHANGED: [
    409,
    "Kasus ini sudah diubah orang lain. Muat ulang, lalu coba lagi.",
  ],
  KLASIK_PACKAGE_NOT_FOUND: [404, "Paket ini sudah dihapus. Pilih paket lain."],
  KLASIK_PACKAGE_CHANGED: [
    409,
    "Paket ini sudah diubah orang lain. Muat ulang, lalu coba lagi.",
  ],
  KLASIK_ASSIGNMENT_PARTICIPANT: [
    404,
    "Ada peserta yang sudah tidak terdaftar. Muat ulang daftar peserta.",
  ],
  KLASIK_PACKAGE_CASE_MISSING: [
    400,
    "Ada kasus di paket ini yang sudah dihapus. Muat ulang daftar.",
  ],
  KLASIK_DOCUMENT_INVALID: [
    400,
    "Berkas ini tidak bisa dibaca. Pakai JPG, PNG, WebP, atau PDF, paling besar 5 MB.",
  ],
  KLASIK_DOCUMENT_MISSING: [
    400,
    "Ada berkas yang sudah terhapus. Hapus dari kasus ini, lalu unggah ulang.",
  ],
} as const;

export class KlasikError extends UserFacingError {
  readonly status;
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
    this.status = errors[code][0];
  }
}
