import { redirect, isRedirect } from "@tanstack/react-router";
import {
  can,
  isAccountExpired,
  LEADER_APPROVAL_MODULE,
  type Capability,
} from "@trainers/types";
import { supabase } from "../lib/supabase";
import {
  fetchAuthProfile,
  fetchRecentAuthProfile,
} from "../lib/fetchAuthProfile";
import { signOutLocalSession } from "../lib/session-logout";
import { fetchApi } from "../hooks/useApi";
import { getHomePath } from "../lib/app-config";

/** Past its masa aktif: sign out and say why on the login page. */
async function endExpiredSession(): Promise<never> {
  await signOutLocalSession({
    markLoggedOut: false,
    redirectTo: "/?auth=login&message=expired",
  });
  throw redirect({ to: "/" });
}

export function guardWaitingApproval() {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) return;

    const profile = await fetchAuthProfile(session.user.id);
    if (profile?.is_deleted || profile?.status === "inactive") {
      throw redirect({ to: "/" });
    }
    if (isAccountExpired(profile?.active_until)) await endExpiredSession();
    if (profile?.status === "active") {
      throw redirect({ to: getHomePath(profile.role) });
    }
  };
}

export function guardResetPassword() {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      throw redirect({ to: "/" });
    }
  };
}

/** Signed in only: pages a not-yet-active account may still use. */
export function requireSession() {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      throw redirect({ to: "/" });
    }
  };
}

/**
 * App pages need an active account, the same rule the API applies
 * (`apps/api/src/middleware/auth.ts`): `pending` or an unknown status waits
 * for approval, a deleted or inactive account leaves, an expired one ends.
 */
async function requireActiveProfile(
  profile: Awaited<ReturnType<typeof fetchAuthProfile>>,
) {
  if (!profile) throw redirect({ to: "/" });
  if (profile.is_deleted || profile.status === "inactive")
    throw redirect({ to: "/waiting-approval" });
  if (isAccountExpired(profile.active_until)) await endExpiredSession();
  if (profile.status !== "active") throw redirect({ to: "/waiting-approval" });
  return profile;
}

export function requireAuth() {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/" });
    await requireActiveProfile(await fetchRecentAuthProfile(session.user.id));
  };
}

/** Beranda is staff-only; an agent's home is their own SIDAK page. */
export function guardStaffHome() {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/" });
    const profile = await requireActiveProfile(
      await fetchRecentAuthProfile(session.user.id),
    );
    const home = getHomePath(profile.role);
    if (home !== "/dashboard") throw redirect({ to: home, replace: true });
  };
}

export function requireCapability(capability: Capability) {
  return async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) throw redirect({ to: "/" });
    try {
      const profile = await requireActiveProfile(
        await fetchRecentAuthProfile(session.user.id),
      );
      if (!can(profile.role, capability))
        throw redirect({ to: "/unauthorized" });
      const module = LEADER_APPROVAL_MODULE[capability];
      if (module && profile.role === "leader") {
        const access =
          await fetchApi<Record<string, { status: string }>>(
            "/me/access-status",
          );
        if (access[module]?.status !== "approved")
          throw redirect({ to: module === "ktp" ? "/profiler" : "/sidak" });
      }
    } catch (error: unknown) {
      if (isRedirect(error)) throw error;
      console.error("Auth revalidation error:", error);
      throw redirect({ to: "/unauthorized" });
    }
  };
}

/**
 * Statistik, Slide, dan Ekspor kini tab di workspace `/profiler`
 * (`?view=`). Route lama tetap ada sebagai deep link dan diteruskan ke tab
 * yang sesuai. `searchStr` dibaca mentah supaya nama batch tidak di-parse
 * ulang menjadi angka/JSON.
 */
export const redirectToProfilerView =
  (view: "statistik" | "slide" | "ekspor") =>
  ({ location }: { location: { searchStr: string } }) => {
    const params = new URLSearchParams(location.searchStr);
    const batch = params.get("batch");
    const participant = params.get("participant");
    const search: Record<string, string> = {};
    if (batch) {
      search.batch = batch;
      search.view = view;
      if (view === "slide" && participant) search.participant = participant;
    }
    throw redirect({ to: "/profiler", search, replace: true });
  };
