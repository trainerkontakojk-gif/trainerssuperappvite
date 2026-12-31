import {
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  TELEFUN_GEMINI_LIVE_TRANSPORT,
  getTelefunLiveModel,
} from "@trainers/types";
import type { createAdminClient } from "./supabase";

type AdminClient = ReturnType<typeof createAdminClient>;

export interface TelefunDefaultModel {
  modelId: string;
  /** Latest `telefun_live` audit row; null until Monitoring first sets it. */
  revision: string | null;
}

/** Reads the shared call model without the policy cache, so a change applies to the next call. */
export async function readTelefunDefaultModel(
  admin: AdminClient,
): Promise<TelefunDefaultModel> {
  const [policy, audit] = await Promise.all([
    admin
      .from("ai_model_policy")
      .select("model_id")
      .eq("task", "telefun_live")
      .maybeSingle(),
    admin
      .from("ai_model_policy_audit")
      .select("id")
      .eq("task", "telefun_live")
      .order("changed_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (policy.error) throw policy.error;
  if (audit.error) throw audit.error;
  return {
    modelId:
      getTelefunLiveModel(policy.data?.model_id)?.id ??
      DEFAULT_TELEFUN_LIVE_MODEL_ID,
    revision: audit.data?.id ?? null,
  };
}

/**
 * A user's own model counts only while the default it was picked under still
 * stands (`telefunModelDefaultRevision`). Pure: never write the result back.
 */
export function applyTelefunDefaultModel(
  settings: Record<string, unknown> | null,
  shared: TelefunDefaultModel,
): Record<string, unknown> | null {
  if (shared.revision === null) return settings;

  const keepsOwnModel =
    settings?.telefunModelDefaultRevision === shared.revision &&
    typeof settings.telefunModelId === "string" &&
    getTelefunLiveModel(settings.telefunModelId) !== undefined;
  return {
    ...settings,
    ...(keepsOwnModel
      ? {}
      : {
          selectedModel: shared.modelId,
          telefunModelId: shared.modelId,
          telefunTransport: TELEFUN_GEMINI_LIVE_TRANSPORT,
        }),
    telefunDefaultModelId: shared.modelId,
    telefunModelDefaultRevision: shared.revision,
  };
}
