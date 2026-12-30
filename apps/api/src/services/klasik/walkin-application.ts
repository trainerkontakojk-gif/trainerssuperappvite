import {
  KLASIK_WALKIN_PHOTOS,
  type KlasikApplication,
  type KlasikDukcapilRow,
  type KlasikWalkinData,
  type KlasikWalkinPhotoSlot,
} from "@trainers/types";

export const WALKIN_PHOTO_SLOTS = Object.keys(
  KLASIK_WALKIN_PHOTOS,
) as KlasikWalkinPhotoSlot[];
/** Fixed per walk-in, so the row does not need to list its files. */
export const walkinPhotoPath = (id: string, slot: KlasikWalkinPhotoSlot) =>
  `${id}/${slot}.jpg`;

/** 1990-01-15 → 15-01-1990 */
const formatDate = (iso: string) => iso.split("-").reverse().join("-");

/**
 * The practice has no Dukcapil record of a talent, so a KTP always matches: the
 * agent has to compare the form with the photos. Other identities are not in
 * Dukcapil at all.
 */
function dukcapil(data: KlasikWalkinData): KlasikDukcapilRow[] | undefined {
  if (data.jenisIdentitas !== "KTP" || data.jenisDebitur === "Badan Usaha")
    return undefined;
  const result =
    data.jenisDebitur === "Debitur Meninggal Dunia"
      ? "Data Ditemukan, Meninggal Dunia"
      : "Sesuai";
  return [
    "Nomor Induk Kependudukan",
    "Nama Lengkap",
    "Jenis Kelamin",
    "Tempat Lahir",
    "Tanggal Lahir",
    "Alamat",
    "Nama Propinsi",
    "Nama Kabupaten/Kota",
    "Nama Ibu Kandung Debitur",
  ].map((parameter) => ({ parameter, result }));
}

/** What iDebKu shows for a saved Walk-in form. */
export function toWalkinApplication(
  {
    id,
    registration,
    data,
    registeredAt,
  }: {
    id: string;
    registration: string;
    data: KlasikWalkinData;
    registeredAt: string;
  },
  urls: ReadonlyMap<string, string>,
): KlasikApplication {
  return {
    id,
    version: 1,
    registration,
    debtorType:
      data.jenisDebitur === "Badan Usaha" ? "Badan usaha" : "Perseorangan",
    name: data.namaLengkap,
    registeredAt,
    fields: [
      ["No. Pendaftaran", registration],
      ["Jenis Debitur", data.jenisDebitur],
      ["Kewarganegaraan Debitur", data.kewarganegaraan],
      ["Jenis Identitas Debitur", data.jenisIdentitas],
      ["Nomor Identitas Debitur", data.nomorIdentitas],
      ["Nama Lengkap Debitur", data.namaLengkap],
      ["Jenis Kelamin Debitur", data.jenisKelamin],
      ["Tempat Lahir Debitur", data.tempatLahir],
      ["Tanggal Lahir Debitur", formatDate(data.tanggalLahir)],
      ["Nama Ibu Kandung Debitur", data.namaIbuKandung],
      ["Alamat Debitur", data.alamat],
      ["Provinsi Debitur", data.provinsi],
      ["Kabupaten/Kota Debitur", data.kabupatenKota],
      ["Alamat Lain Debitur", data.alamatLain || "-"],
      ["Alamat Email Aktif", data.email],
      ["Nomor Handphone", data.noHandphone],
      ["Tujuan Permohonan Informasi Debitur", data.tujuanPermohonan],
    ].map(([label, value]) => ({ label, value })),
    dukcapil: dukcapil(data),
    photos: WALKIN_PHOTO_SLOTS.map((slot) => ({
      kind: "upload",
      format: "image",
      label:
        slot === "foto-diri"
          ? `${KLASIK_WALKIN_PHOTOS[slot]} "${data.peragaan}"`
          : KLASIK_WALKIN_PHOTOS[slot],
      file: `${slot}.jpg`,
      url: urls.get(walkinPhotoPath(id, slot)) ?? null,
    })),
  };
}
