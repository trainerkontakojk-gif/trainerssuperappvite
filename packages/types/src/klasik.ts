import { z } from "zod";
import { INDONESIA_REGIONS } from "./indonesia-regions";

/** KLASIK practice cases: plans/markdown/klasik-pengaturan.md */
export const KLASIK_CHANNELS = { OL: "Online", WI: "Walk-in" } as const;
export type KlasikChannel = keyof typeof KLASIK_CHANNELS;

export const KLASIK_DEBTOR_TYPES = {
  PS: "Perseorangan",
  MD: "Meninggal dunia",
  BU: "Badan usaha",
} as const;
export type KlasikDebtorType = keyof typeof KLASIK_DEBTOR_TYPES;

/** The "Alasan" list in iDebKu, in its own order. */
export const KLASIK_REJECTION_REASONS = [
  "Data Tidak Tervalidasi Dukcapil",
  "Data dan Dokumen Berbeda",
  "Dokumen Tidak Jelas",
  "Dokumen Tidak Sesuai Ketentuan",
  "Lainnya",
] as const;
export type KlasikRejectionReason = (typeof KLASIK_REJECTION_REASONS)[number];
const DUKCAPIL_REASON: KlasikRejectionReason =
  "Data Tidak Tervalidasi Dukcapil";

/** Dukcapil calls a scored field a mismatch below this value. */
export const DUKCAPIL_MIN_SCORE = 80;

export const KLASIK_GENDERS = ["LAKI-LAKI", "PEREMPUAN"] as const;

/** How the applicant typed the address; the complete one scores lower. */
export const KLASIK_ADDRESS_STYLES = {
  ktp: "Seperti di KTP",
  lengkap: "Selengkap-lengkapnya",
} as const;

/** The number the applicant is asked to show next to their face. */
export const KLASIK_REQUESTED_FINGERS = [4, 5] as const;

/**
 * Files a trainer can upload per case; an empty slot shows the illustration.
 * A slot is left out of the application by the irregularity "<slot>-kosong".
 */
export const KLASIK_DOCUMENTS = {
  PS: {
    ktp: { label: "KTP" },
    "foto-ktp": { label: "Foto diri dengan KTP" },
    "foto-diri": { label: "Foto diri memperagakan angka" },
  },
  MD: {
    ktp: { label: "KTP ahli waris" },
    "foto-diri": { label: "Foto pemohon memperagakan angka" },
    "hubungan-keluarga": { label: "Dokumen hubungan keluarga", pdf: true },
    "akta-kematian": { label: "Akta kematian", pdf: true },
  },
  BU: {
    ktp: { label: "KTP direktur" },
    "foto-diri": { label: "Foto direktur memperagakan angka" },
    npwp: { label: "NPWP badan usaha", pdf: true },
    "akta-pendirian": { label: "Akta pendirian", pdf: true },
    "akta-perubahan": { label: "Akta perubahan", pdf: true },
  },
} as const satisfies Record<
  KlasikDebtorType,
  Record<string, { label: string; pdf?: true }>
>;
export type KlasikDocumentSlot = {
  [T in KlasikDebtorType]: keyof (typeof KLASIK_DOCUMENTS)[T] & string;
}[KlasikDebtorType];
/** Storage path per slot. */
export type KlasikDocuments = Partial<Record<KlasikDocumentSlot, string>>;

export function klasikDocumentSlots(
  type: KlasikDebtorType,
): [KlasikDocumentSlot, { label: string; pdf?: true }][] {
  return Object.entries(KLASIK_DOCUMENTS[type]) as [
    KlasikDocumentSlot,
    { label: string; pdf?: true },
  ][];
}

export const KLASIK_DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const uploadKlasikDocumentSchema = z.strictObject({
  dataUrl: z
    .string()
    .max(
      Math.ceil(KLASIK_DOCUMENT_MAX_BYTES / 3) * 4 + 64,
      "Ukuran berkas paling besar 5 MB.",
    ),
});
export interface KlasikUploadedDocument {
  path: string;
  /** Short-lived. */
  url: string;
}
const uuidPath = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const imagePath = z
  .string()
  .regex(new RegExp(`^${uuidPath}\\.jpg$`), "Foto harus berupa gambar.");
const documentPath = z
  .string()
  .regex(new RegExp(`^${uuidPath}\\.(?:jpg|pdf)$`), "Berkas tidak dikenal.");
const documentSchemas = {
  PS: z.strictObject({
    ktp: imagePath.optional(),
    "foto-ktp": imagePath.optional(),
    "foto-diri": imagePath.optional(),
  }),
  MD: z.strictObject({
    ktp: imagePath.optional(),
    "foto-diri": imagePath.optional(),
    "hubungan-keluarga": documentPath.optional(),
    "akta-kematian": documentPath.optional(),
  }),
  BU: z.strictObject({
    ktp: imagePath.optional(),
    "foto-diri": imagePath.optional(),
    npwp: documentPath.optional(),
    "akta-pendirian": documentPath.optional(),
    "akta-perubahan": documentPath.optional(),
  }),
};

/** Own keys only: "constructor" is not a province. */
const isProvince = (value: string) => Object.hasOwn(INDONESIA_REGIONS, value);

const text = (label: string, max: number) =>
  z
    .string()
    .trim()
    .min(1, `${label} belum diisi.`)
    .max(max, `${label} paling banyak ${max} karakter.`);
/** Region code 99 does not exist, so a real person's NIK never fits. */
const nik = z
  .string()
  .regex(/^99\d{14}$/, "NIK latihan harus 16 angka dan diawali 99.");
const gender = z.enum(KLASIK_GENDERS, "Pilih jenis kelamin.");
const date = z.iso.date("Tanggal belum diisi dengan benar.");
const deed = z
  .string()
  .regex(/^\d{1,6}$/, "Nomor akta berisi 1 sampai 6 angka.");
/** The width of the name line on the practice KTP. */
const personName = text("Nama", 32);
const birthPlace = text("Tempat lahir", 20);

const contact = {
  purpose: text("Tujuan permohonan", 80),
  street: text("Alamat", 45),
  rtRw: z.string().regex(/^\d{3}\/\d{3}$/, "Tulis RT/RW seperti 002/004."),
  village: text("Kelurahan/desa", 30),
  district: text("Kecamatan", 30),
  province: z.string().refine(isProvince, "Pilih provinsi."),
  regency: z.string().min(1, "Pilih kabupaten/kota."),
  phone: z
    .string()
    .regex(/^0800\d{6,9}$/, "Nomor telepon latihan harus diawali 0800."),
  email: z
    .string()
    .regex(
      /^[\w.-]{1,40}@example\.com$/,
      "Email latihan memakai @example.com.",
    ),
  requestedFingers: z.literal(KLASIK_REQUESTED_FINGERS),
};

const dataSchemas = {
  PS: z.strictObject({
    name: personName,
    nik,
    gender,
    birthPlace,
    birthDate: date,
    motherName: personName,
    ...contact,
    addressStyle: z.enum(["ktp", "lengkap"]),
  }),
  MD: z.strictObject({
    name: personName,
    nik,
    gender,
    birthPlace,
    birthDate: date,
    motherName: personName,
    deathDate: date,
    heirName: personName,
    heirNik: nik,
    heirGender: gender,
    heirBirthPlace: birthPlace,
    heirBirthDate: date,
    relationship: text("Hubungan keluarga", 30),
    ...contact,
  }),
  BU: z.strictObject({
    name: text("Nama badan usaha", 60),
    npwp: z
      .string()
      .regex(
        /^99\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3}$/,
        "Tulis NPWP latihan seperti 99.000.000.0-000.000.",
      ),
    directorName: personName,
    directorNik: nik,
    directorGender: gender,
    directorBirthPlace: birthPlace,
    directorBirthDate: date,
    deedNumber: deed,
    amendmentNumber: deed,
    ...contact,
  }),
};
export type KlasikCaseDataByType = {
  [T in KlasikDebtorType]: z.infer<(typeof dataSchemas)[T]>;
};

interface Irregularity {
  label: string;
  reason: KlasikRejectionReason;
  /** One sentence for the discussion. */
  explanation: string;
  /** The typed form data does not match Dukcapil either. */
  failsDukcapil?: true;
}
const WRONG_POSE = {
  label: "Jumlah jari salah",
  reason: "Dokumen Tidak Sesuai Ketentuan",
} as const;

export const KLASIK_IRREGULARITIES = {
  PS: {
    "ktp-buram": {
      label: "Foto KTP buram",
      reason: "Dokumen Tidak Jelas",
      explanation: "Tulisan di foto KTP tidak terbaca.",
    },
    "nama-beda": {
      label: "Nama di KTP berbeda",
      reason: "Data dan Dokumen Berbeda",
      explanation: "Nama di KTP berbeda dengan data pendaftaran.",
      failsDukcapil: true,
    },
    "tanggal-lahir-beda": {
      label: "Tanggal lahir di KTP berbeda",
      reason: "Data dan Dokumen Berbeda",
      explanation: "Tanggal lahir di KTP berbeda dengan data pendaftaran.",
      failsDukcapil: true,
    },
    "dukcapil-rendah": {
      label: "Nilai Dukcapil di bawah batas",
      reason: DUKCAPIL_REASON,
      explanation: "Nilai nama dari Dukcapil di bawah batas 80.",
      failsDukcapil: true,
    },
    "jari-salah": {
      ...WRONG_POSE,
      explanation: "Jumlah jari di foto diri tidak sesuai permintaan.",
    },
    "wajah-beda": {
      label: "Wajah berbeda dengan KTP",
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation: "Wajah di foto diri berbeda dengan foto di KTP.",
    },
  },
  MD: {
    "ktp-buram": {
      label: "KTP ahli waris buram",
      reason: "Dokumen Tidak Jelas",
      explanation: "Tulisan di KTP ahli waris tidak terbaca.",
    },
    "hubungan-keluarga-kosong": {
      label: "Dokumen hubungan keluarga tidak ada",
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation: "Dokumen hubungan keluarga tidak dilampirkan.",
    },
    "akta-kematian-kosong": {
      label: "Akta kematian tidak ada",
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation: "Akta kematian tidak dilampirkan.",
    },
    "nama-beda": {
      label: "Nama di akta kematian berbeda",
      reason: "Data dan Dokumen Berbeda",
      explanation: "Nama di akta kematian berbeda dengan nama debitur.",
    },
    "jari-salah": {
      ...WRONG_POSE,
      explanation: "Jumlah jari di foto pemohon tidak sesuai permintaan.",
    },
  },
  BU: {
    "npwp-buram": {
      label: "NPWP buram",
      reason: "Dokumen Tidak Jelas",
      explanation: "Tulisan di NPWP tidak terbaca.",
    },
    "akta-pendirian-kosong": {
      label: "Akta pendirian tidak ada",
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation: "Akta pendirian tidak dilampirkan.",
    },
    "akta-perubahan-kosong": {
      label: "Akta perubahan tidak ada",
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation: "Akta perubahan anggaran dasar tidak dilampirkan.",
    },
    "nama-beda": {
      label: "Nama direktur di akta berbeda",
      reason: "Data dan Dokumen Berbeda",
      explanation: "Nama direktur di akta berbeda dengan data pendaftaran.",
    },
    "jari-salah": {
      ...WRONG_POSE,
      explanation: "Jumlah jari di foto direktur tidak sesuai permintaan.",
    },
  },
} as const satisfies Record<KlasikDebtorType, Record<string, Irregularity>>;

type IrregularityMap = typeof KLASIK_IRREGULARITIES;
export type KlasikIrregularityOf<T extends KlasikDebtorType> =
  keyof IrregularityMap[T] & string;
export type KlasikIrregularity = {
  [T in KlasikDebtorType]: KlasikIrregularityOf<T>;
}[KlasikDebtorType];

export function klasikIrregularities(
  type: KlasikDebtorType,
): [KlasikIrregularity, Irregularity][] {
  return Object.entries(KLASIK_IRREGULARITIES[type]) as [
    KlasikIrregularity,
    Irregularity,
  ][];
}

/** Choices that contradict each other, so the trainer fixes one of them. */
export function klasikIrregularityConflict(
  type: KlasikDebtorType,
  chosen: readonly string[],
  documents: KlasikDocuments,
): string | null {
  const uploaded = klasikDocumentSlots(type).find(
    ([slot]) => documents[slot] && chosen.includes(`${slot}-kosong`),
  );
  if (uploaded)
    return `${uploaded[1].label} ditandai tidak ada, tetapi berkasnya diunggah. Hapus salah satunya.`;
  // A different name can only be seen when its document is attached.
  if (!chosen.includes("nama-beda")) return null;
  const missing =
    type === "MD"
      ? chosen.includes("akta-kematian-kosong")
      : type === "BU" &&
        chosen.includes("akta-pendirian-kosong") &&
        chosen.includes("akta-perubahan-kosong");
  return missing
    ? "Nama berbeda tidak akan terlihat bila aktanya tidak dilampirkan. Pilih salah satu."
    : null;
}

export interface KlasikAnswerKey {
  /** Empty means the application should be approved. */
  reasons: KlasikRejectionReason[];
  /** Also right when added to `reasons`. */
  optional: KlasikRejectionReason[];
  explanation: string;
}

/** The answer follows from the irregularities; nobody types it. */
export function klasikAnswerKey(
  type: KlasikDebtorType,
  chosen: readonly string[],
): KlasikAnswerKey {
  const found = klasikIrregularities(type)
    .filter(([id]) => chosen.includes(id))
    .map(([, irregularity]) => irregularity);
  if (found.length === 0)
    return {
      reasons: [],
      optional: [],
      explanation: "Data, dokumen, dan foto lengkap serta saling cocok.",
    };
  const all = new Set(found.map(({ reason }) => reason));
  const documents = [...all].filter((reason) => reason !== DUKCAPIL_REASON);
  return {
    reasons: documents.length > 0 ? documents : [...all],
    optional:
      documents.length > 0 && found.some((item) => item.failsDukcapil)
        ? [DUKCAPIL_REASON]
        : [],
    explanation: found.map((item) => item.explanation).join(" "),
  };
}

const idsOf = <T extends KlasikDebtorType>(type: T) =>
  Object.keys(KLASIK_IRREGULARITIES[type]) as [
    KlasikIrregularityOf<T>,
    ...KlasikIrregularityOf<T>[],
  ];
const caseSchemaOf = <T extends KlasikDebtorType>(type: T) =>
  z.strictObject({
    title: text("Judul kasus", 80),
    channel: z.enum(["OL", "WI"]),
    debtorType: z.literal(type),
    data: dataSchemas[type],
    irregularities: z.array(z.enum(idsOf(type))).max(6),
    documents: documentSchemas[type],
    /** Null uses the explanation that follows from the irregularities. */
    explanation: z.string().trim().min(1).max(1000).nullable(),
  });
export const klasikCaseInputSchema = z
  .discriminatedUnion("debtorType", [
    caseSchemaOf("PS"),
    caseSchemaOf("MD"),
    caseSchemaOf("BU"),
  ])
  .superRefine((value, context) => {
    const { province, regency } = value.data;
    if (isProvince(province) && !INDONESIA_REGIONS[province].includes(regency))
      context.addIssue({
        code: "custom",
        path: ["data", "regency"],
        message: "Kabupaten/kota tidak ada di provinsi itu.",
      });
    const conflict = klasikIrregularityConflict(
      value.debtorType,
      value.irregularities,
      value.documents,
    );
    if (conflict)
      context.addIssue({
        code: "custom",
        path: ["irregularities"],
        message: conflict,
      });
  });
export type KlasikCaseInput = z.infer<typeof klasikCaseInputSchema>;

const version = z.number().int().min(1);
export const updateKlasikCaseSchema = z.strictObject({
  version,
  input: klasikCaseInputSchema,
});
/** `number` is null for a case that has not been saved yet. */
export const previewKlasikCaseSchema = z.strictObject({
  number: z.number().int().min(1).nullable(),
  input: klasikCaseInputSchema,
});
export const setKlasikCaseActiveSchema = z.strictObject({
  isActive: z.boolean(),
});

export const klasikPackageInputSchema = z.strictObject({
  title: text("Nama paket", 80),
  caseIds: z
    .array(z.uuid())
    .min(1, "Pilih minimal satu kasus.")
    .max(50, "Satu paket paling banyak 50 kasus.")
    .refine((ids) => new Set(ids).size === ids.length, "Ada kasus ganda."),
});
export type KlasikPackageInput = z.infer<typeof klasikPackageInputSchema>;
export const updateKlasikPackageSchema = z.strictObject({
  version,
  input: klasikPackageInputSchema,
});

export type KlasikCase = KlasikCaseInput & {
  id: string;
  number: number;
  isActive: boolean;
  version: number;
  createdAt: string;
};
export type KlasikPackage = KlasikPackageInput & {
  id: string;
  version: number;
};
export interface KlasikSettings {
  cases: KlasikCase[];
  packages: KlasikPackage[];
  /** Short-lived URL per storage path; a lost file has none. */
  documentUrls: Record<string, string>;
}

/** Only an active online case shows up in the practice queue. */
export const isKlasikCaseInQueue = (
  item: Pick<KlasikCase, "isActive" | "channel">,
) => item.isActive && item.channel === "OL";

const registrationDate = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  year: "2-digit",
  timeZone: "Asia/Jakarta",
});
/** iDebKu's format: channel/debtor type/DPLK/ddmmyy (WIB)/14 digits. */
export const formatKlasikRegistration = (
  channel: KlasikChannel,
  debtorType: KlasikDebtorType,
  registeredAt: number,
  sequence: string,
) =>
  `${channel}/${debtorType}/DPLK/${registrationDate.format(registeredAt).replaceAll("/", "")}/${sequence}`;

/**
 * A case gets its number when it is first saved. The multiplier has no factor
 * in common with 10^14, so two cases never share the same 14 digits.
 */
export const klasikRegistration = (
  item: Pick<KlasikCase, "channel" | "debtorType">,
  number: number | null,
  registeredAt: string,
) =>
  formatKlasikRegistration(
    item.channel,
    item.debtorType,
    Date.parse(registeredAt),
    number === null
      ? "BARU"
      : String((BigInt(number) * 61803398874989n) % 100000000000000n).padStart(
          14,
          "0",
        ),
  );

/** What the start dialog offers. */
export interface KlasikPackageOption {
  id: string;
  title: string;
  caseCount: number;
}

export interface KlasikField {
  label: string;
  value: string;
}
export interface KlasikDukcapilRow {
  parameter: string;
  /** What Dukcapil holds; only shown for a deceased debtor. */
  value?: string;
  result: string;
}
export interface KlasikIdentityCard {
  nik: string;
  name: string;
  birth: string;
  gender: (typeof KLASIK_GENDERS)[number];
  street: string;
  rtRw: string;
  village: string;
  district: string;
  blurred?: boolean;
}
export interface KlasikPersonPose {
  hair: "short" | "long";
  glasses?: boolean;
  /** Fingers shown; empty when holding the KTP. */
  fingers?: 2 | 4 | 5;
}
/** A file the trainer uploaded; the URL is null when the file is lost. */
export interface KlasikUpload {
  kind: "upload";
  format: "image" | "pdf";
  url: string | null;
}
export type KlasikPhoto = { label: string; file: string } & (
  | { kind: "identity"; card: KlasikIdentityCard }
  | { kind: "person"; pose: KlasikPersonPose }
  | KlasikUpload
);
export type KlasikFile = { label: string; file: string } & (
  | {
      kind: "sample";
      size: string;
      fields: readonly KlasikField[];
      blurred?: boolean;
    }
  | KlasikUpload
);
/** One application as the participant sees it: never carries the answer. */
export interface KlasikApplication {
  id: string;
  version: number;
  registration: string;
  debtorType: "Perseorangan" | "Badan usaha";
  name: string;
  registeredAt: string;
  fields: readonly KlasikField[];
  /** Empty for a company. */
  dukcapil?: readonly KlasikDukcapilRow[];
  photos: readonly KlasikPhoto[];
  files?: readonly KlasikFile[];
}

export const reviewKlasikDecisionSchema = z.strictObject({
  version,
  decision: z.enum(["approved", "rejected"]),
  dukcapilChecked: z.boolean(),
  reasons: z.array(z.enum(KLASIK_REJECTION_REASONS)).max(5),
});
export type KlasikDecision = z.infer<typeof reviewKlasikDecisionSchema>;

export interface KlasikReview {
  passed: boolean;
  points: readonly { ok: boolean; text: string }[];
  explanation: string;
}

export const klasikRejectionsSchema = z
  .array(
    z.strictObject({
      reason: z.enum(KLASIK_REJECTION_REASONS),
      note: z.string().trim().min(1).max(2000),
    }),
  )
  .max(5);
/** Reasons go with a rejection only, and each at most once. */
export const rejectionsMatchDecision = ({
  decision,
  rejections,
}: {
  decision: "approved" | "rejected";
  rejections: z.infer<typeof klasikRejectionsSchema>;
}) =>
  (decision === "approved") === (rejections.length === 0) &&
  new Set(rejections.map((r) => r.reason)).size === rejections.length;

export const klasikSubmissionSchema = z
  .strictObject({
    packageId: z.uuid(),
    participantName: z.string().trim().min(1).max(200).nullable(),
    caseId: z.uuid(),
    version,
    decision: z.enum(["approved", "rejected"]),
    dukcapilChecked: z.boolean(),
    rejections: klasikRejectionsSchema,
  })
  .refine(rejectionsMatchDecision, "Periksa kembali alasan penolakan.");
export type KlasikSubmission = z.infer<typeof klasikSubmissionSchema>;
export type KlasikEntry = Omit<
  KlasikSubmission,
  "packageId" | "participantName"
> & { reviewedAt: string };
export interface KlasikHistoryItem {
  roomStatus?: KlasikRoomStatus;
  id: string;
  packageId: string;
  participantName: string | null;
  title: string;
  updatedAt: string;
  total: number;
  completed: number;
}
export interface KlasikSession extends KlasikHistoryItem {
  entries: KlasikEntry[];
  queue: { id: string; version: number }[];
}

export type KlasikReportRow = KlasikReview & KlasikEntry & { title: string };

export type KlasikRoomStatus = "active" | "ended";
export interface KlasikRoom {
  id: string;
  packageId: string;
  title: string;
  total: number;
  status: KlasikRoomStatus;
  members: { name: string; completed: number }[];
}
