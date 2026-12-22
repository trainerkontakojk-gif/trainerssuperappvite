import { createRoute, redirect } from "@tanstack/react-router";
import { lazy } from "react";
import { can } from "@trainers/types";
import { supabase } from "../lib/supabase";
import { fetchRecentAuthProfile } from "../lib/fetchAuthProfile";
import { validateHistorySearch } from "../routes/monitoring/history-search";
import { validateBiayaSearch } from "../routes/monitoring/biaya-search";
import { rootRoute } from "./root";
import { requireCapability } from "./guards";

const MonitoringPage = lazy(() => import("../routes/monitoring"));
const MonitoringSessionPage = lazy(
  () => import("../routes/monitoring/SessionPage"),
);
const MonitoringBiayaUserPage = lazy(
  () => import("../routes/monitoring/BiayaUserPage"),
);

const monitoringRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring",
  beforeLoad: requireCapability("monitoring.read"),
  validateSearch: validateHistorySearch,
  component: MonitoringPage,
});

const monitoringUsageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/biaya",
  beforeLoad: requireCapability("monitoring.read"),
  validateSearch: validateBiayaSearch,
  component: () => <MonitoringPage section="usage" />,
});

const monitoringUsageUserRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/biaya/$pengguna",
  beforeLoad: requireCapability("monitoring.read"),
  validateSearch: validateBiayaSearch,
  component: MonitoringBiayaUserPage,
});

const monitoringSessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/sesi/$modul/$id",
  beforeLoad: requireCapability("monitoring.read"),
  component: MonitoringSessionPage,
});

const monitoringPricingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/harga",
  beforeLoad: async () => {
    await requireCapability("monitoring.read")();
    // Leader boleh membuka Monitoring tetapi tidak halaman Harga.
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const profile = session
      ? await fetchRecentAuthProfile(session.user.id)
      : null;
    if (!profile || !can(profile.role, "monitoring.pricing.read")) {
      throw redirect({ to: "/monitoring", replace: true });
    }
  },
  component: () => <MonitoringPage section="pricing" />,
});

const monitoringModelsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/model",
  beforeLoad: async () => {
    await requireCapability("monitoring.read")();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const profile = session
      ? await fetchRecentAuthProfile(session.user.id)
      : null;
    if (!profile || !can(profile.role, "monitoring.models.read")) {
      throw redirect({ to: "/monitoring", replace: true });
    }
  },
  component: () => <MonitoringPage section="models" />,
});

const monitoringAccountUsageRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/monitoring/pemakaian",
  beforeLoad: async () => {
    await requireCapability("monitoring.read")();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const profile = session
      ? await fetchRecentAuthProfile(session.user.id)
      : null;
    if (!profile || !can(profile.role, "monitoring.accountUsage.read")) {
      throw redirect({ to: "/monitoring", replace: true });
    }
  },
  component: () => <MonitoringPage section="accounts" />,
});

export const monitoringRoutes = [
  monitoringRoute,
  monitoringUsageRoute,
  monitoringUsageUserRoute,
  monitoringPricingRoute,
  monitoringModelsRoute,
  monitoringAccountUsageRoute,
  monitoringSessionRoute,
] as const;
