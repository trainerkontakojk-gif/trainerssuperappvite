import { z } from "zod";
import {
  klasikRejectionsSchema,
  rejectionsMatchDecision,
  uploadKlasikDocumentSchema,
  type KlasikApplication,
  type KlasikDebtorType,
} from "./klasik";

/** KLASIK Walk-in practice: plans/markdown/klasik-alur-walkin.md */
export const KLASIK_WALKIN_DEBTORS = {
  Perseorangan: "PS",
  "Badan Usaha": "BU",
  "Debitur Meninggal Dunia": "MD",
} as const satisfies Record<string, KlasikDebtorType>;
export type KlasikWalkinDebtor = keyof typeof KLASIK_WALKIN_DEBTORS;

/** The three photos of the form, each stored under its own slot. */
export const KLASIK_WALKIN_PHOTOS = {
  ktp: "Identitas Asli",
  "foto-ktp": "Foto Diri dengan Identitas Asli",
  "foto-diri": "Foto Diri Mengikuti Gambar",
} as const;
export type KlasikWalkinPhotoSlot = keyof typeof KLASIK_WALKIN_PHOTOS;

const text = (label: string, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `${label} belum diisi.`)
    .max(max, `${label} paling banyak ${max} karakter.`);

/** Not limited to fictional data: the applicant is a talent in the room. */
export const klasikWalkinDataSchema = z.strictObject({
  jenisDebitur: z.enum(
    Object.keys(KLASIK_WALKIN_DEBTORS) as [
      KlasikWalkinDebtor,
      ...KlasikWalkinDebtor[],
    ],
    "Pilih jenis debitur.",
  ),
  kewarganegaraan: text("Kewarganegaraan", 40),
  jenisIdentitas: z.enum(["KTP", "Paspor", "NPWP"], "Pilih jenis identitas."),
  nomorIdentitas: text("Nomor identitas", 40),
  namaLengkap: text("Nama lengkap"),
  jenisKelamin: z.enum(["Laki-laki", "Perempuan"], "Pilih jenis kelamin."),
  tempatLahir: text("Tempat lahir"),
  tanggalLahir: z.iso.date("Tanggal lahir belum diisi dengan benar."),
  alamat: text("Alamat", 500),
  provinsi: text("Provinsi", 60),
  kabupatenKota: text("Kabupaten/kota", 60),
  alamatLain: z.string().trim().max(500, "Alamat lain terlalu panjang."),
  email: text("Email"),
  noHandphone: z.string().regex(/^\d{9,15}$/, "Nomor handphone 9–15 angka."),
  tujuanPermohonan: text("Tujuan permohonan"),
  namaIbuKandung: text("Nama ibu kandung"),
  /** What the applicant was asked to show in the third photo. */
  peragaan: text("Peragaan", 100),
});
export type KlasikWalkinData = z.infer<typeof klasikWalkinDataSchema>;

/** `alur` goes on to verification; `walk-in` ends at the number. */
export const KLASIK_WALKIN_MODES = ["alur", "walk-in"] as const;
export type KlasikWalkinMode = (typeof KLASIK_WALKIN_MODES)[number];
export type KlasikWalkinStatus = "registered" | "verified";

const photo = uploadKlasikDocumentSchema.shape.dataUrl;
export const createKlasikWalkinSchema = z.strictObject({
  mode: z.enum(KLASIK_WALKIN_MODES),
  participantName: z.string().trim().min(1).max(200).nullable(),
  data: klasikWalkinDataSchema,
  photos: z.strictObject({
    ktp: photo,
    "foto-ktp": photo,
    "foto-diri": photo,
  }),
});
export type CreateKlasikWalkin = z.infer<typeof createKlasikWalkinSchema>;

export const verifyKlasikWalkinSchema = z
  .strictObject({
    decision: z.enum(["approved", "rejected"]),
    dukcapilChecked: z.boolean(),
    rejections: klasikRejectionsSchema,
  })
  .refine(rejectionsMatchDecision, "Periksa kembali alasan penolakan.");
export type VerifyKlasikWalkin = z.infer<typeof verifyKlasikWalkinSchema>;
export type KlasikWalkinVerification = VerifyKlasikWalkin & {
  reviewedAt: string;
};

export interface KlasikWalkinItem {
  id: string;
  mode: KlasikWalkinMode;
  status: KlasikWalkinStatus;
  participantName: string | null;
  /** The account that did the practice; null when it no longer exists. */
  ownerName: string | null;
  /** Only the owner can go on to verification. */
  isOwner: boolean;
  registration: string;
  debtorName: string;
  createdAt: string;
}
export interface KlasikWalkinPage {
  items: KlasikWalkinItem[];
  /** Pass as `before` for the next page; null when there is none. */
  next: string | null;
}
export interface KlasikWalkin extends KlasikWalkinItem {
  application: KlasikApplication;
  verification: KlasikWalkinVerification | null;
}
