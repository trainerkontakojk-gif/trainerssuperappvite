/**
 * Permohonan iDeb untuk latihan. Semua orang, nomor, dan dokumen fiktif: NIK
 * memakai kode wilayah 99 yang tidak ada, email memakai example.com.
 */

/** Pilihan "Alasan" di iDebKu, dengan urutan aslinya. */
export const REJECTION_REASONS = [
  "Data Tidak Tervalidasi Dukcapil",
  "Data dan Dokumen Berbeda",
  "Dokumen Tidak Jelas",
  "Dokumen Tidak Sesuai Ketentuan",
  "Lainnya",
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];

export interface DataField {
  label: string;
  value: string;
}

export interface DukcapilRow {
  parameter: string;
  /** Isi data Dukcapil; hanya tampil untuk debitur yang sudah meninggal. */
  value?: string;
  result: string;
}

export interface IdentityCard {
  nik: string;
  name: string;
  birth: string;
  gender: string;
  address: string;
  blurred?: boolean;
}

export interface PersonPose {
  hair: "short" | "long";
  /** Jumlah jari yang diperagakan; kosong bila memegang KTP. */
  fingers?: 2 | 4 | 5;
}

export type ApplicantPhoto = { label: string; file: string } & (
  | { kind: "identity"; card: IdentityCard }
  | { kind: "person"; pose: PersonPose }
);

export interface ApplicantFile {
  label: string;
  file: string;
  size: string;
  fields: readonly DataField[];
}

export interface VerificationCase {
  id: string;
  registration: string;
  debtorType: "Perseorangan" | "Badan usaha";
  name: string;
  /** Waktu setempat, ISO tanpa zona. */
  registeredAt: string;
  fields: readonly DataField[];
  /** Kosong untuk badan usaha. */
  dukcapil?: readonly DukcapilRow[];
  photos: readonly ApplicantPhoto[];
  files?: readonly ApplicantFile[];
  answer: {
    /** Kosong berarti permohonan seharusnya disetujui. */
    reason?: RejectionReason;
    /** Alasan lain yang juga benar bila ditambahkan bersama `reason`. */
    alsoAccepted?: readonly RejectionReason[];
    explanation: string;
  };
}

interface Person {
  nik: string;
  name: string;
  gender: "LAKI-LAKI" | "PEREMPUAN";
  birthPlace: string;
  birthDate: string;
  mother: string;
  address: string;
  city: string;
  hair: PersonPose["hair"];
}

const field = (label: string, value: string): DataField => ({ label, value });

function contactFields(contact: string, purpose: string): DataField[] {
  return [
    field("Alamat Email Aktif", `${contact}@example.com`),
    field("Nomor Handphone", "080000000000"),
    field("Tujuan Permohonan Informasi Debitur", purpose),
    field("Status Permohonan", "Sedang Dalam Proses Verifikasi"),
  ];
}

function personFields(
  registration: string,
  person: Person,
  contact: string,
  purpose: string,
  applicant: readonly DataField[] = [],
): DataField[] {
  return [
    field("No. Pendaftaran", registration),
    field("Jenis Identitas Debitur", "KTP"),
    field("Nomor Identitas Debitur", person.nik),
    ...applicant,
    field("Nama Lengkap Debitur", person.name),
    field("Jenis Kelamin Debitur", person.gender),
    field("Tempat Lahir Debitur", person.birthPlace),
    field("Tanggal Lahir Debitur", person.birthDate),
    field("Nama Ibu Kandung Debitur", person.mother),
    field("Alamat Debitur", person.address),
    field("Provinsi Debitur", "PROVINSI CONTOH"),
    field("Kabupaten/Kota Debitur", person.city),
    field("Alamat Lain Debitur", "-"),
    ...contactFields(contact, purpose),
  ];
}

const cardOf = (person: Person): IdentityCard => ({
  nik: person.nik,
  name: person.name,
  birth: `${person.birthPlace}, ${person.birthDate}`,
  gender: person.gender,
  address: person.address,
});

/** Hasil Dukcapil: semua sesuai, kecuali yang disebut di `overrides`. */
function dukcapilRows(overrides: Record<string, string> = {}): DukcapilRow[] {
  return [
    ["Nomor Induk Kependudukan", "Sesuai"],
    ["Nama Lengkap", "Sesuai (100)"],
    ["Jenis Kelamin", "Sesuai"],
    ["Tempat Lahir", "Sesuai (100)"],
    ["Tanggal Lahir", "Sesuai"],
    ["Alamat", "Sesuai (100)"],
    ["Nama Propinsi", "Sesuai"],
    ["Nama Kabupaten/Kota", "Sesuai"],
    ["Nama Ibu Kandung Debitur", "Sesuai (100)"],
    ["Batas Nilai Minimum Validasi", "80"],
  ].map(([parameter, result]) => ({
    parameter,
    result: overrides[parameter] ?? result,
  }));
}

function deceasedRows(person: Person): DukcapilRow[] {
  const result = "Data Ditemukan, Meninggal Dunia";
  return [
    ["Nomor Induk Kependudukan", person.nik],
    ["Nama Lengkap", person.name],
    ["Jenis Kelamin", person.gender],
    ["Tempat Lahir", person.birthPlace],
    ["Tanggal Lahir", person.birthDate],
    ["Alamat", person.address],
    ["Nama Propinsi", "PROVINSI CONTOH"],
    ["Nama Kabupaten/Kota", person.city],
    ["Nama Ibu Kandung Debitur", person.mother],
  ].map(([parameter, value]) => ({ parameter, value, result }));
}

const poseLabel = (who: string, fingers: number) =>
  `${who} Mengikuti Gambar "Memperagakan Angka ${fingers} di Samping Wajah"`;

function personPhotos(
  person: Person,
  requested: 4 | 5,
  options: { card?: Partial<IdentityCard>; shown?: 2 | 4 | 5 } = {},
): ApplicantPhoto[] {
  return [
    {
      kind: "identity",
      label: "Identitas Asli (KTP)",
      file: "ktp.jpg",
      card: { ...cardOf(person), ...options.card },
    },
    {
      kind: "person",
      label: "Foto Diri dengan Identitas Asli",
      file: "foto-ktp.jpg",
      pose: { hair: person.hair },
    },
    {
      kind: "person",
      label: poseLabel("Foto Diri", requested),
      file: "foto-diri.jpg",
      pose: { hair: person.hair, fingers: options.shown ?? requested },
    },
  ];
}

const SARI: Person = {
  nik: "9901014208880002",
  name: "Sari Wulandari",
  gender: "PEREMPUAN",
  birthPlace: "KOTA CONTOH",
  birthDate: "02-08-1988",
  mother: "Lestari",
  address: "JL. MELATI NO. 8 RT/RW 003/001",
  city: "Kota Contoh",
  hair: "long",
};
const BAGAS: Person = {
  nik: "9901011703930003",
  name: "Bagas Nugroho",
  gender: "LAKI-LAKI",
  birthPlace: "KOTA CONTOH",
  birthDate: "17-03-1993",
  mother: "Sulastri",
  address: "JL. KENANGA NO. 21 RT/RW 002/004",
  city: "Kota Contoh",
  hair: "short",
};
const DEWI: Person = {
  nik: "9902026511950001",
  name: "Dewi Anggraini",
  gender: "PEREMPUAN",
  birthPlace: "KAB. CONTOH",
  birthDate: "25-11-1995",
  mother: "Marni",
  address: "DUSUN TENGAH RT/RW 001/002",
  city: "Kab. Contoh",
  hair: "long",
};
const DIMAS: Person = {
  nik: "9902021405910004",
  name: "Dimas Prasetyo",
  gender: "LAKI-LAKI",
  birthPlace: "KAB. CONTOH",
  birthDate: "14-05-1991",
  mother: "Hartini",
  address: "JL. CEMPAKA NO. 5 RT/RW 004/002",
  city: "Kab. Contoh",
  hair: "short",
};
const HARUN: Person = {
  nik: "9901010907580001",
  name: "Harun Santoso",
  gender: "LAKI-LAKI",
  birthPlace: "KOTA CONTOH",
  birthDate: "09-07-1958",
  mother: "Aminah",
  address: "JL. FLAMBOYAN NO. 12 RT/RW 005/003",
  city: "Kota Contoh",
  hair: "short",
};
const RINA: Person = {
  ...HARUN,
  nik: "9901015204860002",
  name: "Rina Santoso",
  gender: "PEREMPUAN",
  birthDate: "12-04-1986",
  mother: "Kartika",
  hair: "long",
};
const YUSUF: Person = {
  ...BAGAS,
  nik: "9901012101750005",
  name: "Yusuf Hidayat",
  birthDate: "21-01-1975",
};

export const VERIFICATION_CASES: readonly VerificationCase[] = [
  {
    id: "sari",
    registration: "OL/PS/LATIHAN/291226/0001",
    debtorType: "Perseorangan",
    name: SARI.name,
    registeredAt: "2026-12-29T08:12:00",
    fields: personFields(
      "OL/PS/LATIHAN/291226/0001",
      SARI,
      "sari",
      "Dokumentasi Pribadi",
    ),
    dukcapil: dukcapilRows(),
    photos: personPhotos(SARI, 5),
    answer: {
      explanation:
        "Data diri, KTP, dan hasil Dukcapil cocok. Kedua foto memperlihatkan pemohon yang sama dan posenya sesuai permintaan.",
    },
  },
  {
    id: "bagas",
    registration: "OL/PS/LATIHAN/291226/0002",
    debtorType: "Perseorangan",
    name: BAGAS.name,
    registeredAt: "2026-12-29T08:40:00",
    fields: personFields(
      "OL/PS/LATIHAN/291226/0002",
      BAGAS,
      "bagas",
      "Pengecekan Pengkinian/Update Data Kredit/Pembiayaan",
    ),
    dukcapil: dukcapilRows(),
    photos: personPhotos(BAGAS, 4, { card: { blurred: true } }),
    answer: {
      reason: "Dokumen Tidak Jelas",
      explanation:
        "Tulisan di foto KTP buram, jadi data pemohon tidak bisa dicocokkan dengan dokumennya walaupun hasil Dukcapil sesuai.",
    },
  },
  {
    id: "dewi",
    registration: "OL/PS/LATIHAN/291226/0003",
    debtorType: "Perseorangan",
    name: DEWI.name,
    registeredAt: "2026-12-29T09:05:00",
    fields: personFields(
      "OL/PS/LATIHAN/291226/0003",
      DEWI,
      "dewi",
      "Dokumentasi Pribadi",
    ),
    dukcapil: dukcapilRows(),
    photos: personPhotos(DEWI, 4, { shown: 2 }),
    answer: {
      reason: "Dokumen Tidak Sesuai Ketentuan",
      explanation:
        "Pemohon memperagakan angka 2, padahal diminta angka 4 di samping wajah.",
    },
  },
  {
    id: "dimas",
    registration: "OL/PS/LATIHAN/291226/0004",
    debtorType: "Perseorangan",
    name: DIMAS.name,
    registeredAt: "2026-12-29T09:31:00",
    fields: personFields(
      "OL/PS/LATIHAN/291226/0004",
      DIMAS,
      "dimas",
      "Dokumentasi Pribadi",
    ),
    dukcapil: dukcapilRows({ "Nama Lengkap": "Tidak Sesuai (62)" }),
    photos: personPhotos(DIMAS, 5, { card: { name: "Dimas Prakoso" } }),
    answer: {
      reason: "Data dan Dokumen Berbeda",
      alsoAccepted: ["Data Tidak Tervalidasi Dukcapil"],
      explanation:
        "Nama di pendaftaran “Dimas Prasetyo”, sedangkan di KTP “Dimas Prakoso”. Nilai nama dari Dukcapil juga 62, di bawah batas 80.",
    },
  },
  {
    id: "harun",
    registration: "OL/MD/LATIHAN/291226/0005",
    debtorType: "Perseorangan",
    name: HARUN.name,
    registeredAt: "2026-12-29T10:02:00",
    fields: personFields(
      "OL/MD/LATIHAN/291226/0005",
      HARUN,
      "rina",
      "Dokumentasi Pribadi",
      [
        field("Kewarganegaraan Pemohon", "WNI"),
        field("No. Identitas Pemohon", RINA.nik),
      ],
    ),
    dukcapil: deceasedRows(HARUN),
    photos: [
      {
        kind: "identity",
        label: "Identitas Asli",
        file: "ktp-pemohon.jpg",
        card: cardOf(RINA),
      },
      {
        kind: "person",
        label: poseLabel("Foto Pemohon", 5),
        file: "foto-pemohon.jpg",
        pose: { hair: RINA.hair, fingers: 5 },
      },
    ],
    files: [
      {
        label: "Dokumen Hubungan Kekeluargaan",
        file: "Kartu keluarga.pdf",
        size: "212 KB",
        fields: [
          field("Kepala keluarga", HARUN.name),
          field("Anggota keluarga", RINA.name),
          field("Hubungan", "Anak"),
        ],
      },
      {
        label: "Dokumen Kematian",
        file: "Akta kematian.pdf",
        size: "88 KB",
        fields: [
          field("Nama", HARUN.name),
          field("NIK", HARUN.nik),
          field("Tanggal meninggal", "03-10-2026"),
        ],
      },
    ],
    answer: {
      explanation:
        "Dukcapil menyatakan debitur sudah meninggal. Identitas ahli waris, hubungan keluarga, dan akta kematiannya lengkap dan saling cocok.",
    },
  },
  {
    id: "badan-usaha",
    registration: "OL/BU/LATIHAN/291226/0006",
    debtorType: "Badan usaha",
    name: "PT Contoh Maju Bersama",
    registeredAt: "2026-12-29T10:24:00",
    fields: [
      field("No. Pendaftaran", "OL/BU/LATIHAN/291226/0006"),
      field("Jenis Identitas Debitur", "NPWP"),
      field("Nomor Identitas Debitur", "99.000.000.0-000.000"),
      field("Nama Badan Usaha", "PT Contoh Maju Bersama"),
      field("Nama Direktur/Pimpinan Badan Usaha dalam Akta", YUSUF.name),
      field("Nomor Akta Pendirian Badan Usaha", "35"),
      field("Nomor Perubahan Anggaran Dasar Badan Usaha Terakhir", "16"),
      field("Alamat Badan Usaha", "JL. INDUSTRI CONTOH NO. 1"),
      field("Provinsi Badan Usaha", "PROVINSI CONTOH"),
      field("Kabupaten/Kota Badan Usaha", "Kota Contoh"),
      field("Alamat Lain Badan Usaha", "-"),
      ...contactFields(
        "pt.contoh",
        "Pengecekan Pengkinian/Update Data Kredit/Pembiayaan",
      ),
    ],
    photos: [
      {
        kind: "identity",
        label: "Identitas Asli",
        file: "identitas-direktur.jpg",
        card: cardOf(YUSUF),
      },
      {
        kind: "person",
        label: poseLabel("Foto Direktur", 5),
        file: "foto-direktur.jpg",
        pose: { hair: YUSUF.hair, fingers: 5 },
      },
    ],
    files: [
      {
        label: "NPWP badan usaha",
        file: "NPWP badan usaha.pdf",
        size: "74 KB",
        fields: [
          field("Nama", "PT Contoh Maju Bersama"),
          field("NPWP", "99.000.000.0-000.000"),
        ],
      },
      {
        label: "Dok Akta Pendirian Perusahaan",
        file: "Akta pendirian.pdf",
        size: "416 KB",
        fields: [
          field("Nomor akta", "35"),
          field("Nama perusahaan", "PT Contoh Maju Bersama"),
          field("Direktur", YUSUF.name),
        ],
      },
      {
        label: "Dok Perubahan Anggaran Dasar",
        file: "Akta perubahan.pdf",
        size: "390 KB",
        fields: [
          field("Nomor akta", "16"),
          field("Nama perusahaan", "PT Contoh Maju Bersama"),
          field("Direktur", YUSUF.name),
        ],
      },
    ],
    answer: {
      explanation:
        "NPWP, kedua akta, dan identitas direktur cocok dengan data pendaftaran. Foto direktur juga sesuai permintaan.",
    },
  },
];
