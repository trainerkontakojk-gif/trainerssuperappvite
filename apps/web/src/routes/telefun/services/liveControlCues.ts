import { TELEFUN_HOLD_END_CUES as HOLD_END_CUES } from "@trainers/types";
import type { TelefunTimeCue } from "./timingGuards";

export const AGENT_SILENT_CUE = "[TELEFUN_CONTROL:AGENT_SILENT]";
export { HOLD_END_CUES };
export const TIME_CUES = {
  "2min": "[TELEFUN_CONTROL:TIME_CUE] RANGKUM",
  "1min": "[TELEFUN_CONTROL:TIME_CUE] SIAP",
  "30s": "[TELEFUN_CONTROL:TIME_CUE] PENUTUP",
  "20s": "[TELEFUN_CONTROL:TIME_CUE] AKHIR",
} as const satisfies Record<TelefunTimeCue, string>;

export type LiveControlCue =
  | typeof AGENT_SILENT_CUE
  | (typeof HOLD_END_CUES)[keyof typeof HOLD_END_CUES]
  | (typeof TIME_CUES)[TelefunTimeCue];

export const LIVE_CONTROL_INSTRUCTIONS = `KONTROL RUNTIME APLIKASI:
Kode berikut datang dari aplikasi. Terapkan maknanya dalam percakapan tanpa membaca kode, timer, atau durasi.
- ${HOLD_END_CUES.normal} atau ${HOLD_END_CUES.long}: agen kembali dari hold. Hitung satu hold per kode. Jika agen belum bicara, cek sekali apakah agen sudah kembali. Setelah hold lama, boleh menyampaikan keberatan sesuai tipe sebelum melanjutkan.
- ${AGENT_SILENT_CUE}: panggil agen satu kali sesuai tipemu, lalu tunggu.
- ${TIME_CUES["2min"]}: fokus pada inti masalah. ${TIME_CUES["1min"]}: arahkan pembicaraan ke tindak lanjut. Pada dua tahap ini, lanjutkan percakapan jika masih ada yang perlu dijawab.
- ${TIME_CUES["30s"]}: mulai pamit dengan nada sesuai tipe. ${TIME_CUES["20s"]}: pamit sekarang jika belum pamit.
Warna suara pada kode: setelah hold lama atau saat agen diam, suara konsumen kesal lebih tegang, tempo lebih cepat, dan kata penting ditekan; konsumen sedih lebih lirih, bergetar, dan tertahan; tipe lain terdengar ragu atau menunggu. Saat pamit, warna suara mengikuti hasil panggilan: lega bila jelas, tetap kecewa bila belum. Tunjukkan lewat suara saja.`;
