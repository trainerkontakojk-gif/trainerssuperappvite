import { normalizeRole, type Capability, type Role } from "@trainers/types";
import {
  Shield,
  UserCheck,
  Layers,
  Activity,
  History,
  Gauge,
  Images,
  type LucideIcon,
} from "lucide-react";
import { APP_MODULES, isCapabilityAllowed } from "../../lib/app-config";

/**
 * Sub-halaman SIDAK di sidebar. `/sidak` sendiri tidak punya halaman: route
 * itu membuka Dashboard.
 */
export const SIDAK_CHILDREN: readonly (NavChild & {
  capability?: Capability;
})[] = [
  {
    to: "/sidak/dashboard",
    label: "Dashboard",
  },
  {
    to: "/sidak/ranking",
    label: "Ranking",
  },
  {
    // Volume temuan ketidaksesuaian per hari. Admin/trainer melihat semua;
    // leader hanya scope tim-nya. Nama menu "QA" di dalam halaman bukan
    // berarti role `qa` punya akses.
    to: "/sidak/heatmap",
    label: "Heatmap",
    capability: "sidak.view",
  },
  {
    to: "/sidak/forecast",
    label: "Forecast",
  },
  {
    to: "/sidak/agents",
    label: "Agen",
  },
  {
    to: "/sidak/input",
    label: "Input temuan",
    capability: "sidak.config.manage" as const,
  },
  {
    to: "/sidak/periods",
    label: "Periode QA",
    capability: "sidak.config.manage" as const,
  },
  {
    to: "/sidak/settings",
    label: "Parameter QA",
    capability: "sidak.config.manage" as const,
  },
  {
    to: "/sidak/reports-data",
    label: "Laporan data",
    capability: "sidak.reports.view",
  },
  {
    // Read-only jadwal WFM. Role dibatasi admin+trainer di tiga lapis: nav ini,
    // route guard, dan `requireCapability` di backend. Leader/agent tidak termasuk —
    // jangan menambah role lain tanpa persetujuan Fajar.
    to: "/sidak/jadwal-shifting",
    label: "Jadwal shifting",
    capability: "sidak.schedule.read" as const,
  },
];

export const MANAGEMENT_LINKS = [
  {
    to: "/dashboard/users",
    label: "Pengguna",
    icon: Shield,
    capability: "admin.users" as const,
  },
  {
    to: "/dashboard/access-approval",
    label: "Persetujuan akses",
    icon: UserCheck,
    capability: "admin.leaderAccess" as const,
  },
  {
    to: "/dashboard/access-groups",
    label: "Grup akses",
    icon: Layers,
    capability: "admin.accessGroups" as const,
  },
  {
    to: "/dashboard/batas-latihan",
    label: "Batas latihan",
    icon: Gauge,
    capability: "practice.limits.manage" as const,
  },
  {
    to: "/dashboard/kegiatan",
    label: "Kelola kegiatan",
    icon: Images,
    capability: "kegiatan.manage" as const,
  },
  {
    to: "/monitoring",
    label: "Monitoring",
    icon: Activity,
    capability: "monitoring.read" as const,
  },
  {
    to: "/dashboard/activities",
    label: "Log aktivitas",
    icon: History,
    capability: "admin.activityLogs.read" as const,
  },
];

export type NavGroupId =
  | "beranda"
  | "latihan"
  | "kualitas"
  | "administrasi";

export interface NavChild {
  to: string;
  label: string;
  exactMatch?: boolean;
}

export interface NavItem {
  /** `APP_MODULES.id` untuk modul; path untuk tautan Administrasi. */
  id: string;
  label: string;
  description?: string;
  href: string;
  icon: LucideIcon;
  /** Prefix path untuk status aktif bila berbeda dari `href`. */
  activePrefix?: string;
  /** Token warna modul (`var(--module-*)`); kosong untuk Beranda/Administrasi. */
  moduleColor?: string;
  /** Sub-halaman yang lolos capability peran; membuat item bisa dilipat. */
  children?: NavChild[];
}

export interface NavGroup {
  id: NavGroupId;
  label: string;
  items: NavItem[];
}

export interface NavModel {
  /** Urutan tampil sidebar dan drawer. Grup kosong tidak disertakan. */
  groups: NavGroup[];
  /** Tab utama ponsel (tanpa "Lainnya"). */
  mobileTabs: NavItem[];
}

const MODULE_GROUPS: { id: NavGroupId; label: string }[] = [
  { id: "beranda", label: "Beranda" },
  { id: "latihan", label: "Latihan" },
  { id: "kualitas", label: "Kualitas & data" },
];

/** Urutan modul di dalam grupnya; modul yang tidak tercantum menyusul. */
const MODULE_ORDER = [
  "dashboard",
  "ketik",
  "pdkt",
  "telefun",
  "klasik",
  "ruang-nonton",
  "sidak-saya",
  "qa-analyzer",
  "tna",
  "profiler",
  "ktp-saya",
];

const MODULE_COLORS: Record<string, string> = {
  ketik: "var(--module-ketik)",
  pdkt: "var(--module-pdkt)",
  telefun: "var(--module-telefun)",
  klasik: "var(--module-klasik)",
  "qa-analyzer": "var(--module-sidak)",
  "sidak-saya": "var(--module-sidak)",
  "ktp-saya": "var(--module-profiler)",
  tna: "var(--module-tna)",
  profiler: "var(--module-profiler)",
};

/**
 * Tab utama ponsel per peran. Modul yang tidak diizinkan tetap tersaring oleh
 * capability, jadi daftar ini tidak memberi akses apa pun.
 */
const MOBILE_TAB_IDS: Record<Role, readonly string[]> = {
  admin: ["dashboard", "qa-analyzer", "tna", "ketik"],
  trainer: ["dashboard", "qa-analyzer", "tna", "ketik"],
  leader: ["dashboard", "qa-analyzer", "profiler", "ketik"],
  agent: ["sidak-saya", "ktp-saya", "ketik", "telefun", "pdkt"],
};

/**
 * Satu-satunya sumber navigasi shell. Sidebar, drawer, tab bar, dan Beranda
 * membaca model ini; jangan membuat daftar modul lokal di komponen.
 */
export function buildNavModel(role: string | null | undefined): NavModel {
  const allowed = (capability?: Capability) =>
    isCapabilityAllowed(role, capability);

  const allowedModules = APP_MODULES.filter((module) =>
    allowed(module.capability),
  ).sort((a, b) => orderIndex(a.id) - orderIndex(b.id));

  const toItem = (module: (typeof APP_MODULES)[number]): NavItem => ({
    id: module.id,
    label: module.navLabel ?? module.shortTitle,
    description: module.navDescription,
    href: module.href,
    activePrefix: module.activePrefix,
    icon: module.icon,
    moduleColor: MODULE_COLORS[module.id],
    children:
      module.id === "qa-analyzer"
        ? SIDAK_CHILDREN.filter((child) => allowed(child.capability)).map(
            ({ to, label, exactMatch }) => ({ to, label, exactMatch }),
          )
        : undefined,
  });

  const groups: NavGroup[] = MODULE_GROUPS.map(({ id, label }) => ({
    id,
    label,
    items: allowedModules
      .filter((module) => (module.group ?? "beranda") === id)
      .map(toItem),
  }));
  groups.push({
    id: "administrasi",
    label: "Administrasi",
    items: MANAGEMENT_LINKS.filter((link) => allowed(link.capability)).map(
      (link) => ({
        id: link.to,
        label: link.label,
        href: link.to,
        icon: link.icon,
      }),
    ),
  });

  const moduleItems = groups.flatMap((group) => group.items);
  const normalizedRole = normalizeRole(role);
  const tabIds = normalizedRole ? MOBILE_TAB_IDS[normalizedRole] : [];

  return {
    groups: groups.filter((group) => group.items.length > 0),
    mobileTabs: tabIds.flatMap(
      (id) => moduleItems.find((item) => item.id === id) ?? [],
    ),
  };
}

function orderIndex(id: string) {
  const index = MODULE_ORDER.indexOf(id);
  return index === -1 ? MODULE_ORDER.length : index;
}

export interface BreadcrumbSegment {
  label: string;
  href?: string; // undefined = current page (no link)
}

export function buildBreadcrumb(
  pathname: string,
  role?: string | null,
): BreadcrumbSegment[] {
  const crumbs: BreadcrumbSegment[] = [];

  if (pathname === "/dashboard") {
    return [{ label: "Beranda" }];
  }

  if (pathname === "/tna") return [{ label: "TNA" }];
  if (pathname === "/tna/efek") return [{ label: "TNA", href: "/tna" }, { label: "EFEK" }];
  if (pathname.startsWith("/tna/efek/")) {
    const label = pathname === "/tna/efek/impor"
      ? "Impor peserta"
      : pathname.startsWith("/tna/efek/program/")
        ? "Rincian program"
      : pathname === "/tna/efek/sesi/baru"
        ? "Sesi baru"
        : "Sesi pelatihan";
    return [
      { label: "TNA", href: "/tna" },
      { label: "EFEK", href: "/tna/efek" },
      { label },
    ];
  }
  if (pathname.startsWith("/tna/")) {
    const label =
      pathname === "/tna/parameter"
        ? "Detail parameter"
        : pathname.startsWith("/tna/kebutuhan/")
          ? "Kebutuhan"
          : pathname === "/tna/katalog"
            ? "Katalog program"
            : pathname === "/tna/hasil"
              ? "Hasil rencana"
              : pathname === "/tna/kelas"
                ? "Kebutuhan pelatihan"
                : pathname.startsWith("/tna/agen/")
                  ? "Detail agen"
                  : "Rencana";
    return [{ label: "TNA", href: "/tna" }, { label }];
  }

  // An agent's SIDAK is only their own detail; staff list links do not apply.
  if (
    pathname === "/sidak/saya" ||
    (isCapabilityAllowed(role, "sidak.self.read") &&
      pathname.startsWith("/sidak/agents/"))
  )
    return [{ label: "SIDAK saya" }];
  if (pathname === "/profiler/saya") return [{ label: "KTP saya" }];

  if (pathname.startsWith("/sidak")) {
    crumbs.push({ label: "SIDAK", href: "/sidak" });
    if (pathname === "/sidak")
      return crumbs.map((c, i) =>
        i === crumbs.length - 1 ? { ...c, href: undefined } : c,
      );
    if (pathname === "/sidak/dashboard") {
      crumbs.push({ label: "Dashboard" });
      return crumbs;
    }
    if (pathname === "/sidak/forecast") {
      crumbs.push({ label: "Forecast" });
      return crumbs;
    }
    if (pathname === "/sidak/input") {
      crumbs.push({ label: "Input temuan" });
      return crumbs;
    }
    if (pathname === "/sidak/ranking") {
      crumbs.push({ label: "Ranking" });
      return crumbs;
    }
    if (pathname === "/sidak/settings") {
      crumbs.push({ label: "Parameter QA" });
      return crumbs;
    }
    if (pathname === "/sidak/periods") {
      crumbs.push({ label: "Periode QA" });
      return crumbs;
    }
    if (pathname === "/sidak/jadwal-shifting") {
      crumbs.push({ label: "Jadwal shifting" });
      return crumbs;
    }
    if (pathname.startsWith("/sidak/agents/")) {
      crumbs.push({ label: "Agen", href: "/sidak/agents" });
      crumbs.push({ label: "Detail" });
      return crumbs;
    }
    if (pathname === "/sidak/agents") {
      crumbs.push({ label: "Agen" });
      return crumbs;
    }
    if (pathname.startsWith("/sidak/reports")) {
      crumbs.push({ label: "Laporan data" });
      return crumbs;
    }
    if (pathname === "/sidak/heatmap") {
      crumbs.push({ label: "Heatmap" });
      return crumbs;
    }
    crumbs.push({ label: pathname.split("/").pop() || "" });
    return crumbs;
  }

  if (pathname.startsWith("/ruang-nonton")) {
    return pathname === "/ruang-nonton"
      ? [{ label: "Ruang nonton" }]
      : [
          { label: "Ruang nonton", href: "/ruang-nonton" },
          { label: pathname.endsWith("/kendali") ? "Kendali" : "Tonton" },
        ];
  }
  if (pathname.startsWith("/ketik")) {
    return [{ label: "KETIK" }];
  }
  if (pathname === "/klasik") return [{ label: "KLASIK" }];
  if (pathname.startsWith("/pdkt")) {
    crumbs.push({ label: "PDKT", href: "/pdkt" });
    if (pathname === "/pdkt/history") {
      crumbs.push({ label: "Riwayat" });
      return crumbs;
    }
    return crumbs.map((c, i) =>
      i === crumbs.length - 1 ? { ...c, href: undefined } : c,
    );
  }
  if (pathname.startsWith("/telefun")) {
    crumbs.push({ label: "Telefun", href: "/telefun" });
    if (pathname === "/telefun/history") {
      crumbs.push({ label: "Riwayat" });
      return crumbs;
    }
    return crumbs.map((c, i) =>
      i === crumbs.length - 1 ? { ...c, href: undefined } : c,
    );
  }
  if (pathname.startsWith("/profiler")) {
    crumbs.push({ label: "KTP", href: "/profiler" });
    return crumbs.map((c, i) =>
      i === crumbs.length - 1 ? { ...c, href: undefined } : c,
    );
  }
  if (pathname === "/monitoring") {
    return [{ label: "Monitoring" }];
  }
  if (
    pathname === "/monitoring/biaya" ||
    pathname === "/monitoring/harga" ||
    pathname === "/monitoring/model" ||
    pathname === "/monitoring/pemakaian"
  ) {
    return [
      { label: "Monitoring", href: "/monitoring" },
      {
        label:
          pathname === "/monitoring/biaya"
            ? "Biaya AI"
            : pathname === "/monitoring/model"
              ? "Model"
              : pathname === "/monitoring/pemakaian"
                ? "Pemakaian akun"
                : "Harga & kurs",
      },
    ];
  }
  if (pathname.startsWith("/monitoring/biaya/")) {
    return [
      { label: "Monitoring", href: "/monitoring" },
      { label: "Biaya AI", href: "/monitoring/biaya" },
      { label: "Rincian pengguna" },
    ];
  }
  if (pathname.startsWith("/monitoring/sesi/")) {
    return [
      { label: "Monitoring", href: "/monitoring" },
      { label: "Riwayat", href: "/monitoring" },
      { label: "Detail sesi" },
    ];
  }
  if (pathname === "/account") {
    return [{ label: "Akun" }];
  }

  if (pathname === "/dashboard/users") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Pengguna" },
    ];
  }
  if (pathname.startsWith("/dashboard/users/")) {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Pengguna", href: "/dashboard/users" },
      { label: "Detail pengguna" },
    ];
  }
  if (pathname === "/dashboard/access-approval") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Persetujuan akses" },
    ];
  }
  if (pathname === "/dashboard/access-groups") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Grup akses" },
    ];
  }
  if (pathname === "/dashboard/batas-latihan") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Batas latihan" },
    ];
  }
  if (pathname === "/dashboard/kegiatan") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Kelola kegiatan" },
    ];
  }
  if (pathname === "/dashboard/activities") {
    return [
      { label: "Beranda", href: "/dashboard" },
      { label: "Log aktivitas" },
    ];
  }

  return [{ label: "Trainers SuperApp" }];
}
