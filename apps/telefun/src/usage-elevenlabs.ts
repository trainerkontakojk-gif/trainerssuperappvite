/**
 * Eleven Realtime usage. Its WebSocket reports no token usage
 * (`response.done.usage` is null), so a call is logged at the published
 * per-connected-minute rate; the row says the token part is not included.
 */

import {
  ELEVENLABS_REALTIME_PER_MINUTE_USD,
  getTelefunLiveModel,
} from "@trainers/types";
import { admin, getBillingRate, roundUsd } from "./usage-store.js";

export async function flushElevenLabsRealtimeUsage(
  requestId: string,
  userId: string,
  modelId: string,
  sessionDurationMs: number | undefined,
  responseCount: number,
): Promise<boolean> {
  const model = getTelefunLiveModel(modelId);
  if (model?.provider !== "elevenlabs") return false;
  const durationMs =
    typeof sessionDurationMs === "number" && Number.isFinite(sessionDurationMs)
      ? Math.max(Math.floor(sessionDurationMs), 0)
      : null;
  if (durationMs === null) return false;

  try {
    const usdToIdrRate = await getBillingRate();
    const costUsd = roundUsd(
      (durationMs / 60_000) * ELEVENLABS_REALTIME_PER_MINUTE_USD,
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
      per_minute_cost_usd: ELEVENLABS_REALTIME_PER_MINUTE_USD,
      per_minute_cost_idr: Math.round(
        ELEVENLABS_REALTIME_PER_MINUTE_USD * usdToIdrRate,
      ),
      final_cost_usd: costUsd,
      final_cost_idr: costIdr,
      raw_usage_metadata: {
        billing_model: "elevenlabs_realtime_per_minute_v1",
        token_cost_included: false,
        response_count: responseCount,
      },
    });
    if (error && error.code !== "23505") {
      console.error("[Telefun Usage] Failed to insert ElevenLabs usage:", {
        code: error.code,
      });
      return false;
    }
    return true;
  } catch {
    console.error("[Telefun Usage] ElevenLabs usage exception");
    return false;
  }
}
