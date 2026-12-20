import { supabase } from "./supabase";
import { useAuthStore } from "../store/authStore";
import { normalizeProfileStatus } from "./profile";
import { normalizeRole, type UserProfile } from "@trainers/types";

/**
 * Route guards reuse a profile read less than 60 seconds ago for the same
 * account, the same window the API's login check uses
 * (`apps/api/src/lib/auth-cache.ts`, Fajar's decision 2026-12-09), so moving
 * between pages does not wait for Supabase each time. The API still checks
 * every request. Forgotten on logout (`clearAuthLocalState`).
 */
const RECENT_PROFILE_MS = 60_000;

let recent: { userId: string; profile: UserProfile; readAt: number } | null =
  null;
let inFlight: {
  userId: string;
  promise: Promise<UserProfile | null>;
} | null = null;

export function forgetRecentAuthProfile(): void {
  recent = null;
  inFlight = null;
}

/** For route guards: a profile read in the last 60 s, or a fresh read. */
export async function fetchRecentAuthProfile(
  userId: string,
): Promise<UserProfile | null> {
  if (
    recent &&
    recent.userId === userId &&
    Date.now() - recent.readAt < RECENT_PROFILE_MS
  ) {
    return recent.profile;
  }
  if (inFlight && inFlight.userId === userId) return inFlight.promise;
  return fetchAuthProfile(userId);
}

/** Always reads the profile from Supabase. */
export async function fetchAuthProfile(
  userId: string,
): Promise<UserProfile | null> {
  const promise = readAuthProfile(userId);
  inFlight = { userId, promise };
  try {
    return await promise;
  } finally {
    if (inFlight?.promise === promise) inFlight = null;
  }
}

async function readAuthProfile(userId: string): Promise<UserProfile | null> {
  // "*" so a database without a newer column (is_deleted, active_until)
  // still loads the profile instead of failing the whole sign-in.
  const { data } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle<UserProfile>();
  let profile = data;

  const role = normalizeRole(profile?.role);
  if (profile && !role) profile = null;
  if (profile && role) {
    profile.role = role;
    profile.status = normalizeProfileStatus(
      profile.status,
    ) as UserProfile["status"];
    useAuthStore.getState().setProfile(profile);
    localStorage.setItem("auth_profile", JSON.stringify(profile));
    recent = { userId, profile, readAt: Date.now() };
  } else {
    recent = null;
    useAuthStore.getState().setProfile(null);
    localStorage.removeItem("auth_profile");
  }

  return profile;
}
