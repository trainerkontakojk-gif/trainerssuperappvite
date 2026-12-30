import {
  DUKCAPIL_MIN_SCORE,
  klasikRegistration,
  type KlasikApplication,
  type KlasikCaseDataByType,
  type KlasikCaseInput,
  type KlasikDocumentSlot,
  type KlasikDocuments,
  type KlasikDukcapilRow,
  type KlasikField,
  type KlasikFile,
  type KlasikIdentityCard,
  type KlasikPhoto,
} from "@trainers/types";

type CaseOf<T extends KlasikCaseInput["debtorType"]> = Extract<
  KlasikCaseInput,
  { debtorType: T }
>;
type Address = Pick<
  KlasikCaseDataByType["PS"],
  "street" | "rtRw" | "village" | "district" | "province" | "regency"
>;
interface Person {
  nik: string;
  name: string;
  gender: KlasikIdentityCard["gender"];
  birthPlace: string;
  birthDate: string;
}

const upper = (value: string) => value.toUpperCase();
const field = (label: string, value: string): KlasikField => ({ label, value });
/** 1993-03-17 → 17-03-1993 */
const formatDate = (iso: string) => iso.split("-").reverse().join("-");

/** The same person's name as a different document would spell it. */
function otherName(name: string): string {
  const words = name.split(" ");
  const last = words.length > 1 ? words.pop() : undefined;
  return [...words, last === "Prakoso" ? "Wijaya" : "Prakoso"].join(" ");
}
function otherDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 10);
  return date.toISOString().slice(0, 10);
}

/** Everything in one line, the way an applicant fills a single address box. */
const fullAddress = (data: Address) =>
  upper(
    `${data.street} RT/RW ${data.rtRw}, KEL. ${data.village}, KEC. ${data.district}, ${data.regency}, ${data.province}`,
  );

/**
 * Dukcapil keeps RT/RW, kelurahan, and kecamatan in their own columns, so a
 * complete address in one box matches worse: 60 to 80, longer is lower.
 */
function addressScore(data: KlasikCaseDataByType["PS"]): number {
  if (data.addressStyle === "ktp") return 100;
  const extra = fullAddress(data).length - data.street.length;
  return Math.max(60, Math.min(80, 100 - Math.round(extra / 2)));
}
const scored = (score: number) =>
  `${score < DUKCAPIL_MIN_SCORE ? "Tidak Sesuai" : "Sesuai"} (${score})`;

function personDukcapil({
  data,
  irregularities,
}: CaseOf<"PS">): KlasikDukcapilRow[] {
  const nameFails =
    irregularities.includes("nama-beda") ||
    irregularities.includes("dukcapil-rendah");
  return [
    ["Nomor Induk Kependudukan", "Sesuai"],
    ["Nama Lengkap", scored(nameFails ? 62 : 100)],
    ["Jenis Kelamin", "Sesuai"],
    ["Tempat Lahir", scored(100)],
    [
      "Tanggal Lahir",
      irregularities.includes("tanggal-lahir-beda") ? "Tidak Sesuai" : "Sesuai",
    ],
    ["Alamat", scored(addressScore(data))],
    ["Nama Propinsi", "Sesuai"],
    ["Nama Kabupaten/Kota", "Sesuai"],
    ["Nama Ibu Kandung Debitur", scored(100)],
    ["Batas Nilai Minimum Validasi", String(DUKCAPIL_MIN_SCORE)],
  ].map(([parameter, result]) => ({ parameter, result }));
}

const deceasedDukcapil = (
  data: KlasikCaseDataByType["MD"],
): KlasikDukcapilRow[] =>
  [
    ["Nomor Induk Kependudukan", data.nik],
    ["Nama Lengkap", data.name],
    ["Jenis Kelamin", data.gender],
    ["Tempat Lahir", upper(data.birthPlace)],
    ["Tanggal Lahir", formatDate(data.birthDate)],
    ["Alamat", upper(data.street)],
    ["Nama Propinsi", upper(data.province)],
    ["Nama Kabupaten/Kota", upper(data.regency)],
    ["Nama Ibu Kandung Debitur", data.motherName],
  ].map(([parameter, value]) => ({
    parameter,
    value,
    result: "Data Ditemukan, Meninggal Dunia",
  }));

const identityCard = (
  person: Person,
  address: Address,
  blurred: boolean,
): KlasikIdentityCard => ({
  nik: person.nik,
  name: person.name,
  birth: `${upper(person.birthPlace)}, ${formatDate(person.birthDate)}`,
  gender: person.gender,
  street: upper(address.street),
  rtRw: address.rtRw,
  village: upper(address.village),
  district: upper(address.district),
  ...(blurred ? { blurred } : {}),
});

const hairOf = (gender: Person["gender"]) =>
  gender === "PEREMPUAN" ? ("long" as const) : ("short" as const);

function posePhoto(
  who: string,
  file: string,
  gender: Person["gender"],
  requested: 4 | 5,
  wrong: boolean,
): KlasikPhoto {
  return {
    kind: "person",
    label: `${who} Mengikuti Gambar "Memperagakan Angka ${requested} di Samping Wajah"`,
    file,
    pose: { hair: hairOf(gender), fingers: wrong ? 2 : requested },
  };
}

const contactFields = (data: KlasikCaseInput["data"]): KlasikField[] => [
  field("Alamat Email Aktif", data.email),
  field("Nomor Handphone", data.phone),
  field("Tujuan Permohonan Informasi Debitur", data.purpose),
  field("Status Permohonan", "Sedang Dalam Proses Verifikasi"),
];

function debtorFields(
  registration: string,
  data: KlasikCaseDataByType["PS"] | KlasikCaseDataByType["MD"],
  address: string,
  applicant: readonly KlasikField[] = [],
): KlasikField[] {
  return [
    field("No. Pendaftaran", registration),
    field("Jenis Identitas Debitur", "KTP"),
    field("Nomor Identitas Debitur", data.nik),
    ...applicant,
    field("Nama Lengkap Debitur", data.name),
    field("Jenis Kelamin Debitur", data.gender),
    field("Tempat Lahir Debitur", upper(data.birthPlace)),
    field("Tanggal Lahir Debitur", formatDate(data.birthDate)),
    field("Nama Ibu Kandung Debitur", data.motherName),
    field("Alamat Debitur", address),
    field("Provinsi Debitur", upper(data.province)),
    field("Kabupaten/Kota Debitur", upper(data.regency)),
    field("Alamat Lain Debitur", "-"),
    ...contactFields(data),
  ];
}

/** Puts the trainer's own file in a slot in place of the illustration. */
class Uploads {
  constructor(
    private readonly documents: KlasikDocuments,
    private readonly urls: ReadonlyMap<string, string>,
  ) {}
  replace<T extends KlasikPhoto | KlasikFile>(
    slot: KlasikDocumentSlot,
    item: T,
  ) {
    const path = this.documents[slot];
    if (!path) return item;
    const pdf = path.endsWith(".pdf");
    return {
      kind: "upload" as const,
      label: item.label,
      file: pdf ? item.file : item.file.replace(/\.\w+$/, ".jpg"),
      format: pdf ? ("pdf" as const) : ("image" as const),
      url: this.urls.get(path) ?? null,
    };
  }
}

type Content = Pick<
  KlasikApplication,
  "debtorType" | "fields" | "dukcapil" | "photos" | "files"
>;

function personContent(
  item: CaseOf<"PS">,
  registration: string,
  uploads: Uploads,
): Content {
  const { data, irregularities: odd } = item;
  const card = identityCard(data, data, odd.includes("ktp-buram"));
  if (odd.includes("nama-beda")) card.name = otherName(data.name);
  if (odd.includes("tanggal-lahir-beda"))
    card.birth = `${upper(data.birthPlace)}, ${formatDate(otherDate(data.birthDate))}`;
  // Another person: the other hair length, and glasses.
  const face = (photo: KlasikPhoto): KlasikPhoto =>
    odd.includes("wajah-beda") && photo.kind === "person"
      ? {
          ...photo,
          pose: {
            ...photo.pose,
            hair: photo.pose.hair === "long" ? "short" : "long",
            glasses: true,
          },
        }
      : photo;
  return {
    debtorType: "Perseorangan",
    fields: debtorFields(
      registration,
      data,
      data.addressStyle === "lengkap" ? fullAddress(data) : upper(data.street),
    ),
    dukcapil: personDukcapil(item),
    photos: [
      uploads.replace("ktp", {
        kind: "identity",
        label: "Identitas Asli (KTP)",
        file: "ktp.jpg",
        card,
      }),
      uploads.replace(
        "foto-ktp",
        face({
          kind: "person",
          label: "Foto Diri dengan Identitas Asli",
          file: "foto-ktp.jpg",
          pose: { hair: hairOf(data.gender) },
        }),
      ),
      uploads.replace(
        "foto-diri",
        face(
          posePhoto(
            "Foto Diri",
            "foto-diri.jpg",
            data.gender,
            data.requestedFingers,
            odd.includes("jari-salah"),
          ),
        ),
      ),
    ],
  };
}

function deceasedContent(
  { data, irregularities: odd }: CaseOf<"MD">,
  registration: string,
  uploads: Uploads,
): Content {
  const heir: Person = {
    nik: data.heirNik,
    name: data.heirName,
    gender: data.heirGender,
    birthPlace: data.heirBirthPlace,
    birthDate: data.heirBirthDate,
  };
  return {
    debtorType: "Perseorangan",
    fields: debtorFields(registration, data, upper(data.street), [
      field("Kewarganegaraan Pemohon", "WNI"),
      field("No. Identitas Pemohon", data.heirNik),
    ]),
    dukcapil: deceasedDukcapil(data),
    photos: [
      uploads.replace("ktp", {
        kind: "identity",
        label: "Identitas Asli",
        file: "ktp-pemohon.jpg",
        card: identityCard(heir, data, odd.includes("ktp-buram")),
      }),
      uploads.replace(
        "foto-diri",
        posePhoto(
          "Foto Pemohon",
          "foto-pemohon.jpg",
          heir.gender,
          data.requestedFingers,
          odd.includes("jari-salah"),
        ),
      ),
    ],
    files: [
      ...(odd.includes("hubungan-keluarga-kosong")
        ? []
        : [
            uploads.replace("hubungan-keluarga", {
              kind: "sample" as const,
              label: "Dokumen Hubungan Kekeluargaan",
              file: "Kartu keluarga.pdf",
              size: "212 KB",
              fields: [
                field("Kepala keluarga", data.name),
                field("Anggota keluarga", data.heirName),
                field("Hubungan", data.relationship),
              ],
            }),
          ]),
      ...(odd.includes("akta-kematian-kosong")
        ? []
        : [
            uploads.replace("akta-kematian", {
              kind: "sample" as const,
              label: "Dokumen Kematian",
              file: "Akta kematian.pdf",
              size: "88 KB",
              fields: [
                field(
                  "Nama",
                  odd.includes("nama-beda") ? otherName(data.name) : data.name,
                ),
                field("NIK", data.nik),
                field("Tanggal meninggal", formatDate(data.deathDate)),
              ],
            }),
          ]),
    ],
  };
}

function companyContent(
  { data, irregularities: odd }: CaseOf<"BU">,
  registration: string,
  uploads: Uploads,
): Content {
  const director: Person = {
    nik: data.directorNik,
    name: data.directorName,
    gender: data.directorGender,
    birthPlace: data.directorBirthPlace,
    birthDate: data.directorBirthDate,
  };
  const nameInDeed = odd.includes("nama-beda")
    ? otherName(data.directorName)
    : data.directorName;
  const deed = (
    label: string,
    file: string,
    size: string,
    number: string,
  ): KlasikFile => ({
    kind: "sample",
    label,
    file,
    size,
    fields: [
      field("Nomor akta", number),
      field("Nama perusahaan", data.name),
      field("Direktur", nameInDeed),
    ],
  });
  return {
    debtorType: "Badan usaha",
    fields: [
      field("No. Pendaftaran", registration),
      field("Jenis Identitas Debitur", "NPWP"),
      field("Nomor Identitas Debitur", data.npwp),
      field("Nama Badan Usaha", data.name),
      field("Nama Direktur/Pimpinan Badan Usaha dalam Akta", data.directorName),
      field("Nomor Akta Pendirian Badan Usaha", data.deedNumber),
      field(
        "Nomor Perubahan Anggaran Dasar Badan Usaha Terakhir",
        data.amendmentNumber,
      ),
      field("Alamat Badan Usaha", upper(data.street)),
      field("Provinsi Badan Usaha", upper(data.province)),
      field("Kabupaten/Kota Badan Usaha", upper(data.regency)),
      field("Alamat Lain Badan Usaha", "-"),
      ...contactFields(data),
    ],
    photos: [
      uploads.replace("ktp", {
        kind: "identity",
        label: "Identitas Asli",
        file: "identitas-direktur.jpg",
        card: identityCard(director, data, false),
      }),
      uploads.replace(
        "foto-diri",
        posePhoto(
          "Foto Direktur",
          "foto-direktur.jpg",
          director.gender,
          data.requestedFingers,
          odd.includes("jari-salah"),
        ),
      ),
    ],
    files: [
      uploads.replace("npwp", {
        kind: "sample" as const,
        label: "NPWP badan usaha",
        file: "NPWP badan usaha.pdf",
        size: "74 KB",
        fields: [field("Nama", data.name), field("NPWP", data.npwp)],
        ...(odd.includes("npwp-buram") ? { blurred: true } : {}),
      }),
      ...(odd.includes("akta-pendirian-kosong")
        ? []
        : [
            uploads.replace(
              "akta-pendirian",
              deed(
                "Dok Akta Pendirian Perusahaan",
                "Akta pendirian.pdf",
                "416 KB",
                data.deedNumber,
              ),
            ),
          ]),
      ...(odd.includes("akta-perubahan-kosong")
        ? []
        : [
            uploads.replace(
              "akta-perubahan",
              deed(
                "Dok Perubahan Anggaran Dasar",
                "Akta perubahan.pdf",
                "390 KB",
                data.amendmentNumber,
              ),
            ),
          ]),
    ],
  };
}

function contentOf(
  item: KlasikCaseInput,
  registration: string,
  uploads: Uploads,
): Content {
  switch (item.debtorType) {
    case "PS":
      return personContent(item, registration, uploads);
    case "MD":
      return deceasedContent(item, registration, uploads);
    case "BU":
      return companyContent(item, registration, uploads);
  }
}

/** What iDebKu shows for a case. Never put the title or the answer in here. */
export function toApplication(
  item: KlasikCaseInput,
  {
    id,
    number,
    version,
  }: { id: string; number: number | null; version: number },
  registeredAt: string,
  documentUrls: ReadonlyMap<string, string>,
): KlasikApplication {
  const registration = klasikRegistration(item, number, registeredAt);
  return {
    id,
    version,
    registration,
    name: item.data.name,
    registeredAt,
    ...contentOf(item, registration, new Uploads(item.documents, documentUrls)),
  };
}
