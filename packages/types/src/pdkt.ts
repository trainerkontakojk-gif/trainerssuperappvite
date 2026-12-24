import { z } from "zod";
import { DEFAULT_AI_MODEL_ID } from "./ai-models";
import type { SimulationSubjectSnapshot } from "./simulation-subject";
import { simulationSubjectSelectionSchema } from "./simulation-subject";

// ── PDKT Types ────────────────────────────────────────
export const PDKT_EVALUATION_ERROR_CODES = [
  "ai_unavailable",
  "ai_invalid_output",
  "evaluation_failed",
] as const;
export type PdktEvaluationErrorCode =
  (typeof PDKT_EVALUATION_ERROR_CODES)[number];
export const PDKT_PROMPT_INPUT_LIMITS = {
  id: 200,
  timestamp: 100,
  shortText: 500,
  longText: 50_000,
  emailAddress: 320,
  modelId: 300,
  recipientCount: 50,
  issueCount: 100,
  issueText: 2_000,
  feedback: 20_000,
  imagePromptCount: 3,
  imagePrompt: 2_000,
} as const;

export type WritingStyleMode = "realistic" | "training";

export type PdktPrimaryRecipientType = "ojk" | "reported_company";

/**
 * Arah balasan yang dinilai. `reply_to_ojk_request_in_company_email`: header
 * Kepada perusahaan + Tembusan OJK, tetapi isi email meminta bantuan OJK, jadi
 * OJK tetap lawan bicara utama yang harus menjawab sesuai kasus.
 */
export const pdktReplyIntentSchema = z.enum([
  "reply_to_company_with_ojk_cc",
  "reply_to_ojk",
  "reply_to_ojk_request_in_company_email",
]);
export type PdktReplyIntent = z.infer<typeof pdktReplyIntentSchema>;

export interface PdktRecipientContext {
  primaryRecipientType: PdktPrimaryRecipientType;
  primaryRecipientAddress: string;
  ccRecipients: string[];
  replyIntent: PdktReplyIntent;
}

export interface PdktEvaluationScoreBreakdown {
  recipientDirectionScore: number;
  normativeResponseScore: number;
  clarityScore: number;
  typoScore: number;
  templateComplianceScore: number;
}

export const pdktExpectedAnswerAlignmentSchema = z
  .object({
    category: z.enum(["Sesuai", "Hampir sesuai", "Berbeda sama sekali"]),
    reason: z.string().trim().min(1).max(PDKT_PROMPT_INPUT_LIMITS.issueText),
  })
  .strict();
export type PdktExpectedAnswerAlignment = z.infer<
  typeof pdktExpectedAnswerAlignmentSchema
>;

// ── Evaluasi Edukatif (edu layer) ────────────────────────
export type PdktDimensionKey =
  "recipientDirection" | "normative" | "clarity" | "typo" | "template";

/** Urutan tetap dimensi penilaian (dipakai untuk prioritas dan validasi). */
export const PDKT_DIMENSION_KEYS = [
  "recipientDirection",
  "normative",
  "clarity",
  "typo",
  "template",
] as const satisfies readonly PdktDimensionKey[];

/** Shape requested from the model — no priority field from AI. */
export interface PdktActionItemAI {
  dimension: PdktDimensionKey;
  text: string;
  example?: string;
  /** Kalimat di balasan agent yang dimaksud; hanya disimpan bila ketemu. */
  quote?: string;
}

export interface PdktActionItem extends PdktActionItemAI {
  /** Backend-deterministic ranking (1..n) — the single source of priority. */
  priorityRank: number;
}

/** Explanation accepted only when its quote occurs in the agent reply. */
export interface PdktDimensionExplanation {
  reason: string;
  quote: string;
}

export interface PdktEvaluationEdu {
  dimensionExplanations?: Partial<
    Record<PdktDimensionKey, PdktDimensionExplanation>
  >;
  dimensionTips?: Partial<Record<PdktDimensionKey, string>>;
  /** Additional tips — non-authoritative; ordering lives in actionItems[].priorityRank. */
  improvementTips?: string[];
  actionItems: PdktActionItem[]; // max 5
  suggestedRewrite: {
    subject?: string;
    body: string;
    highlights?: string[];
  } | null;
}

export type ConsumerNameMentionPattern =
  "random" | "upfront" | "middle" | "late" | "none";

export type ResolvedConsumerNameMentionPattern =
  "upfront" | "middle" | "late" | "none";

export const pdktConsumerTypeSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  difficulty: z.enum(["Easy", "Medium", "Hard"]).optional(),
  tone: z.string().optional(),
  isCustom: z.boolean().optional(),
});
export type PdktConsumerType = z.infer<typeof pdktConsumerTypeSchema>;

export const pdktScenarioIdentitySchema = z.object({
  name: z.string().optional(),
  bodyName: z.string().optional(),
  email: z.string().optional(),
  city: z.string().optional(),
});
export type PdktScenarioIdentity = z.infer<typeof pdktScenarioIdentitySchema>;

export const pdktScenarioSchema = z.object({
  id: z.string(),
  category: z.string(),
  title: z.string(),
  description: z.string(),
  isActive: z.boolean(),
  expectedAnswer: z.string().max(PDKT_PROMPT_INPUT_LIMITS.longText).optional(),
  primaryRecipientType: z.enum(["ojk", "reported_company"]).optional(),
  /** Hanya berlaku untuk `reported_company`: isi email juga meminta bantuan OJK. */
  ojkRequestInBody: z.boolean().optional(),
  recipientMode: z.enum(["single", "multiple"]).optional(),
  recipientEmails: z.array(z.string()).optional(),
  script: z.string().optional(),
  sampleEmailTemplate: z
    .object({
      subject: z.string().optional(),
      body: z.string(),
    })
    .optional(),
  alwaysUseSampleEmail: z.boolean().optional(),
  attachmentImages: z.array(z.string()).optional(),
  identity: pdktScenarioIdentitySchema.optional(),
});
export type PdktScenario = z.infer<typeof pdktScenarioSchema>;

export const pdktIdentitySchema = z.object({
  name: z.string(),
  email: z.string(),
  city: z.string(),
  bodyName: z.string(),
});
export type PdktIdentity = z.infer<typeof pdktIdentitySchema>;

const boundedPromptString = (max: number) => z.string().max(max);

export const pdktPromptRecipientContextSchema = z.object({
  primaryRecipientType: z.enum(["ojk", "reported_company"]),
  primaryRecipientAddress: boundedPromptString(
    PDKT_PROMPT_INPUT_LIMITS.emailAddress,
  ),
  ccRecipients: z
    .array(boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.emailAddress))
    .max(PDKT_PROMPT_INPUT_LIMITS.recipientCount),
  replyIntent: pdktReplyIntentSchema,
});

export const pdktPromptConsumerTypeSchema = pdktConsumerTypeSchema.extend({
  id: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.id),
  name: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
  description: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.longText),
  tone: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText).optional(),
});

export const pdktPromptScenarioSchema = pdktScenarioSchema
  .omit({ identity: true, expectedAnswer: true })
  .extend({
    id: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.id),
    category: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
    title: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
    description: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.longText),
    recipientEmails: z
      .array(boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.emailAddress))
      .max(PDKT_PROMPT_INPUT_LIMITS.recipientCount)
      .optional(),
    script: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.longText).optional(),
    sampleEmailTemplate: z
      .object({
        subject: boundedPromptString(
          PDKT_PROMPT_INPUT_LIMITS.shortText,
        ).optional(),
        body: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.longText),
      })
      .optional(),
  });

/** Session creation may carry an evaluation-only reference; generation prompt schemas do not. */
export const pdktSessionScenarioSchema = pdktPromptScenarioSchema.extend({
  expectedAnswer: boundedPromptString(
    PDKT_PROMPT_INPUT_LIMITS.longText,
  ).optional(),
});

export const pdktPromptIdentitySchema = pdktIdentitySchema.extend({
  name: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
  email: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.emailAddress),
  city: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
  bodyName: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
});

export const pdktSessionConfigSchema = z.object({
  scenarios: z.array(pdktScenarioSchema),
  consumerType: pdktConsumerTypeSchema,
  identity: pdktIdentitySchema,
  recipientContext: z
    .object({
      primaryRecipientType: z.enum(["ojk", "reported_company"]),
      primaryRecipientAddress: z.string(),
      ccRecipients: z.array(z.string()),
      replyIntent: pdktReplyIntentSchema,
    })
    .optional(),
  enableImageGeneration: z.boolean().default(true),
  selectedModel: z.string().default(DEFAULT_AI_MODEL_ID),
  resolvedConsumerNameMentionPattern: z
    .enum(["upfront", "middle", "late", "none"])
    .default("none"),
  writingStyleMode: z.enum(["realistic", "training"]).default("training"),
});
export type PdktSessionConfig = z.infer<typeof pdktSessionConfigSchema>;

const pdktPromptSessionConfigFields = {
  consumerType: pdktPromptConsumerTypeSchema,
  identity: pdktPromptIdentitySchema,
  recipientContext: pdktPromptRecipientContextSchema.optional(),
  selectedModel: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.modelId).default(
    DEFAULT_AI_MODEL_ID,
  ),
};

export const pdktPromptSessionConfigSchema = pdktSessionConfigSchema.extend({
  ...pdktPromptSessionConfigFields,
  scenarios: z.array(pdktPromptScenarioSchema).length(1),
});

export const pdktMailboxPromptSessionConfigSchema =
  pdktSessionConfigSchema.extend({
    ...pdktPromptSessionConfigFields,
    scenarios: z.array(pdktPromptScenarioSchema).max(1),
  });

export const pdktEvaluationSessionConfigSchema =
  pdktPromptSessionConfigSchema.extend({
    scenarios: z.array(pdktSessionScenarioSchema).length(1),
  });

export const pdktMailboxSessionConfigSchema =
  pdktMailboxPromptSessionConfigSchema.extend({
    scenarios: z.array(pdktSessionScenarioSchema).max(1),
  });

const pdktAiScoreSchema = z.number().finite().min(0).max(100);

export const pdktAiScoreBreakdownSchema = z
  .object({
    recipientDirectionScore: pdktAiScoreSchema,
    normativeResponseScore: pdktAiScoreSchema,
    clarityScore: pdktAiScoreSchema,
    typoScore: pdktAiScoreSchema,
    templateComplianceScore: pdktAiScoreSchema,
  })
  .strict();

const pdktEmailAiOutputBaseSchema = z
  .object({
    subject: z.string().max(PDKT_PROMPT_INPUT_LIMITS.shortText),
    body: z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.longText),
  })
  .strict();

export const pdktGeneratedEmailAiOutputSchema = pdktEmailAiOutputBaseSchema
  .extend({
    imagePrompts: z
      .array(z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.imagePrompt))
      .max(PDKT_PROMPT_INPUT_LIMITS.imagePromptCount)
      .optional(),
  })
  .strict();

export const pdktTemplateAiOutputSchema = pdktEmailAiOutputBaseSchema;
export const pdktInitialEmailAiOutputSchema = pdktGeneratedEmailAiOutputSchema;

export const pdktEducationAiOutputSchema = z
  .object({
    dimensionExplanations: z
      .record(
        z.string(),
        z.object({
          reason: z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText),
          quote: z.string().max(300),
        }),
      )
      .optional(),
    dimensionTips: z
      .record(z.string(), z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText))
      .optional(),
    improvementTips: z
      .array(z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText))
      .max(5)
      .optional(),
    actionItems: z
      .array(
        z.object({
          dimension: z.enum([
            "recipientDirection",
            "normative",
            "clarity",
            "typo",
            "template",
          ]),
          text: z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.issueText),
          example: z
            .string()
            .max(PDKT_PROMPT_INPUT_LIMITS.issueText)
            .optional(),
          quote: z.string().max(300).optional(),
        }),
      )
      .max(5)
      .optional(),
    suggestedRewrite: z
      .object({
        subject: z.string().max(PDKT_PROMPT_INPUT_LIMITS.shortText).optional(),
        body: z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.longText),
        highlights: z.array(z.string()).max(5).optional(),
      })
      .nullish(),
  })
  .optional();

export const pdktEvaluationAiOutputSchema = z
  .object({
    score: pdktAiScoreSchema,
    scoreBreakdown: pdktAiScoreBreakdownSchema,
    typos: z
      .array(z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText))
      .max(PDKT_PROMPT_INPUT_LIMITS.issueCount),
    clarityIssues: z
      .array(z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText))
      .max(PDKT_PROMPT_INPUT_LIMITS.issueCount),
    contentGaps: z
      .array(z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText))
      .max(PDKT_PROMPT_INPUT_LIMITS.issueCount),
    feedback: z.string().max(PDKT_PROMPT_INPUT_LIMITS.feedback),
    edu: pdktEducationAiOutputSchema,
    expectedAnswerAlignment: pdktExpectedAnswerAlignmentSchema.optional(),
  })
  .strict();

export const PDKT_REPLY_ANNOTATION_LIMITS = {
  count: 12,
  quote: 300,
} as const;

/**
 * Catatan AI yang menunjuk kalimat di balasan agent, sesudah dinormalkan backend.
 * `start`/`end` adalah posisi (indeks karakter) di body balasan; `null` bila
 * kutipan tidak ketemu atau bertumpuk, sehingga catatan tampil tanpa tanda.
 */
export const pdktReplyAnnotationSchema = z
  .object({
    quote: z.string().min(1).max(PDKT_REPLY_ANNOTATION_LIMITS.quote),
    dimension: z.enum(PDKT_DIMENSION_KEYS),
    note: z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.issueText),
    kind: z.enum(["transition"]).optional(),
    example: z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText).optional(),
    start: z.number().int().nonnegative().nullable(),
    end: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type PdktReplyAnnotation = z.infer<typeof pdktReplyAnnotationSchema>;

export const pdktStoredReplyAnnotationsSchema = z
  .array(pdktReplyAnnotationSchema)
  .max(PDKT_REPLY_ANNOTATION_LIMITS.count);

export const PDKT_CONSUMER_POINT_LIMITS = { count: 5, quote: 300 } as const;
export const PDKT_CONSUMER_POINT_STATUSES = [
  "answered",
  "partial",
  "unanswered",
] as const;
export const pdktConsumerPointSchema = z
  .object({
    quote: z.string().min(1).max(PDKT_CONSUMER_POINT_LIMITS.quote),
    summary: z.string().min(1).max(PDKT_PROMPT_INPUT_LIMITS.issueText),
    status: z.enum(PDKT_CONSUMER_POINT_STATUSES),
    reason: z.string().max(PDKT_PROMPT_INPUT_LIMITS.issueText).nullable(),
    start: z.number().int().nonnegative().nullable(),
    end: z.number().int().nonnegative().nullable(),
    replyQuote: z.string().max(PDKT_CONSUMER_POINT_LIMITS.quote).nullable(),
    replyEnd: z.number().int().nonnegative().nullable(),
  })
  .strict();
export type PdktConsumerPoint = z.infer<typeof pdktConsumerPointSchema>;
export const pdktStoredConsumerPointsSchema = z
  .array(pdktConsumerPointSchema)
  .max(PDKT_CONSUMER_POINT_LIMITS.count);

export interface PdktEvaluationResult {
  score: number;
  feedback: string;
  typos: string[];
  clarityIssues: string[];
  contentGaps: string[];
  scoreBreakdown?: PdktEvaluationScoreBreakdown;
  edu?: PdktEvaluationEdu;
  expectedAnswerAlignment?: PdktExpectedAnswerAlignment;
  annotations?: PdktReplyAnnotation[];
  consumerPoints?: PdktConsumerPoint[];
}

export type MailboxStatus = "open" | "replied" | "deleted";

export const pdktAttachmentDiagnosticsSchema = z.object({
  source: z.enum(["manual", "ai", "none"]),
  status: z.enum(["attached", "skipped", "failed"]),
  reason: z
    .enum([
      "manual-attachment",
      "disabled",
      "provider-error",
      "empty-output",
      "oversized-output",
      "unsupported-model",
    ])
    .optional(),
  attemptedModel: z.string().optional(),
  provider: z.enum(["gemini", "openai"]).optional(),
  message: z.string().optional(),
});
export type PdktAttachmentDiagnostics = z.infer<
  typeof pdktAttachmentDiagnosticsSchema
>;

export const emailMessageSchema = z.object({
  id: z.string(),
  from: z.string(),
  to: z.string(),
  subject: z.string(),
  body: z.string(),
  timestamp: z.string(),
  isAgent: z.boolean(),
  recipientContext: z
    .object({
      primaryRecipientType: z.enum(["ojk", "reported_company"]),
      primaryRecipientAddress: z.string(),
      ccRecipients: z.array(z.string()),
      replyIntent: pdktReplyIntentSchema,
    })
    .optional(),
  attachments: z.array(z.string()).optional(),
  attachmentSource: z.enum(["manual", "ai", "none"]).optional(),
  attachmentWarning: z.string().optional(),
  attachmentDiagnostics: pdktAttachmentDiagnosticsSchema.optional(),
});
export type EmailMessage = z.infer<typeof emailMessageSchema>;

export const pdktPromptEmailMessageSchema = emailMessageSchema.extend({
  id: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.id),
  from: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.emailAddress),
  to: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.emailAddress),
  subject: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.shortText),
  body: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.longText),
  timestamp: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.timestamp),
  recipientContext: pdktPromptRecipientContextSchema.optional(),
});

export interface PdktMailboxItem {
  id: string;
  user_id: string;
  status: MailboxStatus;
  created_at: string;
  updated_at?: string;
  deleted_at?: string | null;
  replied_at?: string | null;
  sender_name: string;
  sender_email: string;
  subject: string;
  snippet: string;
  scenario_snapshot: PdktScenario;
  config_snapshot: PdktSessionConfig;
  inbound_email: EmailMessage;
  emails_thread: EmailMessage[];
  history_id?: string | null;
  last_activity_at: string;
  time_taken?: number | null;
  created_by_user_id?: string;
  client_request_id?: string;
  share_batch_id?: string;
  is_shared_copy?: boolean;
  shared_at?: string | null;
  source_mailbox_item_id?: string | null;
  created_by_user?: PdktMailboxCreator | null;
  permissions?: PdktMailboxPermissions;
  simulationSubject?: SimulationSubjectSnapshot | null;
}

/**
 * Simulation-facing mailbox detail. Scenario/config snapshots and the email
 * recipient stay server-side so the participant gets no hint beyond the email.
 */
export type PdktMailboxDetailItem = Omit<
  PdktMailboxItem,
  "scenario_snapshot" | "config_snapshot"
>;

export type PdktMailboxListItem = Omit<
  PdktMailboxItem,
  "scenario_snapshot" | "config_snapshot" | "inbound_email" | "emails_thread"
>;

/** An email for someone else: the list shows only who it is for. */
export interface PdktLockedMailboxItem {
  id: string;
  /** null when the email names no participant. */
  participantName: string | null;
}

export interface PdktMailboxCreator {
  id: string | null;
  full_name: string;
  role: string | null;
  is_current_user: boolean;
}

export interface PdktMailboxPermissions {
  can_delete: boolean;
  /** false for an email someone else must answer (monitoring accounts). */
  can_reply?: boolean;
}

/** Public replay metadata; evaluation config and answer references stay backend-only. */
export interface PdktHistoryConfig {
  scenarios: Array<Pick<PdktScenario, "id">>;
  identity?: PdktIdentity;
  writingStyleMode?: WritingStyleMode;
}

export interface PdktSessionHistory {
  id: string;
  timestamp: string;
  user_id?: string | null;
  user_email?: string | null;
  user_role?: string | null;
  config: PdktSessionConfig;
  emails: EmailMessage[];
  evaluation: PdktEvaluationResult | null;
  evaluationStatus:
    "not_started" | "pending" | "processing" | "completed" | "failed";
  evaluationError?: string | null;
  evaluationStartedAt?: string | null;
  evaluationCompletedAt?: string | null;
  timeTaken: number | null;
  simulationSubject?: SimulationSubjectSnapshot | null;
}

export type PdktPublicSessionHistory = Omit<PdktSessionHistory, "config"> & {
  config: PdktHistoryConfig | null;
};

export const pdktMailboxRetryRequestSchema = z.object({
  mailboxDraftToken: z.string().min(1),
});

export const generateEmailSchema = z.object({
  scenarioId: z.string().optional(),
  scenarioDraft: pdktScenarioSchema.optional(),
  consumerTypeId: z.string(),
  consumerTypeDraft: pdktConsumerTypeSchema.optional(),
  identity: pdktIdentitySchema,
  enableImageGeneration: z.boolean().default(true),
  selectedModel: z.string().default(DEFAULT_AI_MODEL_ID),
  resolvedConsumerNameMentionPattern: z
    .enum(["upfront", "middle", "late", "none"])
    .default("none"),
  writingStyleMode: z.enum(["realistic", "training"]).default("training"),
});

export const evaluateSchema = z.object({
  config: pdktSessionConfigSchema,
  emails: z.array(emailMessageSchema),
});

export const generateEmailPromptSchema = generateEmailSchema.extend({
  scenarioId: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.id).optional(),
  scenarioDraft: pdktPromptScenarioSchema.optional(),
  consumerTypeId: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.id),
  consumerTypeDraft: pdktPromptConsumerTypeSchema.optional(),
  identity: pdktPromptIdentitySchema,
  selectedModel: boundedPromptString(PDKT_PROMPT_INPUT_LIMITS.modelId).default(
    DEFAULT_AI_MODEL_ID,
  ),
});

export const pdktSessionGenerationSchema = generateEmailPromptSchema.extend({
  scenarioDraft: pdktSessionScenarioSchema.optional(),
});

export const evaluatePromptSchema = evaluateSchema.extend({
  config: pdktEvaluationSessionConfigSchema,
  emails: z.array(pdktPromptEmailMessageSchema).length(2),
});

export const pdktMailboxBatchSchema = z.object({
  client_request_id: z.string().optional(),
  sender_name: z.string(),
  sender_email: z.string(),
  subject: z.string(),
  snippet: z.string(),
  scenario_snapshot: pdktScenarioSchema,
  config_snapshot: pdktSessionConfigSchema,
  inbound_email: emailMessageSchema,
  simulationSubject: simulationSubjectSelectionSchema.optional(),
});
export type PdktMailboxBatch = z.infer<typeof pdktMailboxBatchSchema>;

export const pdktMailboxBatchPromptSchema = pdktMailboxBatchSchema.extend({
  scenario_snapshot: pdktSessionScenarioSchema,
  config_snapshot: pdktMailboxSessionConfigSchema,
  inbound_email: pdktPromptEmailMessageSchema,
});

export const pdktMailboxReplySchema = z.object({
  // Reply-time participant; omission is verified self, never the creator snapshot.
  simulationSubject: simulationSubjectSelectionSchema.optional(),
  mailboxId: z.string().uuid(),
  reply: emailMessageSchema,
  timeTaken: z.number().int().positive(),
});
export type PdktMailboxReply = z.infer<typeof pdktMailboxReplySchema>;

export const pdktMailboxReplyPromptSchema = pdktMailboxReplySchema.extend({
  reply: pdktPromptEmailMessageSchema,
});

export const pdktMailboxBulkDeleteSchema = z.object({
  ids: z.array(z.string().uuid()),
});
export type PdktMailboxBulkDelete = z.infer<typeof pdktMailboxBulkDeleteSchema>;
