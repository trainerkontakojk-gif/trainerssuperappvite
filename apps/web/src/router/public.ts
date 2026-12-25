import { createRoute } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import {
  TRAINER_ACTIVITY_PROGRAMS,
  type TrainerActivityProgram,
} from "@trainers/types";
import { rootRoute } from "./root";
import {
  guardResetPassword,
  guardWaitingApproval,
  requireSession,
} from "./guards";

const IndexPage = lazy(() => import("../routes/index"));
const KegiatanPage = lazy(() => import("../routes/kegiatan"));
const GuestLiveRoomPage = lazy(() => import("../routes/ruang-nonton/tamu"));
const AccountPage = lazy(() => import("../routes/account"));
const AuthCallbackPage = lazy(() => import("../routes/auth-callback"));
const UnauthorizedPage = lazy(() => import("../routes/unauthorized"));
const WaitingApprovalPage = lazy(() => import("../routes/waiting-approval"));
const ResetPasswordPage = lazy(() => import("../routes/reset-password"));

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: IndexPage,
});

function isKnownKegiatanProgram(
  value: unknown,
): value is TrainerActivityProgram {
  return (
    typeof value === "string" &&
    TRAINER_ACTIVITY_PROGRAMS.some((program) => program.value === value)
  );
}

const kegiatanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/kegiatan",
  validateSearch: (search: Record<string, unknown>) => {
    const yearValue = Number(search.tahun);
    const year =
      Number.isInteger(yearValue) && yearValue >= 2020 && yearValue <= 2100
        ? yearValue
        : undefined;
    const program = isKnownKegiatanProgram(search.program)
      ? search.program
      : undefined;
    return {
      ...(year === undefined ? {} : { tahun: year }),
      ...(program ? { program } : {}),
    };
  },
  component: KegiatanPage,
});

/** Live room for guests without an account; the key is in the URL fragment. */
const guestLiveRoomRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ruang-tamu",
  component: GuestLiveRoomPage,
});

const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/account",
  component: AccountPage,
  beforeLoad: requireSession(),
});

const waitingApprovalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/waiting-approval",
  component: WaitingApprovalPage,
  beforeLoad: guardWaitingApproval(),
});

const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reset-password",
  component: ResetPasswordPage,
  beforeLoad: guardResetPassword(),
});

const authCallbackRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/auth/callback",
  component: AuthCallbackPage,
});

const unauthorizedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/unauthorized",
  component: UnauthorizedPage,
});

/** Landing pages, open without sign-in. */
export const landingRoutes = [
  indexRoute,
  kegiatanRoute,
  guestLiveRoomRoute,
] as const;

/** Account and auth-flow pages. */
export const accountRoutes = [
  accountRoute,
  authCallbackRoute,
  waitingApprovalRoute,
  resetPasswordRoute,
  unauthorizedRoute,
] as const;
