import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountUsageItem, AccountUsageSummary } from "@trainers/types";

function toNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function toText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * Pemakaian per akun selama `days` hari terakhir (WIB), terbesar dulu. Angka
 * datang dari ringkasan harian yang ditulis API (`record_api_usage`).
 */
export async function getAccountUsageSummary(
  client: SupabaseClient,
  days: number,
): Promise<AccountUsageSummary> {
  const { data, error } = await client.rpc("get_api_usage_summary", {
    p_days: days,
  });
  if (error) throw error;
  const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
  const items: AccountUsageItem[] = rows.map((row) => ({
    user_id: toText(row.user_id),
    full_name: toText(row.full_name),
    role: toText(row.role),
    instance: toText(row.instance),
    requests: toNumber(row.requests),
    bytes_read: toNumber(row.bytes_read),
    top_module: toText(row.top_module),
    last_seen_at: toText(row.last_seen_at),
  }));
  return { days, items };
}
