import { createRoute } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import { rootRoute } from "./root";
import { guardStaffHome, requireCapability } from "./guards";

const DashboardPage = lazy(() => import("../routes/dashboard"));
const DashboardUsers = lazy(() => import("../routes/dashboard/users"));
const DashboardUserDetail = lazy(
  () => import("../routes/dashboard/user-detail"),
);
const DashboardAccessGroups = lazy(
  () => import("../routes/dashboard/access-groups"),
);
const DashboardAccessApproval = lazy(
  () => import("../routes/dashboard/access-approval"),
);
const DashboardActivities = lazy(
  () => import("../routes/dashboard/activities"),
);
const DashboardKegiatan = lazy(() => import("../routes/dashboard/kegiatan"));
const DashboardPracticeLimits = lazy(
  () => import("../routes/dashboard/practice-limits"),
);

const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard",
  component: DashboardPage,
  beforeLoad: guardStaffHome(),
});

const dashboardUsersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/users",
  component: DashboardUsers,
  beforeLoad: requireCapability("admin.users"),
});

const dashboardUserDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/users/$id",
  component: DashboardUserDetail,
  beforeLoad: requireCapability("admin.users"),
});

const dashboardAccessGroupsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/access-groups",
  component: DashboardAccessGroups,
  beforeLoad: requireCapability("admin.accessGroups"),
});

const dashboardAccessApprovalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/access-approval",
  component: DashboardAccessApproval,
  beforeLoad: requireCapability("admin.leaderAccess"),
});

const dashboardPracticeLimitsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/batas-latihan",
  component: DashboardPracticeLimits,
  beforeLoad: requireCapability("practice.limits.manage"),
});

const dashboardActivitiesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/activities",
  component: DashboardActivities,
  beforeLoad: requireCapability("admin.activityLogs.read"),
});

const dashboardKegiatanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/dashboard/kegiatan",
  component: DashboardKegiatan,
  beforeLoad: requireCapability("kegiatan.manage"),
});

export const dashboardRoutes = [
  dashboardRoute,
  dashboardUsersRoute,
  dashboardUserDetailRoute,
  dashboardPracticeLimitsRoute,
  dashboardAccessGroupsRoute,
  dashboardAccessApprovalRoute,
  dashboardActivitiesRoute,
  dashboardKegiatanRoute,
] as const;
