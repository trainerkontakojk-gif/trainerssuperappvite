import { can, normalizeRole, type Capability } from "@trainers/types";
import {
  BarChart3,
  ClipboardList,
  IdCard,
  LayoutDashboard,
  Mail,
  MessageSquare,
  MonitorPlay,
  Phone,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface AppModuleConfig {
  id: string;
  title: string;
  shortTitle: string;
  expandedTitle: string;
  description: string;
  href: string;
  icon: LucideIcon;
  accentClassName: string;
  accentSoftClassName: string;
  capability?: Capability;
  /** Label navigasi shell (sidebar, drawer, tab bar). Default: `shortTitle`. */
  navLabel?: string;
  /** Fungsi singkat di bawah label navigasi. */
  navDescription?: string;
  /** Prefix path yang menandai modul aktif bila berbeda dari `href`. */
  activePrefix?: string;
  /** Grup navigasi shell; lihat `buildNavModel` di `nav-config.ts`. */
  group?: "beranda" | "latihan" | "kualitas";
}

export const APP_MODULES: AppModuleConfig[] = [
  {
    id: "dashboard",
    navLabel: "Beranda",
    navDescription: "Ringkasan & tindakan",
    group: "beranda",
    title: "Unified Dashboard",
    shortTitle: "Dashboard",
    expandedTitle: "Unified Dashboard",
    description:
      "Pusat kendali untuk memantau performa, aktivitas, dan prioritas kerja harian.",
    href: "/dashboard",
    // Staff only: agents land on SIDAK saya instead (see getHomePath).
    capability: "sidak.read",
    icon: LayoutDashboard,
    accentClassName: "text-indigo-600",
    accentSoftClassName: "bg-indigo-100",
  },
  {
    id: "ketik",
    navLabel: "KETIK",
    navDescription: "Simulasi chat",
    group: "latihan",
    title: "KETIK",
    shortTitle: "Ketik",
    expandedTitle: "Kelas Etika & Trik Komunikasi",
    description:
      "Simulasi chat layanan untuk melatih komunikasi tertulis yang empatik dan solutif.",
    href: "/ketik",
    icon: MessageSquare,
    accentClassName: "text-emerald-600",
    accentSoftClassName: "bg-emerald-100",
  },
  {
    id: "pdkt",
    navLabel: "PDKT",
    navDescription: "Simulasi email",
    group: "latihan",
    title: "PDKT",
    shortTitle: "PDKT",
    expandedTitle: "Paham Dulu Kasih Tanggapan",
    description:
      "Workspace korespondensi email untuk standardisasi tanggapan layanan konsumen.",
    href: "/pdkt",
    icon: Mail,
    accentClassName: "text-sky-600",
    accentSoftClassName: "bg-sky-100",
    capability: "pdkt.use",
  },
  {
    id: "telefun",
    navLabel: "TELEFUN",
    navDescription: "Simulasi telepon",
    group: "latihan",
    title: "TELEFUN",
    shortTitle: "Telefun",
    expandedTitle: "Telephone Fun",
    description:
      "Simulasi komunikasi suara untuk melatih percakapan telepon yang presisi dan profesional.",
    href: "/telefun",
    icon: Phone,
    accentClassName: "text-violet-600",
    accentSoftClassName: "bg-violet-100",
    capability: "telefun.use",
  },
  {
    id: "klasik",
    navLabel: "KLASIK",
    navDescription: "Simulasi SLIK",
    group: "latihan",
    title: "KLASIK",
    shortTitle: "Klasik",
    expandedTitle: "Kelas Layanan & Simulasi SLIK",
    description:
      "Latihan melayani pemohon SLIK secara tatap muka dan memverifikasi data permohonan iDeb.",
    href: "/klasik",
    icon: IdCard,
    accentClassName: "text-lime-700",
    accentSoftClassName: "bg-lime-100",
    capability: "klasik.landing",
  },
  {
    id: "ruang-nonton",
    navLabel: "Ruang nonton",
    navDescription: "Tonton latihan",
    group: "latihan",
    title: "Ruang nonton",
    shortTitle: "Ruang nonton",
    expandedTitle: "Ruang nonton",
    description: "Menonton simulasi peserta secara langsung.",
    href: "/ruang-nonton",
    icon: MonitorPlay,
    accentClassName: "text-foreground",
    accentSoftClassName: "bg-muted",
    // Menu hanya untuk pengelola ruang; leader dan agen menonton lewat tautan
    // dari trainer. Rutenya tetap memakai `live.rooms.watch`.
    capability: "live.rooms.manage",
  },
  {
    id: "profiler",
    navLabel: "KTP",
    navDescription: "Profil agen & peserta",
    group: "kualitas",
    title: "KTP / Profiler",
    shortTitle: "KTP",
    expandedTitle: "Kotak Tool Profil",
    description:
      "Database profil agen dan peserta untuk operasional training yang lebih rapi dan terstruktur.",
    href: "/profiler",
    icon: Users,
    accentClassName: "text-amber-600",
    accentSoftClassName: "bg-amber-100",
    capability: "profiler.landing",
  },
  {
    // Agent self view of SIDAK; staff get `qa-analyzer` below.
    id: "sidak-saya",
    navLabel: "SIDAK",
    navDescription: "Hasil QA saya",
    group: "kualitas",
    title: "SIDAK saya",
    shortTitle: "SIDAK",
    expandedTitle: "Sistem Informasi Data Analisis Kualitas",
    description: "Detail QA Anda sendiri: skor, tren, temuan, dan simulasi.",
    href: "/sidak/saya",
    // `/sidak/saya` opens `/sidak/agents/<own id>`; keep the item active there.
    activePrefix: "/sidak",
    icon: BarChart3,
    accentClassName: "text-rose-600",
    accentSoftClassName: "bg-rose-100",
    capability: "sidak.self.read",
  },
  {
    // Agent self view of KTP; staff get `profiler` above.
    id: "ktp-saya",
    navLabel: "KTP",
    navDescription: "Profil saya",
    group: "kualitas",
    title: "KTP saya",
    shortTitle: "KTP",
    expandedTitle: "Kotak Tool Profil",
    description: "Data profil peserta milik Anda, hanya-baca.",
    href: "/profiler/saya",
    icon: Users,
    accentClassName: "text-amber-600",
    accentSoftClassName: "bg-amber-100",
    capability: "profiler.self.read",
  },
  {
    id: "qa-analyzer",
    navLabel: "SIDAK",
    navDescription: "Analitik kualitas QA",
    group: "kualitas",
    title: "SIDAK",
    shortTitle: "SIDAK",
    expandedTitle: "Sistem Informasi Data Analisis Kualitas",
    description:
      "Analytics kualitas untuk membaca pola temuan, ranking, dan area perbaikan lintas tim.",
    href: "/sidak",
    icon: BarChart3,
    accentClassName: "text-rose-600",
    accentSoftClassName: "bg-rose-100",
    capability: "sidak.landing",
  },
  {
    id: "tna",
    navLabel: "TNA",
    navDescription: "Prioritas coaching agen",
    group: "kualitas",
    title: "TNA",
    shortTitle: "TNA",
    expandedTitle: "Training Needs Analysis",
    description: "Agen yang perlu coaching atau dipantau, dan rencana pelatihan.",
    href: "/tna",
    icon: ClipboardList,
    capability: "tna.read",
    accentClassName: "text-module-tna",
    accentSoftClassName: "bg-[var(--module-tna-bg)]",
  },
];

export function normalizeRoleLabel(raw?: string | null) {
  const role = normalizeRole(raw);
  return role ? role.charAt(0).toUpperCase() + role.slice(1) : "User";
}

/** First page after sign-in: agents open SIDAK saya, everyone else Beranda. */
export function getHomePath(
  role: string | undefined | null,
): "/sidak/saya" | "/dashboard" {
  return isCapabilityAllowed(role, "sidak.self.read")
    ? "/sidak/saya"
    : "/dashboard";
}

export function isCapabilityAllowed(
  role: string | undefined | null,
  capability: Capability = "dashboard.view",
) {
  return can(normalizeRole(role), capability);
}
