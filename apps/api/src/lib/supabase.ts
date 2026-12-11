import { createClient } from "@supabase/supabase-js";
import { env } from "./env";
import { meteredFetch } from "./usage-meter";

// Every client reads through meteredFetch so Monitoring > Pemakaian akun can
// attribute Supabase egress to the account that caused it.
const metered = { global: { fetch: meteredFetch } };

export const supabaseAdmin = createClient(
  env.VITE_SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY,
  metered,
);

console.log(
  `[API] Supabase client initialized for project ${new URL(env.VITE_SUPABASE_URL).hostname.split(".")[0]}`,
);

export function createAdminClient() {
  return supabaseAdmin;
}

export function createAnonClient() {
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, metered);
}

export function createUserClient(token: string) {
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    global: {
      fetch: meteredFetch,
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}
