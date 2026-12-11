import type { ValidatedTelefunSessionConfigure } from "../server-protocol.js";
import type { RealtimeProviderAdapter } from "./RealtimeProviderAdapter.js";
import {
  isRelayLiveModel,
  TELEFUN_GEMINI_LIVE_TRANSPORT,
  type TelefunRelayLiveModel,
} from "@trainers/types";
import type { RelayProvider } from "./RealtimeRelayAdapter.js";

export interface RealtimeProviderRouterDependencies {
  createGeminiAdapter: (
    configuration: ValidatedTelefunSessionConfigure,
  ) => RealtimeProviderAdapter;
  createRelayAdapter?: (
    configuration: ValidatedTelefunSessionConfigure & {
      model: TelefunRelayLiveModel;
    },
  ) => RealtimeProviderAdapter;
  /** True when the server holds a key for that relay vendor. */
  hasRelayKey?: (provider: RelayProvider) => boolean;
}

export type RealtimeProviderRouterResult =
  | { ok: true; adapter: RealtimeProviderAdapter }
  | {
      ok: false;
      reason: "unsupported_provider" | "provider_api_key_missing";
    };

/**
 * Gemini models go to Gemini Live. OpenAI and ElevenLabs models are relayed by
 * this server, and are refused before any provider call when no key is set.
 */
export function createRealtimeProviderAdapter(
  configuration: ValidatedTelefunSessionConfigure,
  dependencies: RealtimeProviderRouterDependencies,
): RealtimeProviderRouterResult {
  const { model } = configuration;
  if (model.realtime.transport !== TELEFUN_GEMINI_LIVE_TRANSPORT) {
    return { ok: false, reason: "unsupported_provider" };
  }
  if (model.provider === "gemini") {
    return {
      ok: true,
      adapter: dependencies.createGeminiAdapter(configuration),
    };
  }
  if (!isRelayLiveModel(model) || !dependencies.createRelayAdapter) {
    return { ok: false, reason: "unsupported_provider" };
  }
  if (!dependencies.hasRelayKey?.(model.provider)) {
    return { ok: false, reason: "provider_api_key_missing" };
  }
  return {
    ok: true,
    adapter: dependencies.createRelayAdapter({ ...configuration, model }),
  };
}
