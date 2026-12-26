import type { UserProfile } from "@trainers/types";
import { getHomePath } from "../lib/app-config";

export function getAuthCallbackDestination(
  profile:
    (Pick<UserProfile, "status"> & Partial<Pick<UserProfile, "role">>) | null,
): "/sidak/saya" | "/dashboard" | "/waiting-approval" {
  return profile?.status === "active"
    ? getHomePath(profile.role)
    : "/waiting-approval";
}

export function getAuthCallbackError(
  error: Error | null,
  session: { user: { id: string } } | null,
): string | null {
  if (error) {
    return "Proses masuk dengan Google gagal. Silakan kembali dan coba lagi.";
  }
  if (!session) {
    return "Sesi masuk Google tidak ditemukan. Silakan kembali dan coba lagi.";
  }
  return null;
}
