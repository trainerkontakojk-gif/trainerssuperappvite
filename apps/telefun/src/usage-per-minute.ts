/**
 * Relay models billed per voice minute.
 * - Eleven Realtime reports no token usage (`response.done.usage` is null), so
 *   a call is logged at the published per-connected-minute rate; the row says
 *   the token part is not included.
 * - GPT-Live bills its voice layer per minute; Telefun sets no backend model,
 *   so there is no token part.
 */

import {
  ELEVENLABS_REALTIME_PER_MINUTE_USD,
  getTelefunLiveModel,
  isGptLiveModel,
  OPENAI_GPT_LIVE_PER_MINUTE_USD,
} from "@trainers/types";
import { admin, getBillingRate, roundUsd } from "./usage-store.js";

function perMinuteBilling(modelId: string) {
  const model = getTelefunLiveModel(modelId);
  if (model?.provider === "elevenlabs") {
    return {
      model,
      perMinuteUsd: ELEVENLABS_REALTIME_PER_MINUTE_USD,
      metadata: {
        billing_model: "elevenlabs_realtime_per_minute_v1",
        token_cost_included: false,
      },
    };
  }
  if (isGptLiveModel(model)) {
    return {
      model,
      perMinuteUsd: OPENAI_GPT_LIVE_PER_MINUTE_USD,
      metadata: {
        billing_model: "openai_gpt_live_per_minute_v1",
        backend_model: null,
      },
    };
  }
  return null;
}

export async function flushPerMinuteRealtimeUsage(
  requestId: string,
  userId: string,
  modelId: string,
  sessionDurationMs: number | undefined,
  responseCount: number,
): Promise<boolean> {
  const billing = perMinuteBilling(modelId);
  if (!billing) return false;
  const { model, perMinuteUsd } = billing;
  const durationMs =
    typeof sessionDurationMs === "number" && Number.isFinite(sessionDurationMs)
      ? Math.max(Math.floor(sessionDurationMs), 0)
      : null;
  if (durationMs === null) return false;

  try {
    const usdToIdrRate = await getBillingRate();
    const costUsd = roundUsd(
      (durationMs / 60_000) * perMinuteUsd,
    );
    const costIdr = Math.round(costUsd * usdToIdrRate);
    const { error } = await admin.from("ai_usage_logs").insert({
      request_id: requestId,
      user_id: userId,
      provider: model.provider,
      model_id: model.id,
      module: "telefun",
      action: "voice_live",
      input_tokens: 0,
      output_tokens: 0,
      total_tokens: 0,
      input_price_usd_per_million: 0,
      output_price_usd_per_million: 0,
      usd_to_idr_rate: usdToIdrRate,
      estimated_cost_usd: costUsd,
      estimated_cost_idr: costIdr,
      live_turn_count: responseCount,
      session_duration_ms: durationMs,
      per_minute_cost_usd: perMinuteUsd,
      per_minute_cost_idr: Math.round(
        perMinuteUsd * usdToIdrRate,
      ),
      final_cost_usd: costUsd,
      final_cost_idr: costIdr,
      raw_usage_metadata: {
        ...billing.metadata,
        response_count: responseCount,
      },
    });
    if (error && error.code !== "23505") {
      console.error("[Telefun Usage] Failed to insert per-minute usage:", {
        code: error.code,
      });
      return false;
    }
    return true;
  } catch {
    console.error("[Telefun Usage] Per-minute usage exception");
    return false;
  }
}
