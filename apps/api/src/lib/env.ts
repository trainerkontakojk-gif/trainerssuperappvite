import { z } from "zod";
import { checkDevDatabaseTarget } from "@trainers/types";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../../../..");
const envFile = path.join(repoRoot, ".env.local");

try {
  process.loadEnvFile(envFile);
} catch (_e) {
  // Ignore if file doesn't exist
}

const envSchema = z.object({
  PORT: z.string().default("3001").transform(Number),
  SIDAK_TEMUAN_VERSION_CHECK_MS: z.coerce
    .number()
    .int()
    .positive()
    .default(10_000),
  VITE_SUPABASE_URL: z.string().url(),
  VITE_SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  SUPABASE_ANON_KEY: z.string().min(1),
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
  OPENAI_API_KEY: z.string().min(1),
  ALLOWED_ORIGINS: z.string().optional(),
  // "lama" brings back the previous KETIK consumer prompt without a code
  // change; anything else, including empty, uses the short one.
  KETIK_PROMPT: z
    .string()
    .optional()
    .transform((value): "ringkas" | "lama" =>
      value?.trim().toLowerCase() === "lama" ? "lama" : "ringkas",
    ),
  NODE_ENV: z
    .enum(["development", "staging", "production", "test"])
    .default("development"),
  // Rolling deploys: after SIGTERM, /api/health answers 503 and the API keeps
  // serving this long so the proxy moves traffic to the new container before
  // this one stops listening. 0 (default) shuts down at once, as before.
  SHUTDOWN_DRAIN_DELAY_MS: z.coerce.number().int().min(0).max(120_000).default(0),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("❌ [API] Invalid or missing environment variables:");
  const errors = parsed.error.flatten().fieldErrors;
  Object.entries(errors).forEach(([field, messages]) => {
    console.error(`   - ${field}: ${messages?.join(", ")}`);
  });
  process.exit(1);
}

const guard = checkDevDatabaseTarget(
  "API",
  parsed.data.VITE_SUPABASE_URL,
  process.env,
);
if (guard.kind === "refused") {
  console.error(guard.message);
  process.exit(1);
}
if (guard.kind === "allowed") console.warn(guard.message);

export const env = parsed.data;
