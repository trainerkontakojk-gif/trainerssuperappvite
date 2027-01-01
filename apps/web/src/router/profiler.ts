import {
  createRoute,
  redirect,
  retainSearchParams,
} from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import { validateKtpSayaSearch } from "../routes/profiler/saya-search";
import { rootRoute } from "./root";
import { redirectToProfilerView, requireCapability } from "./guards";

const ProfilerLanding = lazy(() => import("../routes/profiler/index"));
const KtpSaya = lazy(() => import("../routes/profiler/saya"));

const profilerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler",
  component: ProfilerLanding,
  // Tahun yang dibuka ikut ke setiap tautan di dalam KTP. Hanya ada di URL bila
  // bukan tahun berjalan; `tahun_ktp: undefined` kembali ke tahun berjalan.
  search: {
    middlewares: [retainSearchParams<{ tahun_ktp?: number }>(["tahun_ktp"])],
  },
  beforeLoad: requireCapability("profiler.landing"),
});

/** Agent self view: own participant row, read-only. */
const profilerSayaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/saya",
  component: KtpSaya,
  validateSearch: validateKtpSayaSearch,
  beforeLoad: requireCapability("profiler.self.read"),
});

/** Daftar peserta kini satu: tab Peserta di workspace, mode Tabel. */
const profilerTableRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/table",
  beforeLoad: ({ location }: { location: { searchStr: string } }) => {
    const batch = new URLSearchParams(location.searchStr).get("batch");
    throw redirect({
      to: "/profiler",
      search: batch ? { batch, layout: "tabel" } : {},
      replace: true,
    });
  },
});

const profilerSlidesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/slides",
  beforeLoad: redirectToProfilerView("slide"),
});

const profilerAnalyticsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/analytics",
  beforeLoad: redirectToProfilerView("statistik"),
});

const profilerExportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/export",
  beforeLoad: redirectToProfilerView("ekspor"),
});

/**
 * Tambah, Impor, dan Kelola tim kini dibuka di dalam workspace `/profiler`
 * (`?view=tambah`, `?view=impor`, `?tim=1`); route lama tetap jalan.
 */
const redirectToProfilerTask =
  (task: "tambah" | "impor") =>
  ({ location }: { location: { searchStr: string } }) => {
    const batch = new URLSearchParams(location.searchStr).get("batch");
    throw redirect({
      to: "/profiler",
      search: batch ? { batch, view: task } : { view: task },
      replace: true,
    });
  };

const profilerAddRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/add",
  beforeLoad: redirectToProfilerTask("tambah"),
});

const profilerImportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/import",
  beforeLoad: redirectToProfilerTask("impor"),
});

const profilerTeamsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/teams",
  beforeLoad: () => {
    throw redirect({ to: "/profiler", search: { tim: 1 }, replace: true });
  },
});

export const profilerRoutes = [
  profilerRoute,
  profilerSayaRoute,
  profilerTableRoute,
  profilerSlidesRoute,
  profilerAnalyticsRoute,
  profilerExportRoute,
  profilerAddRoute,
  profilerImportRoute,
  profilerTeamsRoute,
] as const;
