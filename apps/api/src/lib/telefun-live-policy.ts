import {
  TELEFUN_LIVE_CONTEXT_COMPRESSION_DEFAULT,
  type TelefunLivePolicy,
} from "@trainers/types";
import type { createAdminClient } from "./supabase";

type AdminClient = ReturnType<typeof createAdminClient>;

interface PolicyRow {
  context_compression_enabled: boolean;
  updated_by: string | null;
  updated_at: string;
}

const DEFAULT_POLICY: TelefunLivePolicy = {
  contextCompressionEnabled: TELEFUN_LIVE_CONTEXT_COMPRESSION_DEFAULT,
  source: "default",
  updatedAt: null,
  updatedByName: null,
};

async function toResponse(
  admin: AdminClient,
  row: PolicyRow,
): Promise<TelefunLivePolicy> {
  let updatedByName: string | null = null;
  if (row.updated_by) {
    const { data, error } = await admin
      .from("profiles")
      .select("full_name")
      .eq("id", row.updated_by)
      .abortSignal(AbortSignal.timeout(3_000))
      .maybeSingle();
    if (error) {
      console.warn("[telefun-live-policy] Profile lookup failed", {
        code: error.code,
      });
    }
    updatedByName = data?.full_name ?? null;
  }

  return {
    contextCompressionEnabled: row.context_compression_enabled,
    source: "policy",
    updatedAt: new Date(row.updated_at).toISOString(),
    updatedByName,
  };
}

export async function readTelefunLivePolicy(
  admin: AdminClient,
): Promise<TelefunLivePolicy> {
  const { data, error } = await admin
    .from("telefun_live_policy")
    .select("context_compression_enabled, updated_by, updated_at")
    .eq("id", true)
    .maybeSingle();
  // The API may deploy before the separately approved production migration.
  if (error?.code === "PGRST205" || error?.code === "42P01") {
    return DEFAULT_POLICY;
  }
  if (error) throw error;
  return data ? toResponse(admin, data) : DEFAULT_POLICY;
}

export async function setTelefunLivePolicy(
  admin: AdminClient,
  enabled: boolean,
  actor: string,
): Promise<TelefunLivePolicy> {
  const { data, error } = await admin.rpc("telefun_live_policy_set", {
    p_context_compression_enabled: enabled,
    p_code_default: TELEFUN_LIVE_CONTEXT_COMPRESSION_DEFAULT,
    p_actor: actor,
  });
  if (error) throw error;
  return toResponse(admin, data);
}
