import { TELEFUN_MAX_CALL_MINUTES } from "@trainers/types";
import { z } from "zod";

const optionalSecret = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim().length === 0 ? undefined : value,
  z.string().trim().min(1).optional(),
);

// Retired admission values remain parseable for deployment compatibility, but
// their parsed values are deliberately inert. They cannot make a new OpenAI
// Realtime session available.
// Realtime relay endpoint override for local tests. Only TLS, or plain ws on
// loopback, so a provider key can never travel in clear over a network.
const relayEndpoint = z.preprocess(
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z
    .string()
    .url()
    .refine((value) => {
      const url = new URL(value);
      return (
        url.protocol === "wss:" ||
        (url.protocol === "ws:" &&
          ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))
      );
    }, "Realtime relay URL must be wss://, or ws:// on loopback")
    .optional(),
);

const retiredFlag = z
  .unknown()
  .optional()
  .transform(() => false);
const retiredList = z
  .unknown()
  .optional()
  .transform(() => [] as string[]);

export const telefunEnvSchema = z
  .object({
    PORT: z.string().default("3002").transform(Number),
    SUPABASE_URL: z.string().url(),
    SUPABASE_ANON_KEY: z.string().min(1),
    SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
    GEMINI_API_KEY: z.string().min(1),
    GEMINI_PROXY_URL: z.preprocess(
      (value) =>
        typeof value === "string" && value.trim() === "" ? undefined : value,
      z
        .string()
        .url("GEMINI_PROXY_URL must be a valid HTTP(S) URL")
        .regex(/^https?:\/\//, "GEMINI_PROXY_URL must be a valid HTTP(S) URL")
        .optional(),
    ),
    // Optional. Used for the OpenAI Realtime relay models and for historical
    // WebRTC hangup cleanup. Without it, OpenAI relay calls are refused.
    OPENAI_API_KEY: optionalSecret,
    // Optional. Without it, Eleven Realtime relay calls are refused.
    ELEVENLABS_API_KEY: optionalSecret,
    // ElevenLabs voice ids per consumer gender (premade voices by default).
    ELEVENLABS_REALTIME_VOICE_MALE: optionalSecret,
    ELEVENLABS_REALTIME_VOICE_FEMALE: optionalSecret,
    OPENAI_GPT_LIVE_VOICE_MALE: optionalSecret,
    OPENAI_GPT_LIVE_VOICE_FEMALE: optionalSecret,
    OPENAI_REALTIME_URL: relayEndpoint,
    OPENAI_LIVE_URL: relayEndpoint,
    ELEVENLABS_REALTIME_URL: relayEndpoint,
    TELEFUN_OPENAI_ENABLED: retiredFlag,
    TELEFUN_OPENAI_WEBRTC_POC_ENABLED: retiredFlag,
    TELEFUN_OPENAI_WEBRTC_ALLOWED_USER_IDS: retiredList,
    TELEFUN_OPENAI_WEBRTC_ALLOWED_MODEL_IDS: retiredList,
    TELEFUN_OPENAI_WEBRTC_PROVIDER_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(120_000)
      .default(15_000),
    TELEFUN_OPENAI_WEBRTC_SIDEBAND_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(100)
      .max(120_000)
      .default(10_000),
    TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY: optionalSecret,
    TELEFUN_OPENAI_WEBRTC_LEASE_TTL_MS: z.coerce
      .number()
      .int()
      .min(1_000)
      .max(120_000)
      .default(30_000),
    TELEFUN_OPENAI_WEBRTC_LEASE_HEARTBEAT_MS: z.coerce
      .number()
      .int()
      .min(250)
      .max(60_000)
      .default(10_000),
    TELEFUN_OPENAI_WEBRTC_MAX_USER_SESSIONS: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(1),
    TELEFUN_OPENAI_WEBRTC_MAX_PROVIDER_SESSIONS: z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(100),
    TELEFUN_OPENAI_WEBRTC_RATE_LIMIT_PER_MINUTE: z.coerce
      .number()
      .int()
      .min(1)
      .max(10_000)
      .default(10),
    TELEFUN_INTERNAL_TOKEN: optionalSecret,
    // The browser ends a call at the chosen duration. This is the server's own
    // limit for a browser that does not: the longest choice plus one minute
    // for ringing and hanging up.
    TELEFUN_MAX_CALL_SECONDS: z.coerce
      .number()
      .int()
      .min(1)
      .max(3_600)
      .default(TELEFUN_MAX_CALL_MINUTES * 60 + 60),
    // Calls at the same time. 8 is about what the Gemini Tier 1 spend cap
    // allows; raise it after checking the tier (docs/deployment.md).
    TELEFUN_MAX_CONCURRENT_CALLS: z.coerce
      .number()
      .int()
      .min(1)
      .max(1_000)
      .default(8),
    // Rolling deploys. After SIGTERM, /health answers 503 and new calls are
    // still accepted for SHUTDOWN_DRAIN_DELAY_MS, so the proxy can move
    // traffic to the new container. Then open calls may run on for up to
    // TELEFUN_DRAIN_TIMEOUT_MS before they are closed. 0 (default) closes
    // every call at once, as before.
    SHUTDOWN_DRAIN_DELAY_MS: z.coerce
      .number()
      .int()
      .min(0)
      .max(120_000)
      .default(0),
    TELEFUN_DRAIN_TIMEOUT_MS: z.coerce
      .number()
      .int()
      .min(0)
      .max(3_600_000)
      .default(0),
    ALLOWED_ORIGINS: z.string().default("*"),
    NODE_ENV: z
      .enum(["development", "staging", "production", "test"])
      .default("development"),
  })
  .superRefine((value, context) => {
    if (
      value.TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY &&
      value.TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY.length < 32
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY"],
        message:
          "TELEFUN_OPENAI_WEBRTC_ORPHAN_KEY must contain at least 32 characters",
      });
    }
    if (value.NODE_ENV === "production") {
      const origins = value.ALLOWED_ORIGINS.split(",")
        .map((origin) => origin.trim())
        .filter(Boolean);
      if (origins.length === 0 || origins.includes("*")) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["ALLOWED_ORIGINS"],
          message:
            "ALLOWED_ORIGINS must be an exact production origin allowlist",
        });
      }
      for (const origin of origins) {
        try {
          const parsedOrigin = new URL(origin);
          if (
            parsedOrigin.protocol !== "https:" ||
            parsedOrigin.origin !== origin ||
            parsedOrigin.username ||
            parsedOrigin.password ||
            parsedOrigin.hostname.includes("*")
          ) {
            context.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["ALLOWED_ORIGINS"],
              message: "Production ALLOWED_ORIGINS must use HTTPS",
            });
            break;
          }
        } catch {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["ALLOWED_ORIGINS"],
            message:
              "Production ALLOWED_ORIGINS must contain valid HTTPS origins",
          });
          break;
        }
      }
    }
  });

export type TelefunEnv = z.infer<typeof telefunEnvSchema>;

export function parseTelefunEnv(input: unknown) {
  return telefunEnvSchema.safeParse(input);
}
