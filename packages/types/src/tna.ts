import { z } from "zod";
import {
  categorySchema,
  rootCauseClusterIds,
  serviceTypeSchema,
  tanggalSchema,
  type RootCauseResult,
  type ServiceType,
} from "./sidak";
import type { EfekSessionStatus } from "./efek";
import type { PhotoFrameValue } from "./profiler";

export const tnaGapTypeSchema = z.enum([
  "knowledge",
  "skill",
  "proses",
  "perilaku",
]);
export const tnaOutcomeSchema = z.enum(["training", "eskalasi_non_training"]);
export const tnaInterventionTypeSchema = z.enum([
  "kelas",
  "kelompok_kecil",
  "coaching_individu",
]);
export const tnaPlanStatusSchema = z.enum([
  "draft",
  "aktif",
  "evaluasi",
  "selesai",
  "dibatalkan",
]);
export const tnaClusterIdSchema = z.enum(rootCauseClusterIds);
export const tnaAuditStatusSchema = z.enum(["audited", "no_audit"]);
export const tnaTrendStatusSchema = z.enum([
  "no_current_audit",
  "computed",
  "new_from_zero",
  "no_findings_both",
  "no_comparison_data",
  "period_in_progress",
]);
/** `berjalan`: the running SIDAK period (`getSidakOpenPeriod`) or later. */
export const tnaPeriodStatusSchema = z.enum(["berjalan", "selesai"]);
export type TnaGapType = z.infer<typeof tnaGapTypeSchema>;
export type TnaOutcome = z.infer<typeof tnaOutcomeSchema>;
export type TnaInterventionType = z.infer<typeof tnaInterventionTypeSchema>;
export type TnaPlanStatus = z.infer<typeof tnaPlanStatusSchema>;
export type TnaAuditStatus = z.infer<typeof tnaAuditStatusSchema>;
export type TnaTrendStatus = z.infer<typeof tnaTrendStatusSchema>;
export type TnaPeriodStatus = z.infer<typeof tnaPeriodStatusSchema>;

export const tnaProgramSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  description: z.string(),
  gap_type: tnaGapTypeSchema,
  trigger_clusters: z.array(tnaClusterIdSchema),
  service_types: z.array(serviceTypeSchema),
  suggested_modules: z.array(z.enum(["ketik", "pdkt", "telefun"])),
  is_active: z.boolean(),
  created_at: z.string().datetime({ offset: true }),
  // Phase 5 catalog revision and authorship (NULL for seeded programs).
  updated_at: z.string().datetime({ offset: true }),
  created_by: z.string().uuid().nullable(),
  updated_by: z.string().uuid().nullable(),
});
export type TnaProgram = z.infer<typeof tnaProgramSchema>;

// Phase 5 catalog (docs/archive/plans/tna-phase-5.md D25, K33, K35). Membership is
// checked against the code registries here; the database checks shape.
const uniqueArray = <T extends z.ZodTypeAny>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine((items) => new Set(items).size === items.length, "Duplikat");
const programFields = {
  name: z.string().trim().min(3).max(120),
  description: z.string().trim().min(10).max(1000),
  gap_type: tnaGapTypeSchema,
  trigger_clusters: uniqueArray(tnaClusterIdSchema, 20),
  service_types: uniqueArray(serviceTypeSchema, 10),
  suggested_modules: uniqueArray(z.enum(["ketik", "pdkt", "telefun"]), 3),
};
export const createTnaProgramSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9-]{2,47}$/),
    ...programFields,
  })
  .strict();
export type CreateTnaProgram = z.infer<typeof createTnaProgramSchema>;
export const updateTnaProgramSchema = z
  .object(programFields)
  .partial()
  .extend({ expected_updated_at: z.string().datetime({ offset: true }) })
  .strict()
  .refine(
    (input) => Object.keys(input).some((key) => key !== "expected_updated_at"),
    "Tidak ada perubahan",
  );
export type UpdateTnaProgram = z.infer<typeof updateTnaProgramSchema>;
export const setTnaProgramActiveSchema = z
  .object({
    active: z.boolean(),
    expected_updated_at: z.string().datetime({ offset: true }),
  })
  .strict();
export const tnaProgramsQuerySchema = z
  .object({ include_inactive: z.literal("1").optional() })
  .strict();
/** Catalog row with the number of plans (any status) that use the program. */
export type TnaCatalogProgram = TnaProgram & { plan_count: number };
export interface TnaProgramCoverage {
  /** P-2: clusters no active program triggers, excluding the catch-all `lainnya`. */
  uncovered_clusters: z.infer<typeof tnaClusterIdSchema>[];
}
/** Program shown on a plan: the activation snapshot when frozen (K34). */
export const tnaProgramSnapshotSchema = z
  .object({
    code: z.string(),
    name: z.string(),
    gap_type: tnaGapTypeSchema,
  })
  .strict();
export type TnaProgramSnapshot = z.infer<typeof tnaProgramSnapshotSchema>;

const count = z.number().int().nonnegative();
const finiteRate = z.number().finite().nonnegative();
export const tnaPeriodMetricsSchema = z.object({
  periodId: z.string().uuid(),
  auditedAgents: count,
  sampledSessions: count,
  findings: count,
  affectedAgents: count,
  ratePer100: finiteRate.nullable(),
  spreadPct: z.number().finite().min(0).max(100).nullable(),
  auditStatus: tnaAuditStatusSchema,
  insufficientData: z.boolean(),
});
export type TnaPeriodMetrics = z.infer<typeof tnaPeriodMetricsSchema>;
export const tnaMetricsSnapshotSchema = tnaPeriodMetricsSchema.extend({
  metric_version: z.literal(1),
  computed_at: z.string().datetime({ offset: true }),
  serviceType: serviceTypeSchema,
  indicatorId: z.string().uuid(),
  parameterName: z.string(),
  category: categorySchema,
  // Optional: snapshots frozen before the in-progress rule have no status.
  periodStatus: tnaPeriodStatusSchema.optional(),
  comparePeriods: z.array(tnaPeriodMetricsSchema),
  comparisonRatePer100: finiteRate.nullable(),
  trendStatus: tnaTrendStatusSchema,
  trendPct: z.number().finite().nullable(),
  isCandidate: z.boolean(),
  signals: z.array(z.enum(["tersebar", "naik", "kritikal"])),
  suggestedIntervention: tnaInterventionTypeSchema,
});
export type TnaMetricsSnapshot = z.infer<typeof tnaMetricsSnapshotSchema>;
export const tnaBaselineSnapshotSchema = tnaMetricsSnapshotSchema.extend({
  validation_drift: z.object({
    findings: z.number().int(),
    auditedAgents: z.number().int(),
  }),
});
export type TnaBaselineSnapshot = z.infer<typeof tnaBaselineSnapshotSchema>;

export const tnaFollowUpSchema = z.enum([
  "selesai_tuntas",
  "perlu_rencana_lanjutan",
  "eskalasi_non_training",
]);
export type TnaFollowUp = z.infer<typeof tnaFollowUpSchema>;

export const tnaVerdictSchema = z.enum([
  "tercapai",
  "tercapai_sebagian",
  "tidak_tercapai",
]);
export type TnaVerdict = z.infer<typeof tnaVerdictSchema>;
export const tnaCohortMetricsSchema = z
  .object({
    agents: count,
    findings: count,
    sampledSessions: count,
    ratePer100: finiteRate.nullable(),
    spreadPct: z.number().finite().min(0).max(100).nullable(),
  })
  .strict();
export type TnaCohortMetrics = z.infer<typeof tnaCohortMetricsSchema>;
const cohortComparisonSchema = z
  .object({
    baseline: tnaCohortMetricsSchema,
    evaluation: tnaCohortMetricsSchema,
    delta: z.number().finite().nullable(),
  })
  .strict();
export const tnaEvaluationSnapshotSchema = z
  .object({
    metric_version: z.literal(1),
    computed_at: z.string().datetime({ offset: true }),
    evaluation_period_id: z.string().uuid(),
    population: tnaPeriodMetricsSchema.strict(),
    baseline_recompute_drift: z
      .object({ findings: z.number().int(), auditedAgents: z.number().int() })
      .strict(),
    cohorts: z
      .object({
        participants: cohortComparisonSchema,
        comparison: cohortComparisonSchema,
        comparison_small: z.boolean(),
        net_effect: z.number().finite().nullable(),
      })
      .strict(),
    verdict: tnaVerdictSchema.nullable(),
  })
  .strict();
export type TnaEvaluationSnapshot = z.infer<typeof tnaEvaluationSnapshotSchema>;
export const tnaParticipantEvaluationSchema = z
  .object({
    participant_id: z.string().uuid(),
    peserta_id: z.string().uuid().nullable(),
    baseline_findings: count.nullable(),
    baseline_sessions: count.nullable(),
    baseline_sessions_source: z.enum(["frozen", "recomputed", "unavailable"]),
    eval_findings: count.nullable(),
    eval_sessions: count.nullable(),
    audited_in_eval: z.boolean(),
  })
  .strict();
export type TnaParticipantEvaluation = z.infer<
  typeof tnaParticipantEvaluationSchema
>;
export const tnaEvaluationPeriodOptionSchema = z
  .object({
    id: z.string().uuid(),
    month: z.number().int().min(1).max(12),
    year: z.number().int(),
    auditStatus: tnaAuditStatusSchema,
    is_default: z.boolean(),
  })
  .strict();
export type TnaEvaluationPeriodOption = z.infer<
  typeof tnaEvaluationPeriodOptionSchema
>;
export const tnaPeriodOptionSchema = z
  .object({
    id: z.string().uuid(),
    month: z.number().int().min(1).max(12),
    year: z.number().int(),
    status: tnaPeriodStatusSchema,
    is_default: z.boolean(),
  })
  .strict();
export type TnaPeriodOption = z.infer<typeof tnaPeriodOptionSchema>;

export const tnaParametersQuerySchema = z.object({
  service_type: serviceTypeSchema,
  period_id: z.string().uuid(),
  compare_count: z.coerce.number().int().min(1).max(6).default(2),
  scope: z.enum(["candidates", "all"]).default("candidates"),
});
export const tnaParameterDetailQuerySchema = tnaParametersQuerySchema
  .omit({ scope: true })
  .extend({ indicator_id: z.string().uuid() });
export const createTnaNeedSchema = z
  .object({
    service_type: serviceTypeSchema,
    period_id: z.string().uuid(),
    indicator_id: z.string().uuid(),
    compare_count: z.number().int().min(1).max(6).default(2),
    validated_cluster_id: tnaClusterIdSchema,
    cause_note: z.string().trim().min(10).max(2000),
    gap_type: tnaGapTypeSchema,
    outcome: tnaOutcomeSchema,
    previous_plan_id: z.string().uuid().optional(),
  })
  .strict();
export type CreateTnaNeed = z.infer<typeof createTnaNeedSchema>;
export interface TnaNeed extends Omit<CreateTnaNeed, "previous_plan_id"> {
  id: string;
  previous_plan_id?: string | null;
  validation_snapshot: TnaMetricsSnapshot;
  suggested_cluster_id: z.infer<typeof tnaClusterIdSchema> | null;
  created_by: string;
  created_at: string;
}

const participantIds = z
  .array(z.string().uuid())
  .min(1)
  .max(200)
  .refine(
    (ids) => new Set(ids).size === ids.length,
    "Peserta tidak boleh duplikat",
  );
// Phase 3 practice targets and progress (docs/archive/plans/tna-phase-3.md D15-D17).
export const tnaPracticeModuleSchema = z.enum(["ketik", "pdkt", "telefun"]);
export type TnaPracticeModule = z.infer<typeof tnaPracticeModuleSchema>;
export const tnaPracticeStatusSchema = z.enum([
  "belum_mulai",
  "berjalan",
  "memenuhi",
]);
export type TnaPracticeStatus = z.infer<typeof tnaPracticeStatusSchema>;
export const tnaPracticeTargetSchema = z
  .object({
    module: tnaPracticeModuleSchema,
    min_sessions: z.number().int().min(1).max(20),
  })
  .strict();
export type TnaPracticeTarget = z.infer<typeof tnaPracticeTargetSchema>;
/** Display labels shared by the API narrative and the web UI. */
export const TNA_PRACTICE_MODULE_LABELS: Record<TnaPracticeModule, string> = {
  ketik: "KETIK",
  pdkt: "PDKT",
  telefun: "Telefun",
};
/** "KETIK 2 sesi, Telefun 1 sesi"; empty string when there are no targets. */
export const formatTnaPracticeTargets = (targets: TnaPracticeTarget[]) =>
  targets
    .map(
      (t) => `${TNA_PRACTICE_MODULE_LABELS[t.module]} ${t.min_sessions} sesi`,
    )
    .join(", ");
export const tnaPracticeEntrySchema = z
  .object({
    sessions: count,
    // Native module scale: KETIK/PDKT 0-100, Telefun 0-10 (Q-2).
    avg_score: z.number().finite().nonnegative().nullable(),
    status: tnaPracticeStatusSchema,
  })
  .strict();
export type TnaPracticeEntry = z.infer<typeof tnaPracticeEntrySchema>;
export const tnaPracticeModulesSchema = z
  .object({
    ketik: tnaPracticeEntrySchema.optional(),
    pdkt: tnaPracticeEntrySchema.optional(),
    telefun: tnaPracticeEntrySchema.optional(),
  })
  .strict();
export type TnaPracticeModules = z.infer<typeof tnaPracticeModulesSchema>;
export interface TnaParticipantPractice {
  participant_id: string;
  peserta_id: string | null;
  modules: TnaPracticeModules;
}
export interface TnaPracticeSummary {
  module: TnaPracticeModule;
  min_sessions: number;
  met: number;
  total: number;
}
export interface TnaPlanPractice {
  /** live: computed from current history; frozen: stored at completion;
   * unavailable: history could not be read (retryable). */
  state: "live" | "frozen" | "unavailable";
  participants: TnaParticipantPractice[];
  summary: TnaPracticeSummary[];
}
// Whole target set; at most one entry per module (D15). Omit on PATCH to keep.
const practiceTargets = z
  .array(tnaPracticeTargetSchema)
  .max(3)
  .refine(
    (targets) => new Set(targets.map((t) => t.module)).size === targets.length,
    "Modul latihan tidak boleh duplikat",
  );
const draftFields = z.object({
  title: z.string().trim().min(5).max(160),
  intervention_type: tnaInterventionTypeSchema,
  start_date: tanggalSchema,
  end_date: tanggalSchema,
  evaluation_due_date: tanggalSchema,
  target_max_rate_per_100: z.number().finite().min(0).max(100),
  target_max_spread_pct: z.number().finite().min(0).max(100),
});
export const createTnaPlanSchema = draftFields
  .extend({
    need_id: z.string().uuid(),
    program_id: z.string().uuid(),
    participant_peserta_ids: participantIds,
    practice_targets: practiceTargets.optional(),
  })
  .strict()
  .refine(
    (p) => p.end_date >= p.start_date && p.evaluation_due_date > p.end_date,
    {
      message: "Tanggal rencana dan evaluasi tidak valid",
      path: ["evaluation_due_date"],
    },
  );
export const updateTnaDraftPlanSchema = draftFields
  .partial()
  .extend({
    expected_updated_at: z.string().datetime({ offset: true }),
    participant_peserta_ids: participantIds.optional(),
    practice_targets: practiceTargets.optional(),
  })
  .strict();
export const tnaPlanTransitionSchema = z
  .object({ expected_updated_at: z.string().datetime({ offset: true }) })
  .strict();
export const tnaEvaluationPeriodInputSchema = tnaPlanTransitionSchema.extend({
  evaluation_period_id: z.string().uuid(),
});
export const completeTnaPlanSchema = tnaPlanTransitionSchema.extend({
  conclusion_note: z.string().trim().min(10).max(2000),
  follow_up: tnaFollowUpSchema,
});
export const cancelTnaPlanSchema = tnaPlanTransitionSchema.extend({
  cancel_reason: z.string().trim().min(10).max(1000).optional(),
});
export type TnaEvaluationPeriodInput = z.infer<
  typeof tnaEvaluationPeriodInputSchema
>;
export type CompleteTnaPlan = z.infer<typeof completeTnaPlanSchema>;
export type CancelTnaPlan = z.infer<typeof cancelTnaPlanSchema>;
export type CreateTnaPlan = z.infer<typeof createTnaPlanSchema>;
export type UpdateTnaDraftPlan = z.infer<typeof updateTnaDraftPlanSchema>;
export interface TnaPlan extends z.infer<typeof draftFields> {
  id: string;
  need_id: string;
  program_id: string;
  status: TnaPlanStatus;
  baseline_snapshot: TnaBaselineSnapshot | null;
  evaluation_period_id?: string | null;
  evaluation_snapshot?: TnaEvaluationSnapshot | null;
  evaluation_started_at?: string | null;
  verdict?: z.infer<typeof tnaVerdictSchema> | null;
  conclusion_note?: string | null;
  follow_up?: TnaFollowUp | null;
  completed_at?: string | null;
  cancel_reason?: string | null;
  evaluation_due?: boolean;
  activated_at: string | null;
  cancelled_at: string | null;
  /** Phase 5: frozen at activation; NULL for drafts and earlier plans. */
  program_snapshot?: TnaProgramSnapshot | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}
export interface TnaPlanParticipant {
  id: string;
  plan_id: string;
  peserta_id: string | null;
  peserta_name_snapshot: string;
  team_snapshot: string | null;
  baseline_findings: number | null;
  baseline_sessions?: number | null;
  eval_findings?: number | null;
  eval_sessions?: number | null;
  audited_in_eval?: boolean | null;
  was_affected: boolean | null;
  practice_snapshot?: TnaPracticeModules | null;
}
export const tnaPlanSchema = draftFields.extend({
  id: z.string().uuid(),
  need_id: z.string().uuid(),
  program_id: z.string().uuid(),
  status: tnaPlanStatusSchema,
  baseline_snapshot: tnaBaselineSnapshotSchema.nullable(),
  evaluation_period_id: z.string().uuid().nullable(),
  evaluation_snapshot: tnaEvaluationSnapshotSchema.nullable(),
  evaluation_started_at: z.string().datetime({ offset: true }).nullable(),
  verdict: tnaVerdictSchema.nullable(),
  conclusion_note: z.string().nullable(),
  follow_up: tnaFollowUpSchema.nullable(),
  completed_at: z.string().datetime({ offset: true }).nullable(),
  cancel_reason: z.string().nullable(),
  activated_at: z.string().datetime({ offset: true }).nullable(),
  cancelled_at: z.string().datetime({ offset: true }).nullable(),
  program_snapshot: tnaProgramSnapshotSchema.nullable(),
  created_by: z.string().uuid(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
});
export const tnaPlanParticipantSchema = z.object({
  id: z.string().uuid(),
  plan_id: z.string().uuid(),
  peserta_id: z.string().uuid().nullable(),
  peserta_name_snapshot: z.string(),
  team_snapshot: z.string().nullable(),
  baseline_findings: count.nullable(),
  baseline_sessions: count.nullable(),
  eval_findings: count.nullable(),
  eval_sessions: count.nullable(),
  audited_in_eval: z.boolean().nullable(),
  was_affected: z.boolean().nullable(),
  practice_snapshot: tnaPracticeModulesSchema.nullable().optional(),
});
export const tnaPlansQuerySchema = z.object({
  status: tnaPlanStatusSchema.optional(),
  due: z.enum(["0", "1"]).optional(),
});
/** Phase 6 K42/P-4: `GET /tna/plans/due-count` for the navigation badge. */
export interface TnaDueCount {
  count: number;
}

// Phase 6 effectiveness dashboard (docs/archive/plans/tna-phase-6.md D28-D29,
// K39, P-1, P-2). Dates are Asia/Jakarta calendar days of `completed_at`.
const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    // Invalid dates parse to NaN (toISOString would throw); rollovers such as
    // 2026-02-30 parse but come back as another day.
    const time = Date.parse(`${value}T00:00:00Z`);
    return (
      Number.isFinite(time) && new Date(time).toISOString().startsWith(value)
    );
  });
export const tnaEffectivenessGroupBySchema = z.enum([
  "program",
  "gap_type",
  "service",
]);
export type TnaEffectivenessGroupBy = z.infer<
  typeof tnaEffectivenessGroupBySchema
>;
export const tnaEffectivenessQuerySchema = z
  .object({
    from: calendarDate.optional(),
    to: calendarDate.optional(),
    group_by: tnaEffectivenessGroupBySchema.default("program"),
  })
  .strict()
  .refine((q) => !q.from || !q.to || q.from <= q.to, "from setelah to");
export type TnaEffectivenessQuery = z.infer<typeof tnaEffectivenessQuerySchema>;
export type TnaVerdictCounts = Record<TnaVerdict, number>;
export interface TnaEffectivenessStats {
  completed: number;
  verdicts: TnaVerdictCounts;
  /** Share of `tercapai` in percent; null without completed plans. */
  fully_achieved_pct: number | null;
  /** Median of baseline rate minus evaluation rate per 100 sessions. */
  median_rate_drop: number | null;
  /** Median days from activation to completion. */
  median_duration_days: number | null;
}
export interface TnaEffectivenessGroup extends TnaEffectivenessStats {
  /** Program code (frozen snapshot), need gap type, or service type. */
  key: string;
  /** Program name for program groups; the UI labels gap and service keys. */
  label: string | null;
  follow_ups: Record<TnaFollowUp, number>;
  /** Fewer than 3 completed plans ("Data sedikit"). */
  thin: boolean;
  /** P-2: the plans behind the numbers, newest completion first. */
  plans: Array<{
    id: string;
    title: string;
    verdict: TnaVerdict;
    completed_at: string;
  }>;
}
export interface TnaEffectiveness {
  group_by: TnaEffectivenessGroupBy;
  from: string | null;
  to: string | null;
  summary: TnaEffectivenessStats;
  groups: TnaEffectivenessGroup[];
}
export type TnaParticipantBaseline = {
  peserta_id: string | null;
  baseline_findings: number;
  baseline_sessions?: number;
  was_affected: boolean;
};
export const tnaParametersResponseSchema = z.object({
  items: z.array(tnaMetricsSnapshotSchema),
  compare_period_ids: z.array(z.string().uuid()),
  selected_audit_status: tnaAuditStatusSchema,
  selected_period_status: tnaPeriodStatusSchema,
  insufficientData: z.boolean(),
});
export type TnaParametersResponse = z.infer<typeof tnaParametersResponseSchema>;
export interface TnaPlanDetail {
  plan: TnaPlan;
  /** Service measured by the need; prefills a linked EFEK session. */
  service_type: ServiceType;
  /** P-3: activation snapshot when present, else the current catalog row. */
  program: TnaProgramSnapshot & { source: "snapshot" | "catalog" };
  participants: TnaPlanParticipant[];
  preview: TnaBaselineSnapshot | null;
  participant_preview: TnaParticipantBaseline[] | null;
  narrative: string;
  evaluation_narrative?: string | null;
  evaluation?: TnaEvaluationSnapshot | null;
  participant_evaluation?: TnaParticipantEvaluation[] | null;
  evaluation_period_options?: TnaEvaluationPeriodOption[];
  practice_targets?: TnaPracticeTarget[];
  practice?: TnaPlanPractice | null;
  /** Informational only: never feeds the TNA verdict. */
  efek: TnaPlanEfek;
}

/** Linked EFEK sessions shown on a plan. `unavailable` keeps the plan readable. */
export type TnaPlanEfek =
  | { state: "ok"; sessions: TnaPlanEfekSession[] }
  | { state: "unavailable" };

export interface TnaPlanEfekSession {
  id: string;
  program_code: string;
  title: string;
  start_date: string;
  end_date: string;
  participant_count: number;
  /** Participants also listed on the plan roster. */
  roster_overlap: number;
  status: EfekSessionStatus;
  mean_delta: number | null;
}

export interface TnaParameterDetail {
  metrics: TnaMetricsSnapshot;
  affected_agents: Array<{
    peserta_id: string;
    nama: string | null;
    tim: string | null;
    /** Foto Profiler yang sudah ditandatangani; null bila tidak ada. */
    foto_url: string | null;
    photo_frame: PhotoFrameValue | null;
    findings: number;
  }>;
  clusters: RootCauseResult[];
  sample_tickets: Array<{
    id: string;
    peserta_id: string;
    no_tiket: string;
    ketidaksesuaian: string | null;
    sebaiknya: string | null;
  }>;
  suggested_programs: TnaProgram[];
}
// Read rows from `select("*")`: unlike the strict input schema, tolerate
// additive columns so a migration can land before the API that knows them.
export const tnaNeedSchema = z.object({
  ...createTnaNeedSchema.shape,
  id: z.string().uuid(),
  previous_plan_id: z.string().uuid().nullable(),
  validation_snapshot: tnaMetricsSnapshotSchema,
  suggested_cluster_id: tnaClusterIdSchema.nullable(),
  created_by: z.string().uuid(),
  created_at: z.string().datetime({ offset: true }),
});
export const tnaNeedsQuerySchema = z.object({
  service_type: serviceTypeSchema.optional(),
  period_id: z.string().uuid().optional(),
  outcome: tnaOutcomeSchema.optional(),
});
export type TnaNeedsQuery = z.infer<typeof tnaNeedsQuerySchema>;
export interface TnaNeedDetail {
  need: TnaNeed;
  plans: TnaPlan[];
}
