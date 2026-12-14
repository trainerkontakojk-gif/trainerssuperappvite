import {
  resolveAccountScope,
  isAccountInScope,
} from "../../services/access/scope";
import { getActor } from "../../middleware/role";
import { can } from "@trainers/types";
import { Hono } from "hono";
import {
  mapSimulationSubjectRowToSnapshot,
  simulationSubjectSelectionSchema,
  type SimulationSubjectSnapshot,
} from "@trainers/types";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { User } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "../../lib/supabase";
import {
  UserFacingError,
  publicErrorMessage,
} from "../../lib/user-facing-error";
import {
  PracticeQuotaError,
  consumePracticeQuota,
  refundPracticeQuota,
} from "../../services/practice-quota";
import { SimulationSubjectError } from "../../services/simulation-subject-service";
import {
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  getTelefunLiveModel,
  isRetiredTelefunOpenAiRealtimeSelection,
  isValidTelefunModelTransportPair,
  telefunTranscriptSchema,
  type AiModelRealtimeMetadata,
  type TelefunTranscriptEntry,
  type TelefunTransport,
} from "@trainers/types";
import { isTelefunRecordingPathOwnedBySession } from "./recording-paths";
import {
  enrichTelefunHistoryFeedback,
  buildTelefunHistoryScoringView,
} from "../../lib/telefun-feedback";
import type { TelefunHistoryScoringView } from "@trainers/types";
import { resolveRequestSimulationSubject } from "../pdkt/route-utils";

type Variables = { user: User; profile: any };

const telefunSessions = new Hono<{ Variables: Variables }>();

function isActiveWebRtcDeleteError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { code?: unknown; message?: unknown };
  return (
    value.code === "55006" ||
    (typeof value.message === "string" &&
      value.message.includes("Active WebRTC sessions must be terminalized"))
  );
}

function activeWebRtcDeleteResponse(c: {
  json: (body: unknown, status: 409) => Response;
}) {
  return c.json(
    {
      success: false,
      error: {
        code: "ACTIVE_WEBRTC_SESSION",
        message: "Akhiri panggilan WebRTC sebelum menghapus riwayat.",
      },
    },
    409,
  );
}

export class TelefunSessionValidationError extends UserFacingError {}

export class TelefunOpenAiDisabledError extends TelefunSessionValidationError {
  constructor() {
    super("OpenAI Realtime tidak tersedia untuk Telefun.");
    this.name = "TelefunOpenAiDisabledError";
  }
}

const TELEFUN_OPENAI_DISABLED_ERROR = {
  success: false as const,
  error: {
    code: "TELEFUN_OPENAI_DISABLED",
    message: "OpenAI Realtime tidak tersedia untuk Telefun.",
  },
};

export function projectTelefunHistoryRow<
  T extends {
    feedback?: unknown;
    status?: unknown;
    telefun_transport?: unknown;
    voice_assessment?: unknown;
    scoring_claim_token_hash?: unknown;
    scoring_claim_owner?: unknown;
    scoring_last_error?: unknown;
  },
>(
  row: T,
): Omit<
  T,
  "scoring_claim_token_hash" | "scoring_claim_owner" | "scoring_last_error"
> &
  TelefunHistoryScoringView {
  // The scoring worker's claim and its failure text (provider or database
  // detail) stay on the server.
  const {
    scoring_claim_token_hash: _hash,
    scoring_claim_owner: _owner,
    scoring_last_error: _lastError,
    ...enriched
  } = enrichTelefunHistoryFeedback(row);
  return {
    ...enriched,
    ...buildTelefunHistoryScoringView(enriched),
    simulationSubject: mapSimulationSubjectRowToSnapshot(row),
  };
}

export const LIVE_PROMPT_INSTRUCTIONS_MAX_LENGTH = 16_000;

const livePromptInstructionsSchema = z
  .string()
  .nullable()
  .optional()
  .superRefine((value, ctx) => {
    if (value === undefined || value === null) return;
    if (value.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Instruksi prompt tidak boleh kosong.",
      });
      return;
    }
    if (value.length > LIVE_PROMPT_INSTRUCTIONS_MAX_LENGTH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Instruksi prompt maksimum ${LIVE_PROMPT_INSTRUCTIONS_MAX_LENGTH} karakter.`,
      });
    }
  });

function resolveTelefunSessionModelPair(params: {
  modelId?: string;
  transport?: string;
}) {
  if (
    isRetiredTelefunOpenAiRealtimeSelection({
      modelId: params.modelId,
      transport: params.transport,
    })
  ) {
    throw new TelefunOpenAiDisabledError();
  }

  if (params.modelId === undefined && params.transport !== undefined) {
    throw new TelefunSessionValidationError(
      "Model Telefun wajib dikirim ketika transport disediakan.",
    );
  }

  const modelId = params.modelId ?? DEFAULT_TELEFUN_LIVE_MODEL_ID;
  const model = getTelefunLiveModel(modelId);
  if (!model) {
    throw new TelefunSessionValidationError("Model Telefun tidak dikenal.");
  }

  const transport = params.transport ?? model.realtime.transport;
  if (!isValidTelefunModelTransportPair(model.id, transport)) {
    throw new TelefunSessionValidationError(
      "Model dan transport Telefun tidak cocok.",
    );
  }

  return { model, transport: transport as TelefunTransport };
}

export function validateTelefunSessionDuration(
  model: { realtime: AiModelRealtimeMetadata },
  configuredDuration?: number,
) {
  const maxSessionMinutes = model.realtime.maxSessionMinutes;
  if (maxSessionMinutes === undefined) return;

  const maxSessionSeconds = maxSessionMinutes * 60;
  if ((configuredDuration ?? 0) > maxSessionSeconds) {
    throw new TelefunSessionValidationError(
      `Durasi maksimum model Telefun adalah ${maxSessionSeconds} detik.`,
    );
  }
}

function validateLivePromptForTransport(params: {
  transport: TelefunTransport;
  instructions?: string | null;
}): void {
  if (params.transport !== "openai-webrtc") return;
  if (
    typeof params.instructions !== "string" ||
    params.instructions.trim().length === 0
  ) {
    throw new TelefunSessionValidationError(
      "OpenAI WebRTC memerlukan prompt snapshot yang lengkap.",
    );
  }
}

export const telefunSessionCreatePayloadSchema = z
  .object({
    scenario_title: z.string(),
    consumer_name: z.string(),
    consumer_gender: z.enum(["male", "female"]).optional(),
    consumer_phone: z.string().optional(),
    consumer_city: z.string().optional(),
    realistic_mode_enabled: z.boolean().default(false),
    persona_config: z.any().optional(),
    disruption_config: z.any().optional(),
    configured_duration: z.number().optional(),
    response_pacing_mode: z.string().optional(),
    telefun_model_id: z.string().optional(),
    telefun_transport: z.string().optional(),
    live_prompt_instructions: livePromptInstructionsSchema,
    simulationSubject: simulationSubjectSelectionSchema.optional(),
  })
  .superRefine((body, ctx) => {
    if (
      isRetiredTelefunOpenAiRealtimeSelection({
        modelId: body.telefun_model_id,
        transport: body.telefun_transport,
      })
    ) {
      return;
    }

    try {
      const pair = resolveTelefunSessionModelPair({
        modelId: body.telefun_model_id,
        transport: body.telefun_transport,
      });
      validateTelefunSessionDuration(pair.model, body.configured_duration);
      validateLivePromptForTransport({
        transport: pair.transport,
        instructions: body.live_prompt_instructions,
      });
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: publicErrorMessage(
          error,
          "Konfigurasi model Telefun tidak valid.",
        ),
      });
    }
  });

export const telefunSessionUpdatePayloadSchema = z
  .object({
    status: z.enum(["pending", "active", "completed", "failed"]).optional(),
    duration_seconds: z.number().optional(),
    messages: telefunTranscriptSchema.optional(),
    recording_path: z.string().optional(),
    agent_recording_path: z.string().optional(),
    session_metrics: z.any().optional(),
    voice_dashboard_metrics: z.any().optional(),
    disruption_results: z.any().optional(),
    persona_config: z.any().optional(),
    realistic_mode_enabled: z.boolean().optional(),
    score: z.number().optional(),
    feedback: z.string().optional(),
    configured_duration: z.number().optional(),
    response_pacing_mode: z.string().optional(),
    telefun_model_id: z.string().optional(),
    telefun_transport: z.string().optional(),
  })
  .superRefine((body, ctx) => {
    if (
      isRetiredTelefunOpenAiRealtimeSelection({
        modelId: body.telefun_model_id,
        transport: body.telefun_transport,
      })
    ) {
      return;
    }

    const hasModel = body.telefun_model_id !== undefined;
    const hasTransport = body.telefun_transport !== undefined;
    if (!hasModel && !hasTransport) return;

    if (!hasModel || !hasTransport) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Model dan transport Telefun harus diperbarui bersama.",
      });
      return;
    }

    try {
      resolveTelefunSessionModelPair({
        modelId: body.telefun_model_id,
        transport: body.telefun_transport,
      });
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: publicErrorMessage(
          error,
          "Konfigurasi model Telefun tidak valid.",
        ),
      });
    }
  });

/** Batas bulan Asia/Jakarta (UTC+7, tanpa DST) yang memuat `now`. */
export function telefunWibMonthRange(now = Date.now()): {
  from: string;
  to: string;
} {
  const wib = new Date(now + 7 * 3600_000);
  const from =
    Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), 1) - 7 * 3600_000;
  const to =
    Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth() + 1, 1) - 7 * 3600_000;
  return { from: new Date(from).toISOString(), to: new Date(to).toISOString() };
}

/**
 * What the history list (landing and Riwayat) shows: no transcript, prompt or
 * coaching text. Telaah reads one full session from `GET /history/:id`.
 */
const TELEFUN_HISTORY_LIST_COLUMNS =
  "id,user_id,scenario_title,consumer_name,consumer_gender,consumer_phone," +
  "consumer_city,duration_seconds,configured_duration,status,score,feedback," +
  "created_at,recording_path,agent_recording_path,recording_status," +
  "voice_assessment,voice_dashboard_metrics,persona_config,disruption_config," +
  "realistic_mode_enabled,response_pacing_mode,telefun_model_id," +
  "telefun_transport,scoring_status,scoring_ready_at,scoring_next_attempt_at," +
  "scoring_attempt_count,simulation_subject_type,simulation_subject_peserta_id," +
  "simulation_subject_name,simulation_subject_batch_name,simulation_subject_team";

telefunSessions.get(
  "/sessions",
  zValidator("query", z.object({ view: z.enum(["list"]).optional() })),
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const adminClient = createAdminClient();
    const isList = c.req.valid("query").view === "list";

    try {
      const isManager = can(profile?.role, "telefun.manage");
      const columns: string = isList ? TELEFUN_HISTORY_LIST_COLUMNS : "*";
      let query = adminClient
        .from("telefun_history")
        .select(columns)
        .order("created_at", { ascending: false })
        .limit(50);

      if (!isManager) {
        query = query.eq("user_id", user.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      const rows = ((data ?? []) as unknown as Record<string, unknown>[]).map(
        projectTelefunHistoryRow,
      );
      return c.json({
        success: true,
        data: isList
          ? rows.map((row) => ({ ...row, detail: "summary" as const }))
          : rows,
      });
    } catch (error: any) {
      console.error("[telefun] list sessions failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "DATABASE_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal memuat riwayat Telefun. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

/**
 * Jumlah panggilan bulan Jakarta berjalan. Daftar sesi dibatasi 50 baris,
 * jadi landing tidak bisa menghitungnya sendiri. Cakupannya sama dengan
 * `GET /sessions`.
 */
telefunSessions.get("/sessions/month-count", async (c) => {
  const user = c.get("user");
  const profile = c.get("profile");
  const { from, to } = telefunWibMonthRange();

  try {
    let query = createAdminClient()
      .from("telefun_history")
      .select("id", { count: "exact", head: true })
      .gte("created_at", from)
      .lt("created_at", to);
    if (!can(profile?.role, "telefun.manage")) {
      query = query.eq("user_id", user.id);
    }
    const { count, error } = await query;
    if (error) throw error;
    return c.json({ success: true, data: { count: count ?? 0 } });
  } catch {
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: "Jumlah panggilan bulan ini belum bisa dihitung.",
        },
      },
      500,
    );
  }
});

export function buildTelefunSessionInsertPayload(params: {
  userId: string;
  simulationSubjectSnapshot?: SimulationSubjectSnapshot | null;
  body: {
    scenario_title: string;
    consumer_name: string;
    consumer_gender?: string;
    consumer_phone?: string;
    consumer_city?: string;
    realistic_mode_enabled?: boolean;
    persona_config?: any;
    disruption_config?: any;
    configured_duration?: number;
    response_pacing_mode?: string;
    telefun_model_id?: string;
    telefun_transport?: string;
    live_prompt_instructions?: string | null;
  };
}) {
  const pair = resolveTelefunSessionModelPair({
    modelId: params.body.telefun_model_id,
    transport: params.body.telefun_transport,
  });
  validateTelefunSessionDuration(pair.model, params.body.configured_duration);
  validateLivePromptForTransport({
    transport: pair.transport,
    instructions: params.body.live_prompt_instructions,
  });

  const snapshot = params.simulationSubjectSnapshot ?? {
    type: "self" as const,
    participantId: null,
    displayName: null,
    batchName: null,
    team: null,
  };
  return {
    user_id: params.userId,
    simulation_subject_type: snapshot.type,
    simulation_subject_peserta_id: snapshot.participantId,
    simulation_subject_name: snapshot.displayName,
    simulation_subject_batch_name: snapshot.batchName,
    simulation_subject_team: snapshot.team,
    scenario_title: params.body.scenario_title,
    consumer_name: params.body.consumer_name,
    consumer_gender: params.body.consumer_gender || "female",
    consumer_phone: params.body.consumer_phone || null,
    consumer_city: params.body.consumer_city || null,
    realistic_mode_enabled: params.body.realistic_mode_enabled || false,
    persona_config: params.body.persona_config,
    disruption_config: params.body.disruption_config,
    status: "active",
    configured_duration: params.body.configured_duration || null,
    response_pacing_mode: params.body.response_pacing_mode || null,
    telefun_model_id: pair.model.id,
    telefun_transport: pair.transport,
    live_prompt_instructions: params.body.live_prompt_instructions ?? null,
  };
}

telefunSessions.post(
  "/sessions",
  zValidator("json", telefunSessionCreatePayloadSchema),
  async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");

    try {
      const snapshot = await resolveRequestSimulationSubject(
        c,
        body.simulationSubject,
      );
      const insertPayload = buildTelefunSessionInsertPayload({
        userId: user.id,
        simulationSubjectSnapshot: snapshot,
        body,
      });
      // The session id is the quota key, so the call server and later
      // reconciliation can refer to the same counted start.
      const sessionId = randomUUID();
      const counted = await consumePracticeQuota(user.id, "telefun", sessionId);
      const adminClient = createAdminClient();
      const { data, error } = await adminClient
        .from("telefun_history")
        .insert({ ...insertPayload, id: sessionId })
        .select()
        .single();

      if (error) {
        if (counted) await refundPracticeQuota(user.id, "telefun", sessionId);
        throw error;
      }
      return c.json({ success: true, data: projectTelefunHistoryRow(data) });
    } catch (error: unknown) {
      if (error instanceof PracticeQuotaError)
        return c.json(error.toBody(), error.status);
      if (error instanceof SimulationSubjectError) {
        return c.json(
          {
            success: false,
            error: {
              code: error.code,
              message: publicErrorMessage(
                error,
                "Gagal memuat data peserta. Coba lagi.",
              ),
            },
          },
          error.status as 400,
        );
      }
      if (error instanceof TelefunOpenAiDisabledError) {
        return c.json(TELEFUN_OPENAI_DISABLED_ERROR, 400);
      }
      if (error instanceof TelefunSessionValidationError) {
        return c.json(
          {
            success: false,
            error: {
              code: "BAD_REQUEST",
              message: publicErrorMessage(
                error,
                "Konfigurasi sesi Telefun tidak valid.",
              ),
            },
          },
          400,
        );
      }
      return c.json(
        {
          success: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Gagal membuat sesi Telefun.",
          },
        },
        500,
      );
    }
  },
);

export function buildTelefunSessionUpdatePayload(
  body: {
    status?: "pending" | "active" | "completed" | "failed";
    duration_seconds?: number;
    messages?: TelefunTranscriptEntry[];
    recording_path?: string;
    agent_recording_path?: string;
    session_metrics?: any;
    voice_dashboard_metrics?: any;
    disruption_results?: any;
    persona_config?: any;
    realistic_mode_enabled?: boolean;
    score?: number;
    feedback?: string;
    configured_duration?: number;
    response_pacing_mode?: string;
    telefun_model_id?: string;
    telefun_transport?: string;
  },
  ownership?: {
    userId: string;
    sessionId: string;
  },
) {
  if (
    isRetiredTelefunOpenAiRealtimeSelection({
      modelId: body.telefun_model_id,
      transport: body.telefun_transport,
    })
  ) {
    throw new TelefunOpenAiDisabledError();
  }

  const hasModel = body.telefun_model_id !== undefined;
  const hasTransport = body.telefun_transport !== undefined;
  if (hasModel !== hasTransport) {
    throw new TelefunSessionValidationError(
      "Model dan transport Telefun harus diperbarui bersama.",
    );
  }
  if (hasModel && hasTransport) {
    resolveTelefunSessionModelPair({
      modelId: body.telefun_model_id,
      transport: body.telefun_transport,
    });
  }

  if (
    ownership &&
    body.recording_path !== undefined &&
    !isTelefunRecordingPathOwnedBySession({
      path: body.recording_path,
      userId: ownership.userId,
      sessionId: ownership.sessionId,
      type: "full_call",
    })
  ) {
    throw new Error("Invalid recording path ownership");
  }

  if (
    ownership &&
    body.agent_recording_path !== undefined &&
    !isTelefunRecordingPathOwnedBySession({
      path: body.agent_recording_path,
      userId: ownership.userId,
      sessionId: ownership.sessionId,
      type: "agent_only",
    })
  ) {
    throw new Error("Invalid agent recording path ownership");
  }

  return {
    ...(body.status !== undefined ? { status: body.status } : {}),
    ...(body.duration_seconds !== undefined
      ? { duration_seconds: body.duration_seconds }
      : {}),
    ...(body.messages !== undefined ? { messages: body.messages } : {}),
    ...(body.recording_path !== undefined
      ? { recording_path: body.recording_path }
      : {}),
    ...(body.agent_recording_path !== undefined
      ? { agent_recording_path: body.agent_recording_path }
      : {}),
    ...(body.session_metrics !== undefined
      ? { session_metrics: body.session_metrics }
      : {}),
    ...(body.voice_dashboard_metrics !== undefined
      ? { voice_dashboard_metrics: body.voice_dashboard_metrics }
      : {}),
    ...(body.disruption_results !== undefined
      ? { disruption_results: body.disruption_results }
      : {}),
    ...(body.persona_config !== undefined
      ? { persona_config: body.persona_config }
      : {}),
    ...(body.realistic_mode_enabled !== undefined
      ? { realistic_mode_enabled: body.realistic_mode_enabled }
      : {}),
    ...(body.score !== undefined ? { score: body.score } : {}),
    ...(body.feedback !== undefined ? { feedback: body.feedback } : {}),
    ...(body.configured_duration !== undefined
      ? { configured_duration: body.configured_duration }
      : {}),
    ...(body.response_pacing_mode !== undefined
      ? { response_pacing_mode: body.response_pacing_mode }
      : {}),
    ...(body.telefun_model_id !== undefined
      ? { telefun_model_id: body.telefun_model_id }
      : {}),
    ...(body.telefun_transport !== undefined
      ? { telefun_transport: body.telefun_transport }
      : {}),
  };
}

telefunSessions.patch(
  "/sessions/:id",
  zValidator("json", telefunSessionUpdatePayloadSchema),
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const body = c.req.valid("json");

    try {
      if (
        isRetiredTelefunOpenAiRealtimeSelection({
          modelId: body.telefun_model_id,
          transport: body.telefun_transport,
        })
      ) {
        throw new TelefunOpenAiDisabledError();
      }

      const adminClient = createAdminClient();
      const { data: existingSession, error: existingSessionError } =
        await adminClient
          .from("telefun_history")
          .select("user_id, telefun_transport")
          .eq("id", id)
          .maybeSingle();

      if (existingSessionError) {
        return c.json(
          {
            success: false,
            error: {
              code: "DATABASE_ERROR",
              message: "Sesi belum dapat diperiksa.",
            },
          },
          503,
        );
      }
      if (!existingSession) {
        return c.json(
          {
            success: false,
            error: { code: "NOT_FOUND", message: "Sesi tidak ditemukan." },
          },
          404,
        );
      }
      if (existingSession.user_id !== user.id) {
        return c.json(
          {
            success: false,
            error: {
              code: "UNAUTHORIZED",
              message: "Anda tidak memiliki akses.",
            },
          },
          403,
        );
      }

      if (body.score !== undefined || body.feedback !== undefined) {
        return c.json(
          {
            success: false,
            error: {
              code: "SCORING_SERVER_OWNED",
              message: "Hasil penilaian hanya dapat disimpan oleh backend.",
            },
          },
          409,
        );
      }

      const webRtcLifecycleFields = [
        "status",
        "messages",
        "duration_seconds",
        "recording_path",
        "agent_recording_path",
        "score",
        "feedback",
      ] as const;
      const isWebRtcSession =
        existingSession.telefun_transport === "openai-webrtc" ||
        body.telefun_transport === "openai-webrtc";
      if (
        isWebRtcSession &&
        webRtcLifecycleFields.some((field) => body[field] !== undefined)
      ) {
        return c.json(
          {
            success: false,
            error: {
              code: "SERVER_OWNED_LIFECYCLE",
              message: "Lifecycle WebRTC dikelola oleh server.",
            },
          },
          400,
        );
      }

      const updatePayload = buildTelefunSessionUpdatePayload(body, {
        userId: user.id,
        sessionId: id,
      });
      const { error } = await adminClient
        .from("telefun_history")
        .update(updatePayload)
        .eq("id", id)
        .eq("user_id", user.id);

      if (error) throw error;
      return c.json({ success: true, message: "Sesi diperbarui." });
    } catch (error: any) {
      if (error instanceof TelefunOpenAiDisabledError) {
        return c.json(TELEFUN_OPENAI_DISABLED_ERROR, 400);
      }
      if (
        error?.message === "Invalid recording path ownership" ||
        error?.message === "Invalid agent recording path ownership" ||
        error instanceof TelefunSessionValidationError
      ) {
        return c.json(
          {
            success: false,
            error: {
              code: "BAD_REQUEST",
              message: publicErrorMessage(
                error,
                "Lokasi rekaman tidak sesuai dengan sesi ini.",
              ),
            },
          },
          400,
        );
      }

      console.error("[telefun] update session failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "DATABASE_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal memperbarui sesi Telefun. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

telefunSessions.get("/history/:id", async (c) => {
  const id = c.req.param("id");

  const adminClient = createAdminClient();

  try {
    const { data, error } = await adminClient
      .from("telefun_history")
      .select("*")
      .eq("id", id)
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      return c.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Sesi tidak ditemukan." },
        },
        404,
      );
    }

    if (
      !isAccountInScope(
        resolveAccountScope(getActor(c), "telefun.manage"),
        data.user_id,
      )
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Anda tidak memiliki akses ke sesi ini.",
          },
        },
        403,
      );
    }

    return c.json({
      success: true,
      data: projectTelefunHistoryRow(data),
    });
  } catch (error: any) {
    console.error("[telefun] load session failed", error);
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: publicErrorMessage(
            error,
            "Gagal memuat sesi Telefun. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      500,
    );
  }
});

telefunSessions.delete("/history/:id", async (c) => {
  const id = c.req.param("id");

  const adminClient = createAdminClient();

  try {
    const { data: session, error: fetchError } = await adminClient
      .from("telefun_history")
      .select(
        "user_id, status, telefun_transport, recording_path, agent_recording_path",
      )
      .eq("id", id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!session)
      return c.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Sesi tidak ditemukan." },
        },
        404,
      );

    if (
      !isAccountInScope(
        resolveAccountScope(getActor(c), "telefun.manage"),
        session.user_id,
      )
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Anda tidak memiliki akses.",
          },
        },
        403,
      );
    }
    if (
      session.telefun_transport === "openai-webrtc" &&
      (session.status === "active" || session.status === "pending")
    ) {
      return activeWebRtcDeleteResponse(c);
    }

    const filesToDelete = [
      session.recording_path,
      session.agent_recording_path,
    ].filter(Boolean) as string[];

    // Delete the guarded history row first. The database trigger is the final
    // race check; storage cleanup must never run after a rejected live delete.
    const { error: deleteError } = await adminClient
      .from("telefun_history")
      .delete()
      .eq("id", id);
    if (deleteError) throw deleteError;

    if (filesToDelete.length > 0) {
      await adminClient.storage
        .from("telefun-recordings")
        .remove(filesToDelete);
    }

    return c.json({ success: true, message: "Riwayat berhasil dihapus." });
  } catch (error: any) {
    if (isActiveWebRtcDeleteError(error)) {
      return activeWebRtcDeleteResponse(c);
    }
    console.error("[telefun] delete session failed", error);
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: publicErrorMessage(
            error,
            "Gagal menghapus riwayat Telefun. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      500,
    );
  }
});

telefunSessions.delete("/history", async (c) => {
  const user = c.get("user");
  const adminClient = createAdminClient();

  try {
    const { data: sessions, error: fetchError } = await adminClient
      .from("telefun_history")
      .select(
        "id, status, telefun_transport, recording_path, agent_recording_path",
      )
      .eq("user_id", user.id);

    if (fetchError) throw fetchError;
    const activeWebRtcSession = (sessions ?? []).find(
      (session) =>
        session.telefun_transport === "openai-webrtc" &&
        (session.status === "active" || session.status === "pending"),
    );
    if (activeWebRtcSession) return activeWebRtcDeleteResponse(c);

    const filesToDelete = Array.from(
      new Set(
        (sessions ?? []).flatMap((session) =>
          [session.recording_path, session.agent_recording_path].filter(
            Boolean,
          ),
        ),
      ),
    ) as string[];

    // The guarded bulk DELETE performs the final active-session race check
    // before any storage object is removed.
    const { error } = await adminClient
      .from("telefun_history")
      .delete()
      .eq("user_id", user.id);
    if (error) throw error;

    for (let index = 0; index < filesToDelete.length; index += 1000) {
      const batch = filesToDelete.slice(index, index + 1000);
      const { error: storageError } = await adminClient.storage
        .from("telefun-recordings")
        .remove(batch);

      if (storageError) throw storageError;
    }

    return c.json({
      success: true,
      message: "Semua riwayat berhasil dihapus.",
    });
  } catch (error: any) {
    if (isActiveWebRtcDeleteError(error)) {
      return activeWebRtcDeleteResponse(c);
    }
    console.error("[telefun] delete all sessions failed", error);
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: publicErrorMessage(
            error,
            "Gagal menghapus semua riwayat Telefun. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      500,
    );
  }
});

export { telefunSessions };
