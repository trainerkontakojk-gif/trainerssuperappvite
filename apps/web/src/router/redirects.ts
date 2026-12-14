import { createRoute, redirect } from "@tanstack/react-router";
import { rootRoute } from "./root";
import { redirectToProfilerView } from "./guards";

// Legacy Compatibility Redirect Routes
const qaAnalyzerRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/qa-analyzer",
  beforeLoad: () => {
    throw redirect({ to: "/sidak" });
  },
});

const qaAnalyzerWildcardRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/qa-analyzer/$",
  beforeLoad: ({ params }) => {
    throw redirect({ to: `/sidak/${(params as any)._splat}` as any });
  },
});

const dashboardMonitoringRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/monitoring",
  beforeLoad: () => {
    throw redirect({ to: "/monitoring" });
  },
});

const profilerDownloadRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/profiler/download",
  beforeLoad: redirectToProfilerView("ekspor"),
});

const pendingRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pending",
  beforeLoad: () => {
    throw redirect({ to: "/waiting-approval" });
  },
});

const previewProfilerSlidesRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/preview/profiler-slides",
  beforeLoad: redirectToProfilerView("slide"),
});

export const legacyRedirectRoutes = [
  qaAnalyzerRedirectRoute,
  qaAnalyzerWildcardRedirectRoute,
  dashboardMonitoringRedirectRoute,
  profilerDownloadRedirectRoute,
  pendingRedirectRoute,
  previewProfilerSlidesRedirectRoute,
] as const;
