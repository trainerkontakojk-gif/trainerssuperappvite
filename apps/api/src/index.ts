import { env } from "./lib/env";
import app from "./app";
import { startApiRuntime } from "./api-runtime";
import { supabaseAdmin } from "./lib/supabase";
import { startApiUsageFlusher } from "./lib/usage-meter";
import { loadAgentMonths } from "./services/tna/agent-months";

// Exit once graceful shutdown settles (workers fenced, HTTP closed). An
// abandoned provider call must not keep the process alive past SIGTERM.
startApiRuntime({
  app,
  port: env.PORT,
  usageFlusher: startApiUsageFlusher(supabaseAdmin),
  setExitCode: (code) => process.exit(code),
  drainDelayMs: env.SHUTDOWN_DRAIN_DELAY_MS,
});

// Each deploy empties the per-year `qa_temuan` cache, and refilling it costs
// the first visitor over a second. Production only: `tsx watch` restarts on
// every save and would pull all findings each time.
if (env.NODE_ENV === "production")
  loadAgentMonths().catch((error) =>
    console.error(
      "[API] Pemuatan awal temuan gagal; dimuat saat halaman pertama dibuka.",
      error,
    ),
  );
