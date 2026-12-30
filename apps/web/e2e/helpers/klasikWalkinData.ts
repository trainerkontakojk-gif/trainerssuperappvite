import type { KlasikWalkinData } from "@trainers/types";

/** Isian Walk-in fiktif untuk spec server dan spec layar. */
export const walkinData = (
  change: Partial<KlasikWalkinData> = {},
): KlasikWalkinData => ({
  jenisDebitur: "Perseorangan",
  kewarganegaraan: "WNI",
  jenisIdentitas: "KTP",
  nomorIdentitas: "3201010101900001",
  namaLengkap: "Rudi Hartono",
  jenisKelamin: "Laki-laki",
  tempatLahir: "Bandung",
  tanggalLahir: "1990-01-15",
  alamat: "Jl. Contoh Pelatihan No. 10",
  provinsi: "JAWA BARAT",
  kabupatenKota: "Kota Bandung",
  alamatLain: "",
  email: "rudi@example.test",
  noHandphone: "081200000001",
  tujuanPermohonan: "Dokumentasi Riwayat Kredit",
  namaIbuKandung: "Sari Contoh",
  peragaan: "MEMPERAGAKAN ANGKA 4 DI SAMPING WAJAH",
  ...change,
});
