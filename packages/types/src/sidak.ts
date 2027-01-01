import { z } from "zod";
import type { EfekTrainingEntry } from "./efek";
import type { PhotoFrameValue } from "./profiler";
import { getSidakLatestSelectableMonth } from "./sidak-calendar";
import { VALID_SERVICE_TYPES, type ServiceType } from "./service-types";
import { temuanWaktuSchema } from "./sidak-time";
import {
  SIDAK_SESSION_SELECTIONS,
  type SidakSessionSelection,
} from "./sidak-scoring-policy";
export * from "./service-types";
export * from "./sidak-time";

export const serviceTypeSchema = z.enum(VALID_SERVICE_TYPES);
export const sidakSessionSelectionSchema = z.enum(SIDAK_SESSION_SELECTIONS);

export function isSidakActionableReportRow(row: {
  is_phantom_padding?: unknown;
  ketidaksesuaian?: unknown;
  sebaiknya?: unknown;
}): boolean {
  return row.is_phantom_padding !== true &&
    typeof row.ketidaksesuaian === "string" && row.ketidaksesuaian.trim().length > 0 &&
    typeof row.sebaiknya === "string" && row.sebaiknya.trim().length > 0;
}

export const sidakManagementReportRequestSchema = z
  .object({
    serviceType: serviceTypeSchema.optional(),
    year: z.number().int().min(2000).max(2100),
    startMonth: z.number().int().min(1).max(12),
    endMonth: z.number().int().min(1).max(12),
    pesertaId: z.string().uuid().optional(),
    indicatorId: z.string().uuid().optional(),
    showArchived: z.boolean().optional(),
  })
  .refine((value) => value.startMonth <= value.endMonth, {
    path: ["startMonth"],
    message: "Bulan awal tidak boleh setelah bulan akhir.",
  })
  .refine((value) => value.endMonth <= getSidakLatestSelectableMonth(value.year), {
    path: ["endMonth"],
    message: "Bulan yang akan datang belum bisa dipilih.",
  });
export type SidakManagementReportRequest = z.infer<
  typeof sidakManagementReportRequestSchema
>;

export type SidakManagementReportMetricRow = {
  rowType: "month" | "quarter" | "total";
  serviceType: ServiceType;
  month: number | null;
  label: string;
  quarter?: "Q1" | "Q2" | "Q3" | "Q4";
  agentsAudited: number | null;
  sessionsAudited: number | null;
  findingsCount: number | null;
  ticketsWithFindings: number | null;
  avgAgentScore: number | null;
  complianceRate: number | null;
  zeroErrorRate: number | null;
  delta: {
    findings: number | null;
    tickets: number | null;
    avgAgentScore: number | null;
    complianceRate: number | null;
    zeroErrorRate: number | null;
  } | null;
};

export type SidakManagementReportTeamRow = SidakManagementReportMetricRow & {
  team: string;
  batchName: string;
};

export type SidakManagementReportAgentRow = {
  agentId: string;
  name: string;
  team: string;
  batchName: string;
  serviceType: ServiceType;
  sessionsAudited: number;
  findingsCount: number;
  monthlyScores: Record<number, number | null>;
  quarterScores: Record<"Q1" | "Q2" | "Q3" | "Q4", number | null>;
  periodScore: number | null;
  monthsAtTarget: string;
  rank: number;
  trend: "Naik" | "Turun" | "Stabil" | "Belum cukup data";
};

export type SidakManagementReportParetoRow = {
  serviceType: ServiceType;
  parameter: string;
  category: "critical" | "non_critical";
  monthlyCounts: Array<{ month: number; count: number }>;
  total: number;
  contribution: number;
  cumulativeContribution: number;
  agentsAffected: number;
};

export type SidakManagementReportLeaderRow = {
  leaderId: string;
  leaderName: string;
  agentsInScope: number;
  serviceTypes: ServiceType[];
  scopeEmpty: boolean;
  monthly: SidakManagementReportMetricRow[];
};

export type SidakManagementReportCriticalRow = SidakManagementReportDetailRow & {
  category: "critical";
  month: number;
  year: number;
  parameterName: string;
};

export type SidakManagementReportFollowUpRow = {
  agentId: string;
  name: string;
  team: string;
  batchName: string;
  reasons: Array<"score_below_target" | "consecutive_decline" | "repeated_parameter">;
  worstParameters: Array<{
    parameter: string;
    category: "critical" | "non_critical";
    count: number;
  }>;
  repeatMonthCount: number;
};

export type SidakManagementReportDetailRow = {
  id?: string;
  peserta_id?: string;
  period_id?: string;
  indicator_id?: string;
  rule_indicator_id?: string | null;
  service_type?: string;
  created_at?: string;
  is_countable?: boolean;
  no_tiket?: string | null;
  nilai?: number | null;
  ketidaksesuaian?: string | null;
  sebaiknya?: string | null;
  is_phantom_padding?: boolean | null;
  profiler_peserta: {
    id?: string;
    nama?: string | null;
    tim?: string | null;
    batch_name?: string | null;
    jabatan?: string | null;
  };
  qa_indicators: { id?: string; name?: string | null; category?: string | null };
  qa_periods: { id?: string; month?: number; year?: number };
};

export interface SidakManagementReportCoverage {
  targetSessionsPerMonth: number;
  monthly: Array<{
    month: number;
    activeAgents: number;
    auditedAgents: number;
    coverageRate: number | null;
    agentsAtTarget: number;
    agentsBelowTarget: number;
    unauditedAgents: number;
  }>;
  agents: Array<{
    agentId: string;
    name: string;
    team: string;
    batchName: string;
    monthlySessions: Partial<Record<number, number>>;
    requiredMonths?: number[];
    partialMonths?: number[];
    monthsAtTarget: number;
  }>;
}

export interface SidakManagementReportResponse {
  metadata: {
    mode: "layanan" | "individu";
    agentId: string | null;
    agentName: string | null;
    indicatorId: string | null;
    indicatorName: string | null;
    indicatorScope: "detail-only";
    allowedServiceTypes: ServiceType[] | null;
    showArchived: boolean;
    year: number;
    generatedAtJakarta: string;
    startMonth: number;
    endMonth: number;
    serviceType: ServiceType | null;
    generatedAt: string;
    temporaryMonths: number[];
    ruleVersions: Array<{
      serviceType: ServiceType;
      month: number;
      versionId: string | null;
    }>;
    mixedRuleVersions: boolean;
  };
  monthly: SidakManagementReportMetricRow[];
  trendMonthly: SidakManagementReportMetricRow[];
  teams: SidakManagementReportTeamRow[];
  agents: SidakManagementReportAgentRow[];
  pareto: SidakManagementReportParetoRow[];
  leaders: SidakManagementReportLeaderRow[];
  critical: SidakManagementReportCriticalRow[];
  followUps: SidakManagementReportFollowUpRow[];
  details: SidakManagementReportDetailRow[];
  coverage: SidakManagementReportCoverage;
}

export const categorySchema = z.enum(["critical", "non_critical", "none"]);
export type Category = z.infer<typeof categorySchema>;

export const scoringModeSchema = z.enum(["weighted", "flat", "no_category"]);
export type ScoringMode = z.infer<typeof scoringModeSchema>;

/* ── Heatmap ketidaksesuaian ─────────────────────────────────────────────── */

/**
 * Mode heatmap menentukan kolom tanggal yang dipakai, BUKAN nama kolom bebas.
 * `agent` = tanggal layanan (kapan interaksi bermasalah terjadi),
 * `qa`     = tanggal sampel (kapan QA memeriksa/menetapkan temuan).
 *
 * Nama mode `qa` TIDAK memberi akses role `qa`; endpoint ini hanya untuk
 * admin dan trainer.
 */
export const sidakHeatmapModeSchema = z.enum(["agent", "qa"]);
export type SidakHeatmapMode = z.infer<typeof sidakHeatmapModeSchema>;

/**
 * Satuan hitung heatmap.
 * `parameter` = satu baris countable = satu temuan (perilaku lama).
 * `tiket`    = distinct `no_tiket` per hari; baris tanpa nomor tiket tetap
 *              dihitung per baris karena tidak bisa dikelompokkan.
 */
export const sidakHeatmapCountBySchema = z.enum(["parameter", "tiket"]);
export type SidakHeatmapCountBy = z.infer<typeof sidakHeatmapCountBySchema>;

/** Allowlist mode -> kolom tanggal. Nama kolom tidak pernah datang dari input. */
export const HEATMAP_DATE_COLUMN: Record<
  SidakHeatmapMode,
  "tanggal_layanan" | "tanggal_sampel"
> = {
  agent: "tanggal_layanan",
  qa: "tanggal_sampel",
};

const heatmapFiltersSchema = z.object({
    year: z.coerce.number().int().min(2000).max(2100),
    service_type: serviceTypeSchema.optional(),
    count_by: sidakHeatmapCountBySchema.default("parameter"),
    agent_id: z.string().uuid().optional(),
    folder_ids: z
      .string()
      .transform((value) => value.split(","))
      .pipe(z.array(z.string().uuid()).min(1))
      .optional(),
    start_month: z.coerce.number().int().min(1).max(12).optional(),
    end_month: z.coerce.number().int().min(1).max(12).optional(),
  });

const validHeatmapMonthRange = ({ start_month, end_month }: z.infer<typeof heatmapFiltersSchema>) =>
      (start_month === undefined && end_month === undefined) ||
      (start_month !== undefined &&
        end_month !== undefined &&
        start_month <= end_month);
const heatmapMonthRangeError = {
  path: ["start_month"],
  message: "Isi kedua bulan dengan rentang awal ≤ akhir.",
};
export const sidakHeatmapTimeProfileQuerySchema = heatmapFiltersSchema.refine(
  validHeatmapMonthRange, heatmapMonthRangeError,
);
export const sidakHeatmapQuerySchema = heatmapFiltersSchema
  .extend({ mode: sidakHeatmapModeSchema })
  .refine(validHeatmapMonthRange, heatmapMonthRangeError);
export type SidakHeatmapQuery = z.infer<typeof sidakHeatmapQuerySchema>;

/** Tiket bertemuan pada satu tanggal heatmap agen, dengan bulan periode QA-nya. */
export interface SidakHeatmapTicketRef {
  noTiket: string;
  month: number;
  year: number;
}

export interface SidakHeatmapResponse {
  mode: SidakHeatmapMode;
  year: number;
  serviceType: ServiceType | null;
  dateBasis: "tanggal_layanan" | "tanggal_sampel";
  /** Satuan hitung yang dipakai respons ini. */
  countBy: SidakHeatmapCountBy;
  /** Filter agent yang dipakai respons ini, `null` bila semua agent. */
  agentId: string | null;
  /**
   * `tickets` hanya diisi untuk heatmap satu agen (`agent_id`), supaya tanggal
   * bisa membuka tiketnya di tab Temuan. Heatmap semua agen tidak mengirimnya.
   */
  days: Array<{
    date: string;
    count: number;
    tickets?: SidakHeatmapTicketRef[];
  }>;
  totalFindings: number;
  /**
   * Temuan countable tanpa tanggal mode terpilih pada SELURUH periode untuk
   * filter layanan tersebut — bukan cuma tahun terpilih. Tanggal kosong tidak
   * bisa diatribusikan ke tahun mana pun, jadi ruang lingkupnya harus
   * dinyatakan eksplisit di UI.
   */
  missingDateFindingsAllPeriods: number;
}

/**
 * Tanggal kalender opsional untuk `qa_temuan`, format `YYYY-MM-DD`.
 *
 * `z.string().date()` memvalidasi tanggal ITU ADA di kalender, bukan hanya
 * bentuk string-nya: `2026-02-28` sah, `2026-02-30` ditolak, dan leap day
 * mengikuti tahun (`2024-02-29` sah, `2026-02-29` ditolak karena 2026 bukan
 * leap year). Format ambigu seperti `03/04/2026` dan timestamp
 * `2026-02-28T00:00:00Z` juga ditolak, jadi tidak ada tebakan tanggal.
 *
 * NULL berarti "belum diisi" — bukan "tidak berlaku". Karena itu kolomnya
 * nullable dan TIDAK ada default `CURRENT_DATE`: data lama harus tetap kosong,
 * bukan diisi diam-diam dengan tanggal saat baris disentuh.
 */
export const tanggalSchema = z
  .string()
  .date("Tanggal harus format YYYY-MM-DD dan tanggal kalender yang nyata");

/** Kedua tanggal bisnis pada satu baris temuan. */
export const temuanTanggalSchema = z.object({
  tanggal_layanan: tanggalSchema.nullable().optional(),
  tanggal_sampel: tanggalSchema.nullable().optional(),
});
export type TemuanTanggal = z.infer<typeof temuanTanggalSchema>;

export const qaPeriodSchema = z.object({
  id: z.string().uuid(),
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  label: z.string().optional(),
  created_at: z.string().optional(),
});
export type QAPeriod = z.infer<typeof qaPeriodSchema>;

/**
 * Pemakaian satu periode, dengan aturan yang sama seperti penolakan hapus:
 * periode dengan temuan atau versi parameter yang berlaku sejak periode itu
 * tidak bisa dihapus.
 */
export interface QAPeriodUsage {
  period_id: string;
  temuan_count: number;
  rule_version_count: number;
}

export const qaIndicatorSchema = z.object({
  id: z.string().uuid(),
  service_type: serviceTypeSchema,
  name: z.string(),
  parameter_group: z.string().nullable().optional(),
  category: categorySchema,
  bobot: z.number(),
  has_na: z.boolean(),
  threshold: z.number().nullable().optional(),
  sort_order: z.number().int().optional(),
  is_active: z.boolean().optional(),
  created_at: z.string().optional(),
});
export type QAIndicator = z.infer<typeof qaIndicatorSchema>;

export type QAIndicatorLabelSource = Pick<QAIndicator, "name"> & {
  parameter_group?: string | null;
};

export function formatQAIndicatorName(
  indicator: QAIndicatorLabelSource,
): string {
  const group = indicator.parameter_group?.trim();
  return group ? `${group} — ${indicator.name}` : indicator.name;
}

export const qaTemuanSchema = z
  .object({
    id: z.string().uuid(),
    peserta_id: z.string().uuid(),
    period_id: z.string().uuid(),
    indicator_id: z.string().uuid(),
    rule_version_id: z.string().uuid().nullable().optional(),
    rule_indicator_id: z.string().uuid().nullable().optional(),
    service_type: serviceTypeSchema,
    no_tiket: z.string().nullable().optional(),
    is_phantom_padding: z.boolean().optional(),
    phantom_batch_id: z.string().nullable().optional(),
    nilai: z.number().int().min(0).max(3),
    ketidaksesuaian: z.string().nullable().optional(),
    sebaiknya: z.string().nullable().optional(),
    tahun: z.number().int().optional(),
    created_at: z.string().optional(),
    qa_indicators: qaIndicatorSchema.partial().optional(),
    qa_periods: qaPeriodSchema.partial().optional(),
  })
  .extend(temuanTanggalSchema.shape)
  .extend(temuanWaktuSchema.shape);
export type QATemuan = z.infer<typeof qaTemuanSchema>;

export const createTemuanBatchSchema = z.object({
  peserta_id: z.string().uuid(),
  period_id: z.string().uuid(),
  service_type: serviceTypeSchema,
  no_tiket: z.string().nullable().optional(),
  items: z
    .array(
      z
        .object({
          indicator_id: z.string().uuid(),
          nilai: z.number().int().min(0).max(3),
          ketidaksesuaian: z.string().nullable().optional(),
          sebaiknya: z.string().nullable().optional(),
          no_tiket: z.string().nullable().optional(),
        })
        .extend(temuanTanggalSchema.shape)
        .extend(temuanWaktuSchema.shape),
    )
    .min(1),
});
export type CreateTemuanBatch = z.infer<typeof createTemuanBatchSchema>;

/**
 * Bentuk update per baris temuan, dipakai bersama oleh route `PUT /temuan/:id`.
 *
 * Perbedaan `undefined` vs `null` itu disengaja dan punya arti:
 *   - key tidak dikirim → pertahankan nilai existing (termasuk tanggal);
 *   - `null` eksplisit → hapus nilai, termasuk mengosongkan tanggal;
 *   - string tanggal → set ke tanggal itu, dan harus tanggal kalender nyata.
 *
 * Karena semua field opsional, `{}` juga sah; service yang memutuskan
 * "pertahankan atau hapus", bukan schema.
 */
export const updateTemuanSchema = z
  .object({
    nilai: z.number().int().min(0).max(3).optional(),
    ketidaksesuaian: z.string().nullable().optional(),
    sebaiknya: z.string().nullable().optional(),
  })
  .extend(temuanTanggalSchema.shape)
  .extend(temuanWaktuSchema.shape);
export type UpdateTemuan = z.infer<typeof updateTemuanSchema>;

export const serviceWeightSchema = z.object({
  service_type: serviceTypeSchema,
  critical_weight: z.number(),
  non_critical_weight: z.number(),
  scoring_mode: scoringModeSchema,
});
export type ServiceWeight = z.infer<typeof serviceWeightSchema>;

export const ruleVersionStatusSchema = z.enum([
  "draft",
  "published",
  "superseded",
]);
export type RuleVersionStatus = z.infer<typeof ruleVersionStatusSchema>;

export const ruleVersionSchema = z.object({
  id: z.string().uuid(),
  service_type: serviceTypeSchema,
  effective_period_id: z.string().uuid(),
  status: ruleVersionStatusSchema,
  critical_weight: z.number(),
  non_critical_weight: z.number(),
  scoring_mode: scoringModeSchema,
  version_number: z.number().int(),
  indicator_count: z.number().int().optional(),
  change_reason: z.string().nullable().optional(),
  created_by: z.string().uuid().nullable().optional(),
  created_by_user: z.object({ full_name: z.string() }).nullable().optional(),
  published_by: z.string().uuid().nullable().optional(),
  published_by_user: z.object({ full_name: z.string() }).nullable().optional(),
  published_at: z.string().datetime().nullable().optional(),
  superseded_by: z.string().uuid().nullable().optional(),
  superseded_at: z.string().datetime().nullable().optional(),
  superseded_by_version_id: z.string().uuid().nullable().optional(),
  created_from_version_id: z.string().uuid().nullable().optional(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime().nullable().optional(),
  qa_periods: z
    .object({
      id: z.string().uuid(),
      month: z.number(),
      year: z.number(),
    })
    .nullable()
    .optional(),
});
export type RuleVersion = z.infer<typeof ruleVersionSchema>;

export const ruleIndicatorSchema = z.object({
  id: z.string().uuid(),
  rule_version_id: z.string().uuid(),
  service_type: serviceTypeSchema,
  name: z.string(),
  parameter_group: z.string().nullable().optional(),
  category: categorySchema,
  bobot: z.number(),
  has_na: z.boolean(),
  threshold: z.number().nullable().optional(),
  sort_order: z.number().int().optional().default(0),
  legacy_indicator_id: z.string().uuid().nullable().optional(),
  created_by: z.string().uuid().nullable().optional(),
  created_at: z.string().optional(),
});
export type QARuleIndicator = z.infer<typeof ruleIndicatorSchema>;

export const createRuleVersionSchema = z.object({
  service_type: serviceTypeSchema,
  effective_period_id: z.string().uuid(),
  critical_weight: z.number().min(0).max(1).default(0.5),
  non_critical_weight: z.number().min(0).max(1).default(0.5),
  scoring_mode: scoringModeSchema.default("weighted"),
  change_reason: z.string().optional(),
});
export type CreateRuleVersion = z.infer<typeof createRuleVersionSchema>;

export interface ScoreDetail {
  indicatorId: string;
  name: string;
  bobot: number;
  nilai: number;
  temuanCount: number;
  isNa: boolean;
  contribution: number;
  selectedForScoring: boolean;
}

export interface QAScore {
  finalScore: number;
  nonCriticalScore: number;
  criticalScore: number;
  nonCriticalDetail: ScoreDetail[];
  criticalDetail: ScoreDetail[];
  sessionCount: number;
  sessionScores: number[];
  /**
   * Sesi yang tidak ikut dipilih karena tanggal layanannya sebelum awal bulan
   * periode (pengaturan `aturan_qa`). Tetap dihitung di `sessionCount`.
   */
  excludedSessionCount?: number;
}

export interface DashboardSummary {
  totalDefects: number;
  /** Tiket dengan ≥1 temuan; tanpa nomor tiket = satu tiket per baris. */
  totalTickets: number;
  zeroErrorRate: number;
  avgAgentScore: number;
  complianceRate: number;
  complianceCount: number;
  totalAgents: number;
}

export interface AgentDirectoryEntry {
  lastWorkingDate?: string | null;
  excludedMonths?: number[];
  excludedPeriods?: string[];
  /** Periode yang hanya sebagian dijalani; input barunya wajib bertanggal layanan. */
  partialPeriods?: string[];
  /** Tim lama per id periode QA; hanya periode yang timnya berbeda dari sekarang. */
  teamByPeriod?: Record<string, { batch_name: string; tim: string }>;
  id: string;
  nama: string;
  tim: string;
  batch: string;
  batch_name?: string;
  foto_url?: string | null;
  /** Posisi foto dari Profiler. */
  photo_frame?: PhotoFrameValue | null;
  jabatan?: string | null;
  avgScore: number | null;
  trend: "up" | "down" | "same" | "none";
  trendValue: number | null;
  atRisk: boolean;
  periodMonth?: number | null;
}

export interface AgentDirectoryResponse {
  agents: AgentDirectoryEntry[];
  batches: string[];
}

export interface AgentDirectoryPeriodEntry extends AgentDirectoryEntry {
  hasAuditRecord: boolean;
  hasAuditHistory: boolean;
  lastAuditMonth: number | null;
  previousAuditScore: { month: number; score: number } | null;
  trendMonth: number | null;
  findingsCount: number | null;
}

export interface AgentDirectoryPeriodResponse extends AgentDirectoryResponse {
  agents: AgentDirectoryPeriodEntry[];
  period: {
    year: number;
    month: number;
    latestMonth: number | null;
    recordedAgents: number;
  };
  /** Tahun yang bisa dipilih di halaman Agen, terbaru dulu. */
  availableYears: number[];
}

export interface AgentPeriodSummary {
  id: string;
  month: number;
  year: number;
  label: string;
  serviceType: ServiceType;
  finalScore: number;
  nonCriticalScore: number;
  criticalScore: number;
  sessionCount: number;
  findingsCount: number;
}

export interface TopAgentData {
  agentId: string;
  nama: string;
  batch: string;
  tim?: string;
  jabatan?: string;
  defects: number;
  score: number;
  hasCritical: boolean;
  /** Jumlah temuan pada parameter kritikal dalam cakupan. */
  criticalFindings?: number;
  /** Peringkat prioritas coaching unik, ditetapkan oleh backend ranking. */
  rank?: number;
  rankChange?: number | null;
  /** Jumlah sesi audit (tiket) dalam cakupan, untuk temuan per sesi. */
  sessions?: number;
  /** Temuan per parameter (nama tampilan parameter → jumlah) dalam cakupan. */
  parameterFindings?: Record<string, number>;
}

/** Urutan angka di halaman Ranking; nilai yang sama diputus oleh angka satunya. */
export type SidakRankingOrder =
  | "most_findings"
  | "least_findings"
  | "highest_score"
  | "lowest_score";

export interface SidakRankingPosition {
  rank: number;
  /**
   * Positif = pindah ke atas di urutan ini dibanding periode pembanding.
   * `null` = agen baru; tidak ada bila tidak ada periode pembanding.
   */
  change?: number | null;
}

/** Satu baris `/sidak/ranking`. `rank`/`rankChange` sama dengan `most_findings`. */
export interface SidakRankedAgent extends TopAgentData {
  rank: number;
  positions: Record<SidakRankingOrder, SidakRankingPosition>;
  foto_url: string | null;
  /** Posisi foto dari Profiler. */
  photo_frame: PhotoFrameValue | null;
}

/** Parameter yang punya temuan di cakupan Ranking, untuk pilihan matriks agen. */
export interface SidakRankingParameter {
  name: string;
  category: ParetoData["category"];
}

export interface ParetoData {
  name: string;
  fullName: string;
  count: number;
  cumulative: number;
  category: "critical" | "non_critical";
}

export interface DashboardSparklinePoint {
  label: string;
  value: number;
  count?: number;
  totalAudited?: number;
}

export type DashboardInsightTone = "good" | "bad" | "neutral";

export interface DashboardInsightAgent {
  agentId: string;
  nama: string;
  tim: string | null;
  count: number;
}

export interface DashboardInsights {
  latestLabel: string | null;
  previousLabel: string | null;
  what: {
    /** Short fact shown large, e.g. "Temuan naik 30% dari Sep 26". */
    headline: string;
    /** Plain-language explanation under the headline. */
    text: string;
    tone: DashboardInsightTone;
    findingsChangePct: number | null;
    perAuditedLatest: number | null;
    perAuditedPrevious: number | null;
  };
  soWhat: {
    headline: string;
    text: string;
    tone: DashboardInsightTone;
    scoreGapToTarget: number | null;
    belowTargetCount: number | null;
  };
  focusParameter: {
    name: string;
    category: "critical" | "non_critical" | string;
    latestCount: number;
    change: number;
    recommendation: string;
    agents: DashboardInsightAgent[];
  } | null;
  nowWhat: {
    headline: string;
    text: string;
    action: "coach_focus_agents" | "open_ranking" | "none";
  };
  /** Periode QA yang masih berjalan; angkanya belum penuh, jadi tidak ikut dinilai. */
  runningPeriod: { label: string; total: number } | null;
  parameterChanges: Array<{
    name: string;
    latestCount: number;
    change: number | null;
  }>;
}

export interface DashboardData {
  insights: DashboardInsights | null;
  periods: QAPeriod[];
  folders: { id: string; name: string; parent_id?: string | null }[];
  summary: DashboardSummary | null;
  serviceData: {
    name: string;
    serviceType: string;
    total: number;
    severity: string;
  }[];
  topAgents: TopAgentData[];
  paretoData: ParetoData[];
  donutData: { critical: number; nonCritical: number; total: number } | null;
  paramTrend: {
    labels: string[];
    datasets: { label: string; data: number[]; isTotal: boolean }[];
  };
  periodMetrics: Array<{
    periodId: string;
    label: string;
    total: number;
    totalTickets: number;
    zero: number;
    compliance: number;
    complianceRate: number;
    avgAgentScore: number;
    totalAudited: number;
  }>;
  sparklines: Record<string, DashboardSparklinePoint[]>;
  availableYears: number[];
  currentYear: number;
  availableServices: ServiceType[];
}

export interface SidakForecastPoint {
  label: string;
  date: string;
  value: number;
}

export interface SidakForecastHistoricalPoint extends SidakForecastPoint {
  periodId: string;
}

export interface SidakForecastProjectionPoint extends SidakForecastPoint {
  /** Mean absolute backtest error this many months ahead; null with too little history. */
  expectedError: number | null;
}

export interface SidakForecastSummary {
  /** Set only when `projectedChange` outgrows `expectedError`. */
  direction: "up" | "down" | "stable";
  /** Projected level minus the mean of the periods before the last three. */
  projectedChange: number;
  projectedChangePercent: number | null;
  confidence: "low" | "medium" | "high";
  method: "exponential-smoothing";
  /** Mean absolute one-month-ahead backtest error; null with too little history. */
  expectedError: number | null;
  sourcePointCount: number;
}

export interface SidakForecastSeries {
  scope: {
    type: "total" | "parameter";
    parameterId?: string;
    label: string;
  };
  historical: SidakForecastHistoricalPoint[];
  forecast: SidakForecastProjectionPoint[];
  summary: SidakForecastSummary;
  status: "ready";
}

export interface SidakForecastSeriesSet {
  total: SidakForecastSeries;
  parameters: Record<string, SidakForecastSeries>;
}

export interface SidakBatchForecastSnapshot {
  series: SidakForecastSeriesSet;
  insight: {
    text: string | null;
    status: "generated" | "unavailable";
  };
  cache: {
    status: "hit" | "generated" | "refreshed";
    filterKey: string;
    dataFingerprint: string;
  };
  generatedAt: string;
}

export type SidakForecastLookupStatus = "missing" | "fresh" | "stale";

/**
 * `status` describes the stored AI narration for this filter. `series` is the
 * projection computed from the current data, sent even when no snapshot
 * matches; `null` only when there are fewer than 2 completed periods.
 */
export interface SidakForecastLookupResult {
  status: SidakForecastLookupStatus;
  snapshot: SidakBatchForecastSnapshot | null;
  series: SidakForecastSeriesSet | null;
}

/** One "Perbarui": the selected filter plus every service × team with data. */
export interface SidakForecastRefreshAllResult {
  current: SidakForecastLookupResult;
  summary: {
    targets: number;
    generated: number;
    reused: number;
    failed: number;
  };
}

export interface SidakAgentForecastRequest {
  year?: number;
  serviceType?: ServiceType;
  folderIds?: string[];
  startMonth?: number;
  endMonth?: number;
  horizonMonths?: number;
}

export interface SidakAgentForecastHistoricalPoint {
  periodId: string;
  label: string;
  date: string;
  score: number;
  findingsCount: number;
  criticalFindingsCount: number;
}

export interface SidakAgentForecastEntry {
  agentId: string;
  nama: string;
  tim: string;
  batchName: string;
  jabatan: string | null;
  foto_url: string | null;
  /** Posisi foto dari Profiler. */
  photo_frame?: PhotoFrameValue | null;
  latestPeriodLabel: string;
  latestScore: number;
  latestFindingsCount: number;
  latestCriticalFindingsCount: number;
  projectedScore: number;
  projectedScoreChange: number;
  projectedFindings: number;
  projectedFindingsChange: number;
  /** Mean findings of the last three periods minus the mean of the periods before them. */
  findingsTrend: number;
  projectedCriticalFindings: number;
  projectedCriticalFindingsChange: number;
  sourcePointCount: number;
  forecastStatus: "improving" | "declining" | "stable" | "insufficient_data";
  confidence: "low" | "medium" | "high";
  historical: SidakAgentForecastHistoricalPoint[];
}

export interface SidakAgentForecastSummary {
  totalEligible: number;
  improvingCount: number;
  decliningCount: number;
  stableCount: number;
  watchlistCount: number;
  latestPeriodLabel: string;
}

export interface SidakAgentForecastResponse {
  improvingAgents: SidakAgentForecastEntry[];
  decliningAgents: SidakAgentForecastEntry[];
  stableAgents: SidakAgentForecastEntry[];
  watchlistAgents: SidakAgentForecastEntry[];
  summary: SidakAgentForecastSummary;
}

export interface SidakAgentRankQuickview {
  rank: number | null;
  total: number;
  scopeId: string | null;
  scopeLabel: string;
  basis: "least_findings_ytd";
}

export interface SidakAgentForecastQuickview {
  status: "improving" | "declining" | "stable" | "insufficient_data";
  label: "Membaik" | "Memburuk" | "Stabil/Stagnan" | "Data belum cukup";
  supportingText: string;
  findingsTrend: number | null;
  sourcePointCount: number;
  confidence: "low" | "medium" | "high" | null;
  horizonMonths: 3;
}

export interface SidakAgentQuickviewResponse {
  context: {
    agentId: string;
    year: number;
    serviceType: ServiceType;
    periodMode: "ytd";
  };
  combinedTeam: SidakAgentRankQuickview | null;
  leaderTeam: SidakAgentRankQuickview | null;
  forecast: SidakAgentForecastQuickview | null;
  /** EFEK sessions the agent joined; only for roles with `tna.read`. */
  efekTraining?: EfekTrainingEntry[];
}

// Single source for root-cause cluster ids. SIDAK root causes and the TNA
// cluster enum (tnaClusterIdSchema) both derive from this list.
export const rootCauseClusterIds = [
  "salah_nama_perusahaan_produk",
  "kelebihan_standar_jawaban",
  "salah_penggunaan_sistem",
  "hold_waktu_tunggu",
  "salah_jawaban",
  "proses_ideb_slik",
  "kurang_teliti_verifikasi_data",
  "kurang_paham_standar_jawaban",
  "kurang_menggali",
  "komunikasi_layanan",
  "lainnya",
] as const;
export type RootCauseClusterId = (typeof rootCauseClusterIds)[number];

export interface RootCauseEvidence {
  id: string;
  no_tiket: string | null;
  periodId: string | null;
  indicatorName: string;
  nilai: number;
  text: string;
}

export interface RootCausePeriodBreakdown {
  periodId: string;
  month: number;
  year: number;
  label: string;
  serviceType: ServiceType;
  findingsCount: number;
  criticalFindingsCount: number;
  affectedTickets: number;
}

export interface RootCauseTicketReference {
  no_tiket: string;
  periodId: string;
  periodLabel: string;
  findingsCount: number;
  criticalFindingsCount: number;
}

export interface RootCauseResult {
  clusterId: RootCauseClusterId;
  label: string;
  priority: number;
  findingsCount: number;
  affectedTickets: number;
  criticalFindingsCount: number;
  averageNilai: number;
  matchedKeywords: string[];
  recommendation: string;
  evidence: RootCauseEvidence[];
  periods: RootCausePeriodBreakdown[];
  ticketReferences?: RootCauseTicketReference[];
}

export interface AgentComparisonRow {
  key: string;
  label: string;
  agentCount: number;
  teamAverage: number;
  serviceAverage: number;
  teamAgentCount: number;
  serviceAgentCount: number;
}

export interface AgentComparisonScope {
  year: number;
  serviceType: ServiceType;
  startMonth: number;
  endMonth: number;
  teamLabel: string;
  serviceLabel: string;
}

export interface AgentComparisonTable {
  scope: AgentComparisonScope;
  rows: AgentComparisonRow[];
}

export interface AgentDetailData {
  indicators: QAIndicator[];
  periodSummaries: AgentPeriodSummary[];
  selectedPeriod?: AgentPeriodSummary | null;
  temuan: QATemuan[];
  phantomSessions: QATemuan[];
  weights: Record<ServiceType, ServiceWeight>;
  comparisonTable?: AgentComparisonTable;
  personalTrend: {
    labels: string[];
    datasets: { label: string; data: number[]; isTotal: boolean }[];
  };
  availableYears: number[];
  scoreHistory: {
    month: number;
    year: number;
    finalScore: number;
    nonCriticalScore: number;
    criticalScore: number;
    sessionCount: number;
    service_type: ServiceType;
  }[];
  rootCauses: RootCauseResult[];
  /**
   * Cara memilih 5 sesi terburuk yang berlaku saat data dimuat, supaya daftar
   * tiket terburuk di web sama dengan nilai dari API. Kosong: `nilai_terburuk`.
   */
  sessionSelection?: SidakSessionSelection;
  initialYear: number;
  initialService: ServiceType;
  initialTrendRange: { start: number; end: number };
  peserta: {
    id: string;
    nama: string;
    tim: string;
    batch_name: string;
    jabatan: string | null;
    foto_url: string | null;
    /** Posisi foto dari Profiler. */
    photo_frame?: PhotoFrameValue | null;
    bergabung_date: string | null;
  };
}

export const resolvedSidakInputConfigSchema = z.object({
  indicators: z.array(
    z.object({
      id: z.string().uuid(),
      service_type: serviceTypeSchema,
      name: z.string(),
      parameter_group: z.string().nullable().optional(),
      category: categorySchema,
      bobot: z.number(),
      has_na: z.boolean(),
      threshold: z.number().nullable().optional(),
      sort_order: z.number().int().optional(),
      ruleIndicatorId: z.string().uuid().nullable().optional(),
      legacyIndicatorId: z.string().uuid().nullable().optional(),
    }),
  ),
  weight: z.object({
    service_type: serviceTypeSchema,
    critical_weight: z.number(),
    non_critical_weight: z.number(),
    scoring_mode: scoringModeSchema,
  }),
  ruleVersionId: z.string().uuid().nullable(),
  hasDraftVersion: z.boolean(),
  /** Cara memilih 5 sesi terburuk untuk skor sementara Input Temuan. */
  sessionSelection: sidakSessionSelectionSchema.optional(),
});

export type ResolvedSidakInputConfig = z.infer<
  typeof resolvedSidakInputConfigSchema
>;
