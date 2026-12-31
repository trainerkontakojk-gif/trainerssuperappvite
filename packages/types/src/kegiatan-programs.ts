/*
 * Tanpa zod, sengaja: daftar ini dipakai kerangka aplikasi web (router dan
 * navigasi) yang diunduh di setiap kunjungan pertama. Kalau file ini memuat
 * zod, seluruh pustaka zod (sekitar 90 KB) ikut terunduh di awal.
 */
/** Programs shown on the public Kegiatan Trainers page, in fixed display order. */
export const TRAINER_ACTIVITY_PROGRAMS = [
  {
    value: "sobat",
    label: "SOBAT",
    fullName: "Solid Backup Antar Tim",
  },
  {
    value: "ketik",
    label: "KETIK",
    fullName: "Kelas Etika & Trik Komunikasi",
  },
  {
    value: "telefun",
    label: "Telefun",
    fullName: "Telephone Fun",
  },
  {
    value: "pdkt",
    label: "PDKT",
    fullName: "Paham Dulu Kasih Tanggapan",
  },
  {
    value: "ceriwis",
    label: "CERIWIS",
    fullName: "Customer Experience Improvement With Smile",
  },
  {
    value: "knowledge_sharing",
    label: "Knowledge Sharing",
    fullName: "Sesi Berbagi Pengetahuan",
  },
  {
    value: "new_hire",
    label: "New Hire",
    fullName: "Pelatihan Karyawan Baru",
  },
] as const;

export type TrainerActivityProgram =
  (typeof TRAINER_ACTIVITY_PROGRAMS)[number]["value"];
