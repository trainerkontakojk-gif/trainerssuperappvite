import {
  getSidakPeriodStartDate,
  SIDAK_SESSION_SELECTION_DEFAULT,
  sidakSessionSelectionSchema,
  type SidakScoringPolicy,
  type SidakSessionSelection,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { createTtlCache } from "../../lib/ttl-cache";

/**
 * Pengaturan global cara SIDAK memilih 5 sesi terburuk (tabel singleton
 * `sidak_scoring_policy`, hanya service_role). Tanpa baris tersimpan, SIDAK
 * memakai `SIDAK_SESSION_SELECTION_DEFAULT`, jadi nilai tidak berubah.
 */

interface PolicyRow {
  session_selection: string;
  updated_by: string | null;
  updated_at: string;
}

const DEFAULT_POLICY: SidakScoringPolicy = {
  sessionSelection: SIDAK_SESSION_SELECTION_DEFAULT,
  source: "default",
  updatedAt: null,
  updatedByName: null,
};

function parseSelection(value: unknown): SidakSessionSelection {
  const parsed = sidakSessionSelectionSchema.safeParse(value);
  if (!parsed.success) {
    throw new Error(
      `Pengaturan pemilihan sesi SIDAK tidak dikenal: ${String(value)}`,
    );
  }
  return parsed.data;
}

async function loadPolicyRow(): Promise<PolicyRow | null> {
  const { data, error } = await supabaseAdmin
    .from("sidak_scoring_policy")
    .select("session_selection, updated_by, updated_at")
    .eq("id", true)
    .maybeSingle();
  // API bisa ter-deploy sebelum migrasi produksi yang disetujui terpisah.
  if (error?.code === "PGRST205" || error?.code === "42P01") return null;
  if (error) throw error;
  return (data as PolicyRow | null) ?? null;
}

const selectionCache = createTtlCache<"*", SidakSessionSelection>();

export const invalidateSidakScoringPolicy = () => selectionCache.invalidate();

/** Mode aktif, dibaca sekali per menit per proses. */
export function getSidakSessionSelection(): Promise<SidakSessionSelection> {
  return selectionCache.get("*", async () => {
    const row = await loadPolicyRow();
    return row
      ? parseSelection(row.session_selection)
      : SIDAK_SESSION_SELECTION_DEFAULT;
  });
}

async function toResponse(row: PolicyRow): Promise<SidakScoringPolicy> {
  let updatedByName: string | null = null;
  if (row.updated_by) {
    const { data, error } = await supabaseAdmin
      .from("profiles")
      .select("full_name")
      .eq("id", row.updated_by)
      .abortSignal(AbortSignal.timeout(3_000))
      .maybeSingle();
    if (error) {
      console.warn("[sidak-scoring-policy] Profile lookup failed", {
        code: error.code,
      });
    }
    updatedByName =
      (data as { full_name?: string | null } | null)?.full_name ?? null;
  }
  return {
    sessionSelection: parseSelection(row.session_selection),
    source: "policy",
    updatedAt: new Date(row.updated_at).toISOString(),
    updatedByName,
  };
}

export async function readSidakScoringPolicy(): Promise<SidakScoringPolicy> {
  const row = await loadPolicyRow();
  return row ? toResponse(row) : DEFAULT_POLICY;
}

export async function setSidakScoringPolicy(
  selection: SidakSessionSelection,
  actor: string,
): Promise<SidakScoringPolicy> {
  const { data, error } = await supabaseAdmin.rpc("sidak_scoring_policy_set", {
    p_session_selection: selection,
    p_code_default: SIDAK_SESSION_SELECTION_DEFAULT,
    p_actor: actor,
  });
  invalidateSidakScoringPolicy();
  if (error) throw error;
  return toResponse(data as PolicyRow);
}

/**
 * Batas tanggal layanan untuk satu periode bila mode `aturan_qa`: tanggal awal
 * periode SIDAK (Januari mulai 16 Desember tahun sebelumnya karena Desember
 * ditutup tanggal 15; bulan lain tanggal 1). Selain itu `null` (semua sesi
 * ikut dipilih).
 */
export function sessionCutoffForPeriod(
  period: { year: number; month: number } | null | undefined,
  selection: SidakSessionSelection,
): string | null {
  if (selection !== "aturan_qa" || !period) return null;
  return getSidakPeriodStartDate(period);
}

/**
 * Satu pembaca batas per request: mode dibaca sekali, lalu batas tiap periode
 * dihitung dari daftar periode yang sudah dimuat pemanggil.
 */
export async function loadSessionCutoffResolver(
  periods: ReadonlyArray<{ id: string; year: number; month: number }>,
): Promise<(periodId: string) => string | null> {
  const selection = await getSidakSessionSelection();
  if (selection === "nilai_terburuk") return () => null;
  const byId = new Map(periods.map((period) => [period.id, period]));
  return (periodId) => sessionCutoffForPeriod(byId.get(periodId), selection);
}
