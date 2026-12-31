import { z } from "zod";
import { ROLES } from "./access";
import type { LinkedPesertaSummary } from "./admin";
import { PRACTICE_MODULES, setPracticeOverrideSchema } from "./practice-quota";
export * from "./account-expiry";

/**
 * Masa aktif akun and bulk user actions (plans/markdown/kontrol-user-fase-5b.md).
 * Days are Asia/Jakarta dates written as YYYY-MM-DD.
 */

/** Most accounts one bulk action may change. */
export const BULK_USER_MAX = 100;

export const wibDaySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const setActiveUntilSchema = z.object({
  active_until: wibDaySchema.nullable(),
});

const userIds = z
  .array(z.string().uuid())
  .min(1)
  .max(BULK_USER_MAX)
  .refine((ids) => new Set(ids).size === ids.length, "Akun tidak boleh dobel");

export const bulkUserIdsSchema = z.object({ user_ids: userIds });

export const bulkApproveSchema = z.object({
  user_ids: userIds,
  role: z.enum(ROLES),
  active_until: wibDaySchema.nullable(),
  /** Participants to link, chosen from the email suggestions. */
  links: z
    .array(
      z.object({ user_id: z.string().uuid(), peserta_id: z.string().uuid() }),
    )
    .max(BULK_USER_MAX),
});

export const bulkActiveUntilSchema = z.object({
  user_ids: userIds,
  active_until: wibDaySchema.nullable(),
});

export const bulkPracticeLimitSchema = z.object({
  user_ids: userIds,
  module: z.enum(PRACTICE_MODULES),
  /** null = follow the role rule again (removes the exception). */
  limit: setPracticeOverrideSchema.nullable(),
});

export interface BulkUserResult {
  user_id: string;
  name: string;
  ok: boolean;
  /** Why this person was not changed; null when ok. */
  error: string | null;
}

export interface BulkUserResponse {
  results: BulkUserResult[];
}

/** The participant whose Email OJK equals the account email, if any. */
export interface PesertaSuggestion {
  user_id: string;
  peserta: LinkedPesertaSummary | null;
}
