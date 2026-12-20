import { createRootRoute } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import { DashboardLayout } from "../components/Layout";

const NotFoundPage = lazy(() => import("../routes/not-found"));

export const rootRoute = createRootRoute({
  component: DashboardLayout,
  notFoundComponent: NotFoundPage,
});
