import type { CSSProperties } from "react";

export type LandingModuleId =
  "ketik" | "pdkt" | "telefun" | "ktp" | "sidak" | "tna";

export type LandingModule = {
  id: LandingModuleId;
  code: string;
  fullName: string;
  use: string;
  description: string;
};

/** Public landing copy for the six modules, in workflow order. */
export const LANDING_MODULES: readonly LandingModule[] = [
  {
    id: "ketik",
    code: "KETIK",
    fullName: "Kelas Etika & Trik Komunikasi",
    use: "Simulasi chat",
    description:
      "Tulis balasan untuk konsumen, lalu tinjau umpan balik tentang kejelasan dan empati dalam jawaban Anda.",
  },
  {
    id: "pdkt",
    code: "PDKT",
    fullName: "Paham Dulu Kasih Tanggapan",
    use: "Simulasi email",
    description:
      "Baca email konsumen, susun balasan, lalu tinjau hasil penilaian setelah mengirimnya.",
  },
  {
    id: "telefun",
    code: "TELEFUN",
    fullName: "Telephone Fun",
    use: "Simulasi telepon",
    description:
      "Dengarkan konsumen dan jawab dengan suara Anda. Latih cara menggali masalah dan menawarkan solusi.",
  },
  {
    id: "ktp",
    code: "KTP",
    fullName: "Kotak Tool Profil",
    use: "Profil peserta",
    description:
      "Impor profil peserta dan perbarui data tim sebelum pelatihan.",
  },
  {
    id: "sidak",
    code: "SIDAK",
    fullName: "Sistem Informasi Data Analisis Kualitas",
    use: "Analisis kualitas",
    description:
      "Bandingkan skor audit antartim dan temukan masalah yang berulang.",
  },
  {
    id: "tna",
    code: "TNA",
    fullName: "Training Needs Analysis",
    use: "Kebutuhan pelatihan",
    description:
      "Admin dan trainer meninjau hasil audit untuk menyusun rencana pelatihan tiap tim.",
  },
];

/** `--channel` drives every module-coloured accent in landing.css. */
export const channelStyle = (id: LandingModuleId) =>
  ({ "--channel": `var(--${id})` }) as CSSProperties;

/** Sets arbitrary CSS custom properties used by the stage animations. */
export const cssVars = (vars: Record<string, string>) => vars as CSSProperties;
