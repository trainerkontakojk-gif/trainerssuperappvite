import type { KlasikCaseInput } from "@trainers/types";

const contact = {
  purpose: "Dokumentasi Pribadi",
  street: "Jl. Kenanga No. 21",
  rtRw: "002/004",
  village: "Caturtunggal",
  district: "Depok",
  province: "DI Yogyakarta",
  regency: "Kab. Sleman",
  phone: "080000000000",
  email: "pemohon@example.com",
  requestedFingers: 4 as const,
};

/** Fictional cases; NIK and NPWP start with the unused region code 99. */
export const personCase = (
  overrides: Partial<Extract<KlasikCaseInput, { debtorType: "PS" }>> = {},
): Extract<KlasikCaseInput, { debtorType: "PS" }> => ({
  title: "Kasus perseorangan",
  channel: "OL",
  debtorType: "PS",
  data: {
    name: "Bagas Nugroho",
    nik: "9901011703930003",
    gender: "LAKI-LAKI",
    birthPlace: "Sleman",
    birthDate: "1993-03-17",
    motherName: "Sulastri",
    ...contact,
    addressStyle: "ktp",
  },
  irregularities: [],
  documents: {},
  explanation: null,
  ...overrides,
});

export const deceasedCase = (
  overrides: Partial<Extract<KlasikCaseInput, { debtorType: "MD" }>> = {},
): Extract<KlasikCaseInput, { debtorType: "MD" }> => ({
  title: "Kasus meninggal dunia",
  channel: "OL",
  debtorType: "MD",
  data: {
    name: "Harun Santoso",
    nik: "9901010907580001",
    gender: "LAKI-LAKI",
    birthPlace: "Bantul",
    birthDate: "1958-07-09",
    motherName: "Aminah",
    deathDate: "2026-10-03",
    heirName: "Rina Santoso",
    heirNik: "9901015204860002",
    heirGender: "PEREMPUAN",
    heirBirthPlace: "Bantul",
    heirBirthDate: "1986-04-12",
    relationship: "Anak",
    ...contact,
  },
  irregularities: [],
  documents: {},
  explanation: null,
  ...overrides,
});

export const companyCase = (
  overrides: Partial<Extract<KlasikCaseInput, { debtorType: "BU" }>> = {},
): Extract<KlasikCaseInput, { debtorType: "BU" }> => ({
  title: "Kasus badan usaha",
  channel: "OL",
  debtorType: "BU",
  data: {
    name: "PT Contoh Maju Bersama",
    npwp: "99.000.000.0-000.000",
    directorName: "Yusuf Hidayat",
    directorNik: "9901012101750005",
    directorGender: "LAKI-LAKI",
    directorBirthPlace: "Sleman",
    directorBirthDate: "1975-01-21",
    deedNumber: "35",
    amendmentNumber: "16",
    ...contact,
  },
  irregularities: [],
  documents: {},
  explanation: null,
  ...overrides,
});
