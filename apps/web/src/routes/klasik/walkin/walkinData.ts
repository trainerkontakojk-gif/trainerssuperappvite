import sideFour from "./assets/hand-four.png";
import sideFive from "./assets/hand-five.png";
import belowFour from "./assets/below-four.png";
import belowFive from "./assets/below-five.png";

export const SELFIE_POSES = [
  { image: sideFour, instruction: "MEMPERAGAKAN ANGKA 4 DI SAMPING WAJAH" },
  { image: sideFive, instruction: "MEMPERAGAKAN ANGKA 5 DI SAMPING WAJAH" },
  { image: belowFour, instruction: "MEMPERAGAKAN ANGKA 4 DI BAWAH WAJAH" },
  { image: belowFive, instruction: "MEMPERAGAKAN ANGKA 5 DI BAWAH WAJAH" },
] as const;

/** Data referensi dan pembantu validasi untuk formulir simulasi Walk-in iDebKu. */

export const DEBTOR_TYPES = [
  { value: "Perseorangan", label: "Perseorangan" },
  { value: "Badan Usaha", label: "Badan Usaha" },
  { value: "Debitur Meninggal Dunia", label: "Debitur Meninggal Dunia" },
] as const;

export const CITIZENSHIP_OPTIONS = [
  { value: "WNI", label: "Warga Negara Indonesia (WNI)" },
  { value: "WNA", label: "Warga Negara Asing (WNA)" },
  { value: "Badan Usaha Dalam Negeri", label: "Badan Usaha Dalam Negeri" },
  { value: "Badan Usaha Asing", label: "Badan Usaha Asing" },
] as const;

export const IDENTITY_TYPES = [
  { value: "KTP", label: "KTP" },
  { value: "Paspor", label: "Paspor" },
  { value: "NPWP", label: "NPWP" },
] as const;

export const GENDER_OPTIONS = [
  { value: "Laki-laki", label: "Laki-laki" },
  { value: "Perempuan", label: "Perempuan" },
] as const;

export const PURPOSE_OPTIONS = [
  "Dokumentasi Riwayat Kredit",
  "Pengajuan Kredit Baru",
  "Keperluan Melamar Pekerjaan",
  "Pencocokan Data Fasilitas",
  "Lainnya",
] as const;

export const PROVINCE_CITIES: Record<string, readonly string[]> = {
  "DKI JAKARTA": [
    "Kota Jakarta Pusat",
    "Kota Jakarta Selatan",
    "Kota Jakarta Barat",
    "Kota Jakarta Timur",
    "Kota Jakarta Utara",
  ],
  "JAWA BARAT": [
    "Kota Bandung",
    "Kota Bekasi",
    "Kota Bogor",
    "Kota Depok",
    "Kabupaten Bandung",
  ],
  "JAWA TENGAH": [
    "Kota Semarang",
    "Kota Surakarta",
    "Kabupaten Banyumas",
    "Kabupaten Sleman",
  ],
  "JAWA TIMUR": [
    "Kota Surabaya",
    "Kota Malang",
    "Kabupaten Sidoarjo",
    "Kabupaten Gresik",
  ],
  BANTEN: [
    "Kota Tangerang",
    "Kota Tangerang Selatan",
    "Kota Serang",
    "Kabupaten Tangerang",
  ],
};

export const PROVINCE_OPTIONS = Object.keys(PROVINCE_CITIES);

export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/jpeg", "image/jpg", "image/png"]);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png)$/i;

export function validateWalkinDocument(file: File): string | null {
  const hasValidMime = ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase());
  const hasValidExt = ALLOWED_IMAGE_EXT.test(file.name);
  if (!hasValidMime && !hasValidExt) {
    return "Format berkas harus .jpg, .jpeg, atau .png.";
  }
  if (file.size > MAX_DOCUMENT_BYTES) {
    return "Ukuran berkas maksimal 4 MB.";
  }
  return null;
}

const CAPTCHA_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

export function generateCaptchaCode(previous?: string): string {
  let next = "";
  for (let i = 0; i < 6; i += 1) {
    const idx = Math.floor(Math.random() * CAPTCHA_CHARS.length);
    next += CAPTCHA_CHARS[idx];
  }
  if (previous && next === previous) {
    return `${next.slice(0, 5)}K`;
  }
  return next;
}

export function generateSimulatedRegistrationCode(
  jenisDebitur: string,
  now: number,
): string {
  const debtorCode =
    jenisDebitur === "Badan Usaha"
      ? "BU"
      : jenisDebitur === "Debitur Meninggal Dunia"
        ? "MD"
        : "PS";
  const date = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    timeZone: "Asia/Jakarta",
  })
    .format(now)
    .replaceAll("/", "");
  const seq = Array.from({ length: 14 }, () =>
    Math.floor(Math.random() * 10),
  ).join("");
  return `WI/${debtorCode}/DPLK/${date}/${seq}`;
}

const registrationDeadline = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function formatDeadline(timestamp: number): string {
  const parts = Object.fromEntries(
    registrationDeadline
      .formatToParts(timestamp)
      .map(({ type, value }) => [type, value]),
  );
  return `${parts.day} ${parts.month} ${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`.toUpperCase();
}
