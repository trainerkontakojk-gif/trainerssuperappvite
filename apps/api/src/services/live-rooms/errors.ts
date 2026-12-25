import { UserFacingError } from "../../lib/user-facing-error";

const errors = {
  LIVE_ROOM_NOT_FOUND: [404, "Ruang ini sudah ditutup atau tidak ada."],
  LIVE_ROOM_LINK_INVALID: [
    404,
    "Tautan ini sudah tidak berlaku. Minta tautan baru ke trainer.",
  ],
  LIVE_ROOM_FORBIDDEN: [403, "Ruang ini dikendalikan oleh trainer lain."],
  LIVE_ROOM_PROJECTOR_ONLY: [
    403,
    "Ruang ini hanya ditampilkan di layar proyektor.",
  ],
  LIVE_ROOM_CODE_WRONG: [403, "Kode tidak cocok. Periksa lagi kode trainer."],
  LIVE_ROOM_OWN_TURN: [
    403,
    "Anda ikut simulasi di ruang ini. Anda bisa menonton setelah simulasi Anda selesai.",
  ],
  LIVE_ROOM_FULL: [409, "Ruang sudah penuh. Coba lagi sebentar lagi."],
  LIVE_ROOM_CHANGED: [409, "Ruang ini sudah berubah. Muat ulang halaman."],
  LIVE_ROOM_PARTICIPANT_BUSY: [
    409,
    "Ada peserta yang masih tampil di ruang lain. Tutup ruang itu dulu.",
  ],
  LIVE_ROOM_ASSIGNMENT_MISSING: [
    409,
    "Ada peserta yang belum punya Penugasan. Pilih skenarionya di ruang ini.",
  ],
  LIVE_ROOM_PARTICIPANT_MISSING: [
    404,
    "Ada peserta yang sudah tidak terdaftar. Muat ulang daftar peserta.",
  ],
} as const;

export class LiveRoomError extends UserFacingError {
  readonly status;
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
    this.status = errors[code][0];
  }
}
