import { createRouter } from "@tanstack/react-router";
import { RoutePending } from "./components/layout/PageTransition";
import { ErrorPage } from "./components/ErrorBoundary";
import { rootRoute } from "./router/root";
import { tnaRoutes } from "./router/tna";
import { accountRoutes, landingRoutes } from "./router/public";
import { dashboardRoutes } from "./router/dashboard";
import { profilerRoutes } from "./router/profiler";
import { sidakRoutes } from "./router/sidak";
import { practiceRoutes } from "./router/practice";
import { monitoringRoutes } from "./router/monitoring";
import { legacyRedirectRoutes } from "./router/redirects";

export {
  guardResetPassword,
  guardWaitingApproval,
  requireCapability,
} from "./router/guards";
export type {
  EfekReportSearch,
  EfekSessionSearch,
  TnaCatalogSearch,
  TnaResultsSearch,
} from "./router/tna";

const routeTree = rootRoute.addChildren([
  ...tnaRoutes,
  ...landingRoutes,
  ...dashboardRoutes,
  ...profilerRoutes,
  ...sidakRoutes,
  ...practiceRoutes,
  ...monitoringRoutes,
  ...accountRoutes,
  ...legacyRedirectRoutes,
]);

export const router = createRouter({
  routeTree,
  // Kerangka selama modul halaman dimuat (transisi antar halaman).
  defaultPendingComponent: RoutePending,
  // Tanpa ini router menampilkan "Something went wrong!" bawaannya.
  defaultErrorComponent: ErrorPage,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
