import { createRoute, redirect } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import { can, type AgentKtpSelf } from "@trainers/types";
import { supabase } from "../lib/supabase";
import { fetchRecentAuthProfile } from "../lib/fetchAuthProfile";
import { fetchApi } from "../hooks/useApi";
import {
  validateSidakScopeSearch,
  type SidakScopeSearch,
} from "../hooks/useSidakScope";
import { validateSidakAgentsSearch } from "../utils/sidakAgentList";
import { validateAgentDetailSearch } from "../components/sidak/sidak-agent-detail-tabs.constants";
import { rootRoute } from "./root";
import { requireCapability } from "./guards";

const SidakIndexRedirect = lazy(() => import("../routes/sidak/index"));
const SidakDashboard = lazy(() => import("../routes/sidak/dashboard"));
const SidakForecast = lazy(() => import("../routes/sidak/forecast"));
const SidakInput = lazy(() => import("../routes/sidak/input"));
const SidakHeatmap = lazy(() => import("../routes/sidak/heatmap"));
const SidakRanking = lazy(() => import("../routes/sidak/ranking"));
const SidakSettings = lazy(() => import("../routes/sidak/settings"));
const SidakPeriods = lazy(() => import("../routes/sidak/periods"));
const SidakJadwalShifting = lazy(
  () => import("../routes/sidak/jadwal-shifting"),
);
const SidakAgents = lazy(() => import("../routes/sidak/agents"));
const SidakAgentDetail = lazy(() => import("../routes/sidak/agents.$id"));
const SidakSaya = lazy(() => import("../routes/sidak/saya"));
const SidakReportsData = lazy(() => import("../routes/sidak/reports-data"));

/**
 * Staff need `sidak.view`. An agent (`sidak.self.read`) may open only their
 * own linked participant; any other ID goes to their own page, and an
 * unlinked account or failed lookup to `/sidak/saya` (which explains it).
 * The API enforces the same scope; this guard keeps the URL honest.
 */
async function guardAgentDetail(id: string) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw redirect({ to: "/" });
  const profile = await fetchRecentAuthProfile(session.user.id);
  if (!can(profile?.role, "sidak.self.read"))
    return requireCapability("sidak.view")();
  await requireCapability("sidak.self.read")();
  const own = await fetchApi<AgentKtpSelf>("/profiler/me").catch(() => null);
  if (!own?.linked) throw redirect({ to: "/sidak/saya", replace: true });
  if (own.peserta.id !== id)
    throw redirect({
      to: "/sidak/agents/$id",
      params: { id: own.peserta.id },
      replace: true,
    });
}

const sidakRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak",
  component: SidakIndexRedirect,
  validateSearch: validateSidakScopeSearch,
  beforeLoad: requireCapability("sidak.landing"),
});

const sidakDashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/dashboard",
  component: SidakDashboard,
  validateSearch: validateSidakScopeSearch,
  beforeLoad: requireCapability("sidak.view"),
});

const sidakForecastRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/forecast",
  component: SidakForecast,
  validateSearch: validateSidakScopeSearch,
  beforeLoad: requireCapability("sidak.view"),
});

const sidakInputRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/input",
  component: SidakInput,
  beforeLoad: requireCapability("sidak.config.manage"),
});

const sidakRankingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/ranking",
  component: SidakRanking,
  // Cakupan bersama SIDAK (`layanan`, `tahun`, `dari`, `sampai`, `tim`).
  // Tautan lama memakai `service_type`/`year`; keduanya dipetakan ke kunci
  // cakupan lalu dibuang supaya URL hanya punya satu bentuk.
  validateSearch: (search: Record<string, unknown>): SidakScopeSearch =>
    validateSidakScopeSearch({
      layanan: search.service_type,
      tahun: search.year,
      ...search,
    }),
  beforeLoad: requireCapability("sidak.view"),
});

const sidakSettingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/settings",
  component: SidakSettings,
  beforeLoad: requireCapability("sidak.config.manage"),
});

const sidakPeriodsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/periods",
  component: SidakPeriods,
  beforeLoad: requireCapability("sidak.config.manage"),
});

const sidakHeatmapRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/heatmap",
  component: SidakHeatmap,
  validateSearch: validateSidakScopeSearch,
  // Admin/trainer (semua data) + leader (hanya scope tim-nya). Leader tetap
  // harus punya modul SIDAK disetujui — tiga lapis: nav, beforeLoad, backend.
  beforeLoad: requireCapability("sidak.view"),
});

const sidakJadwalShiftingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/jadwal-shifting",
  component: SidakJadwalShifting,
  // `validateSearch` memindahkan parameter dari URL ke state halaman supaya
  // deep link bisa dibagikan dan di-back-forward.
  //
  // Dua format tampilan disimpan terpisah: `date`+`channel` untuk format
  // "hari ini", `month`+`section` untuk kalender. Masing-masing divalidasi
  // bentuknya di sini — nilai yang tidak dikenal DIABAIKAN, bukan diteruskan
  // apa adanya ke state, supaya URL yang diedit tangan tidak bisa memasukkan
  // bentuk yang tidak pernah divalidasi lagi di halaman.
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    date?: string;
    view?: "today" | "calendar";
    channel?: string;
    month?: string;
    section?: string;
  } => {
    const validated: {
      date?: string;
      view?: "today" | "calendar";
      channel?: string;
      month?: string;
      section?: string;
    } = {};

    if (
      typeof search.date === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(search.date)
    ) {
      validated.date = search.date;
    }
    if (search.view === "calendar" || search.view === "today") {
      // `today` tidak ditulis balik ke URL: itu nilai default, jadi URL
      // tetap pendek tanpa kehilangan apa pun.
      if (search.view === "calendar") validated.view = "calendar";
    }
    const slug = /^[a-z][a-z-]{0,23}$/;
    if (typeof search.channel === "string" && slug.test(search.channel)) {
      validated.channel = search.channel;
    }
    if (typeof search.section === "string" && slug.test(search.section)) {
      validated.section = search.section;
    }
    if (
      typeof search.month === "string" &&
      /^\d{4}-(0[1-9]|1[0-2])$/.test(search.month)
    ) {
      validated.month = search.month;
    }

    return validated;
  },
  // Hanya `admin` + `trainer`. Guard ini untuk navigasi/UX; penegakan yang
  // sebenarnya ada di backend `requireCapability("telefun.use")`.
  beforeLoad: requireCapability("sidak.schedule.read"),
});

const sidakAgentsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/agents",
  component: SidakAgents,
  // Cakupan bersama SIDAK + `status` (mis. `?status=below` dari Beranda).
  validateSearch: validateSidakAgentsSearch,
  beforeLoad: requireCapability("sidak.view"),
});

/** Agent self view; staff use `/sidak/agents/$id`. */
const sidakSayaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/saya",
  component: SidakSaya,
  beforeLoad: requireCapability("sidak.self.read"),
});

const sidakAgentDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/agents/$id",
  component: SidakAgentDetail,
  validateSearch: validateAgentDetailSearch,
  beforeLoad: ({ params }) => guardAgentDetail(params.id),
});

const sidakReportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/reports",
  beforeLoad: () => {
    throw redirect({ to: "/sidak/reports-data", replace: true });
  },
});

const sidakReportsDataRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/reports-data",
  component: SidakReportsData,
  validateSearch: validateSidakScopeSearch,
  beforeLoad: requireCapability("sidak.reports.view"),
});

const sidakReportsAiRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/sidak/reports-ai",
  beforeLoad: () => {
    throw redirect({ to: "/sidak/reports-data", replace: true });
  },
});

export const sidakRoutes = [
  sidakRoute,
  sidakDashboardRoute,
  sidakForecastRoute,
  sidakInputRoute,
  sidakRankingRoute,
  sidakSettingsRoute,
  sidakPeriodsRoute,
  sidakHeatmapRoute,
  sidakJadwalShiftingRoute,
  sidakAgentsRoute,
  sidakAgentDetailRoute,
  sidakSayaRoute,
  sidakReportsRoute,
  sidakReportsDataRoute,
  sidakReportsAiRoute,
] as const;
