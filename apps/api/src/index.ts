import { env } from "./lib/env";
import app from "./app";
import { startApiRuntime } from "./api-runtime";
import { supabaseAdmin } from "./lib/supabase";
import { startApiUsageFlusher } from "./lib/usage-meter";

// Exit once graceful shutdown settles (workers fenced, HTTP closed). An
// abandoned provider call must not keep the process alive past SIGTERM.
startApiRuntime({
  app,
  port: env.PORT,
  usageFlusher: startApiUsageFlusher(supabaseAdmin),
  setExitCode: (code) => process.exit(code),
  drainDelayMs: env.SHUTDOWN_DRAIN_DELAY_MS,
});
