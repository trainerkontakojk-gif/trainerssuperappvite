import {
  INDONESIA_REGIONS,
  KLASIK_DOCUMENT_MAX_BYTES,
  KLASIK_REQUESTED_FINGERS,
  klasikAnswerKey,
  klasikCaseInputSchema,
  klasikDocumentSlots,
  klasikIrregularities,
  type KlasikCase,
  type KlasikCaseInput,
  type KlasikChannel,
  type KlasikDebtorType,
  type KlasikDocuments,
} from "@trainers/types";

/** Isian editor. Nilai jenis lain ikut disimpan selama editor terbuka. */
export interface CaseDraft {
  title: string;
  channel: KlasikChannel;
  debtorType: KlasikDebtorType;
  data: Record<string, string>;
  irregularities: string[];
  documents: KlasikDocuments;
  explanation: string;
}

type FieldKind = "text" | "date" | "gender" | "tel" | "email" | "number";
export interface CaseField {
  key: string;
  label: string;
  kind?: FieldKind;
}
interface CaseFieldGroup {
  title: string;
  fields: readonly CaseField[];
}

const field = (key: string, label: string, kind?: FieldKind): CaseField => ({
  key,
  label,
  kind,
});
const PURPOSE = field("purpose", "Tujuan permohonan");
/** Alamat dan kontak sama untuk semua jenis; wilayahnya di `CaseDataFields`. */
export const ADDRESS_FIELDS = [
  field("street", "Alamat"),
  field("rtRw", "RT/RW"),
  field("village", "Kelurahan/desa"),
  field("district", "Kecamatan"),
] as const;
export const CONTACT_FIELDS = [
  field("phone", "Nomor telepon", "tel"),
  field("email", "Email", "email"),
] as const;

export const CASE_FIELDS: Record<KlasikDebtorType, readonly CaseFieldGroup[]> =
  {
    PS: [
      {
        title: "Pemohon",
        fields: [
          field("name", "Nama lengkap"),
          field("nik", "NIK", "number"),
          field("gender", "Jenis kelamin", "gender"),
          field("birthPlace", "Tempat lahir"),
          field("birthDate", "Tanggal lahir", "date"),
          field("motherName", "Nama ibu kandung"),
          PURPOSE,
        ],
      },
    ],
    MD: [
      {
        title: "Debitur yang meninggal",
        fields: [
          field("name", "Nama debitur"),
          field("nik", "NIK debitur", "number"),
          field("gender", "Jenis kelamin debitur", "gender"),
          field("birthPlace", "Tempat lahir debitur"),
          field("birthDate", "Tanggal lahir debitur", "date"),
          field("motherName", "Nama ibu kandung debitur"),
          field("deathDate", "Tanggal meninggal", "date"),
        ],
      },
      {
        title: "Ahli waris",
        fields: [
          field("heirName", "Nama ahli waris"),
          field("heirNik", "NIK ahli waris", "number"),
          field("heirGender", "Jenis kelamin ahli waris", "gender"),
          field("heirBirthPlace", "Tempat lahir ahli waris"),
          field("heirBirthDate", "Tanggal lahir ahli waris", "date"),
          field("relationship", "Hubungan keluarga"),
          PURPOSE,
        ],
      },
    ],
    BU: [
      {
        title: "Badan usaha",
        fields: [
          field("name", "Nama badan usaha"),
          field("npwp", "NPWP"),
          field("deedNumber", "Nomor akta pendirian", "number"),
          field("amendmentNumber", "Nomor akta perubahan", "number"),
          PURPOSE,
        ],
      },
      {
        title: "Direktur",
        fields: [
          field("directorName", "Nama direktur"),
          field("directorNik", "NIK direktur", "number"),
          field("directorGender", "Jenis kelamin direktur", "gender"),
          field("directorBirthPlace", "Tempat lahir direktur"),
          field("directorBirthDate", "Tanggal lahir direktur", "date"),
        ],
      },
    ],
  };

const NEW_DATA = {
  requestedFingers: String(KLASIK_REQUESTED_FINGERS[0]),
  addressStyle: "ktp",
};
export const toDraft = (item: KlasikCase | null): CaseDraft =>
  item
    ? {
        title: item.title,
        channel: item.channel,
        debtorType: item.debtorType,
        data: {
          ...NEW_DATA,
          ...Object.fromEntries(
            Object.entries(item.data).map(([key, value]) => [
              key,
              String(value),
            ]),
          ),
        },
        irregularities: [...item.irregularities],
        documents: { ...item.documents },
        explanation: item.explanation ?? "",
      }
    : {
        title: "",
        channel: "OL",
        debtorType: "PS",
        data: NEW_DATA,
        irregularities: [],
        documents: {},
        explanation: "",
      };

/** Bagian isian yang berlaku untuk jenis debitur yang dipilih. */
export function draftForType(draft: CaseDraft) {
  const { debtorType: type } = draft;
  const keys = [
    ...CASE_FIELDS[type].flatMap(({ fields }) => fields),
    ...ADDRESS_FIELDS,
    ...CONTACT_FIELDS,
  ].map(({ key }) => key);
  if (type === "PS") keys.push("addressStyle");
  const irregularities = klasikIrregularities(type).map(([id]) => id as string);
  return {
    data: {
      ...Object.fromEntries(
        [...keys, "province", "regency"].map((key) => [
          key,
          draft.data[key] ?? "",
        ]),
      ),
      requestedFingers: Number(draft.data.requestedFingers),
    },
    irregularities: draft.irregularities.filter((id) =>
      irregularities.includes(id),
    ),
    documents: Object.fromEntries(
      klasikDocumentSlots(type).flatMap(([slot]) =>
        draft.documents[slot] ? [[slot, draft.documents[slot]]] : [],
      ),
    ) as KlasikDocuments,
  };
}

export type DraftErrors = Readonly<Record<string, string>>;

/** Isian siap kirim, atau pesan per isian (`title`, `data.nik`, …). */
export function parseDraft(
  draft: CaseDraft,
): { input: KlasikCaseInput } | { errors: DraftErrors } {
  const parsed = klasikCaseInputSchema.safeParse({
    title: draft.title,
    channel: draft.channel,
    debtorType: draft.debtorType,
    ...draftForType(draft),
    explanation: draft.explanation.trim() || null,
  });
  if (parsed.success) return { input: parsed.data };
  const errors: Record<string, string> = {};
  for (const { path, message } of parsed.error.issues)
    errors[path.slice(0, 2).join(".")] ??= message;
  return { errors };
}

/** `id` isian per alamat galatnya, supaya fokus bisa pindah ke sana. */
export const fieldId = (path: string) => `klasik-${path.replace(".", "-")}`;

export const errorIdOf = (id: string) => `${id}-error`;

/** Kunci jawaban dalam satu baris untuk daftar. */
export function answerSummary({
  debtorType,
  irregularities,
}: {
  debtorType: KlasikDebtorType;
  irregularities: readonly string[];
}): string {
  const { reasons } = klasikAnswerKey(debtorType, irregularities);
  return reasons.length > 0 ? `Tolak: ${reasons.join(", ")}` : "Setuju";
}

/** Isi berkas sebagai data URL untuk dikirim lewat API. */
export function readDocument(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export const isDocumentTooLarge = (file: File) =>
  file.size > KLASIK_DOCUMENT_MAX_BYTES;

const pick = <T>(items: readonly T[]): T =>
  items[Math.floor(Math.random() * items.length)];
const digits = (length: number) =>
  Array.from({ length }, () => Math.floor(Math.random() * 10)).join("");
const pad = (value: number, length = 2) => String(value).padStart(length, "0");

const NAMES = {
  "LAKI-LAKI": ["Bagas", "Dimas", "Hendra", "Rangga", "Yusuf", "Galih"],
  PEREMPUAN: ["Sari", "Dewi", "Rina", "Laras", "Nadia", "Wulan"],
} as const;
const SURNAMES = ["Nugroho", "Santoso", "Wijaya", "Hidayat", "Lestari"];
const MOTHERS = ["Sulastri", "Aminah", "Hartini", "Marni", "Lestari"];
const PURPOSES = [
  "Dokumentasi Pribadi",
  "Pengecekan Pengkinian/Update Data Kredit/Pembiayaan",
];

function fakePerson(firstYear: number, lastYear: number) {
  const gender = pick(["LAKI-LAKI", "PEREMPUAN"] as const);
  const year = firstYear + Math.floor(Math.random() * (lastYear - firstYear));
  const month = 1 + Math.floor(Math.random() * 12);
  const day = 1 + Math.floor(Math.random() * 28);
  // Kode wilayah 99 tidak ada; tanggal lahir perempuan ditambah 40.
  const nik = `9901${digits(2)}${pad(gender === "PEREMPUAN" ? day + 40 : day)}${pad(month)}${pad(year % 100)}${digits(4)}`;
  return {
    name: `${pick(NAMES[gender])} ${pick(SURNAMES)}`,
    nik,
    gender,
    birthPlace: pick(["Sleman", "Bantul", "Malang", "Padang", "Makassar"]),
    birthDate: `${year}-${pad(month)}-${pad(day)}`,
  };
}
const prefixed = (prefix: string, person: ReturnType<typeof fakePerson>) =>
  Object.fromEntries(
    Object.entries(person).map(([key, value]) => [
      prefix + key[0].toUpperCase() + key.slice(1),
      value,
    ]),
  );

/** Data acak yang tidak mungkin milik orang sungguhan. */
export function fakeData(type: KlasikDebtorType): Record<string, string> {
  const province = pick(Object.keys(INDONESIA_REGIONS));
  const contact = {
    purpose: pick(PURPOSES),
    street: `Jl. ${pick(["Melati", "Kenanga", "Cempaka", "Flamboyan"])} No. ${1 + Math.floor(Math.random() * 90)}`,
    rtRw: `00${1 + Math.floor(Math.random() * 9)}/00${1 + Math.floor(Math.random() * 9)}`,
    village: pick(["Sukamaju", "Mekarsari", "Harapan Jaya"]),
    district: pick(["Contoh Timur", "Contoh Barat", "Contoh Tengah"]),
    province,
    regency: pick(INDONESIA_REGIONS[province]),
    phone: `0800${digits(8)}`,
    email: `pemohon${digits(3)}@example.com`,
  };
  switch (type) {
    case "PS":
      return {
        ...fakePerson(1965, 2003),
        motherName: pick(MOTHERS),
        ...contact,
      };
    case "MD":
      return {
        ...fakePerson(1945, 1965),
        motherName: pick(MOTHERS),
        deathDate: `${new Date().getFullYear() - 1}-${pad(1 + Math.floor(Math.random() * 12))}-${pad(1 + Math.floor(Math.random() * 28))}`,
        ...prefixed("heir", fakePerson(1975, 2000)),
        relationship: "Anak",
        ...contact,
      };
    case "BU":
      return {
        name: `PT Contoh ${pick(["Maju Bersama", "Karya Mandiri", "Sentosa Abadi"])}`,
        npwp: `99.${digits(3)}.${digits(3)}.${digits(1)}-${digits(3)}.${digits(3)}`,
        ...prefixed("director", fakePerson(1960, 1990)),
        deedNumber: String(1 + Math.floor(Math.random() * 90)),
        amendmentNumber: String(1 + Math.floor(Math.random() * 90)),
        ...contact,
      };
  }
}
