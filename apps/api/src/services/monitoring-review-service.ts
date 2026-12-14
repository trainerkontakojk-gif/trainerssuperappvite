import { toPdktSimulationEmail } from "./pdkt/scenario-projections";
import {
  ketikTranscriptDurationSeconds,
  mapSimulationSubjectRowToSnapshot,
  resolveTelefunReviewTranscript,
} from "@trainers/types";
import type {
  KetikMonitoringReview,
  MonitoringReviewHeader,
  PdktMonitoringReview,
  TelefunMonitoringReview,
} from "@trainers/types";
import { createAdminClient } from "../lib/supabase";
import { isTelefunRecordingPathOwnedBySession } from "../routes/telefun/recording-paths";
import { buildKetikEducation } from "./ketik/review-policy";
import {
  normalizeKetikMessages,
  normalizePdktConfig,
  normalizePdktEmails,
  normalizePdktEvaluation,
  normalizePdktMetadata,
  normalizeReviewStatus,
  normalizeTelefunAssessmentWithHold,
  normalizeTelefunCoachingRecommendations,
} from "./monitoring-history-service";
import { UserFacingError } from "../lib/user-facing-error";

export type MonitoringReviewDetail =
  KetikMonitoringReview | PdktMonitoringReview | TelefunMonitoringReview;

export class MonitoringReviewNotFoundError extends UserFacingError {
  constructor(message: string) {
    super(message);
    this.name = "MonitoringReviewNotFoundError";
  }
}

export class MonitoringReviewDataError extends UserFacingError {
  constructor(message: string) {
    super(message);
    this.name = "MonitoringReviewDataError";
  }
}

const TELEFUN_RECORDING_SIGNED_URL_TTL_SECONDS = 3600;

function normalizePersonaConfig(
  value: unknown,
): { consumerType: string } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const consumerType = (value as Record<string, unknown>).consumerType;
  return typeof consumerType === "string" ? { consumerType } : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function timestampAt(messages: unknown, index: number): unknown {
  if (!Array.isArray(messages) || messages.length === 0) return null;
  const message = messages.at(index);
  return message && typeof message === "object"
    ? (message as Record<string, unknown>).timestamp
    : null;
}

/** Judul skenario PDKT, sama dengan aturan di tampilan `monitoring_sessions`. */
function pdktScenarioTitle(config: unknown): string {
  const scenarios =
    config && typeof config === "object"
      ? (config as Record<string, unknown>).scenarios
      : null;
  const first = Array.isArray(scenarios) ? scenarios[0] : null;
  const title =
    first && typeof first === "object"
      ? (first as Record<string, unknown>).title
      : null;
  return text(title) ?? "Simulasi Email";
}

function isOwnedTelefunRecordingPath(
  path: unknown,
  userId: unknown,
  sessionId: string,
  type: "full_call" | "agent_only",
): path is string {
  return (
    typeof userId === "string" &&
    typeof path === "string" &&
    isTelefunRecordingPathOwnedBySession({ path, userId, sessionId, type })
  );
}

async function readActorProjection(
  admin: ReturnType<typeof createAdminClient>,
  userId: unknown,
  staffOnly = false,
): Promise<{ email: string | null; role: string | null; name: string | null }> {
  if (typeof userId !== "string")
    return { email: null, role: null, name: null };
  const { data, error } = await admin
    .from("profiles")
    .select("email, role, full_name, is_deleted")
    .eq("id", userId)
    .maybeSingle();
  if (error)
    throw new MonitoringReviewDataError("Gagal membaca pelaksana sesi.");
  if (
    staffOnly &&
    (!data || data.is_deleted || !["admin", "trainer"].includes(data.role))
  ) {
    throw new MonitoringReviewNotFoundError("Sesi tidak ditemukan.");
  }
  return {
    email: typeof data?.email === "string" ? data.email : null,
    role: typeof data?.role === "string" ? data.role : null,
    name:
      typeof data?.full_name === "string" && data.full_name.trim()
        ? data.full_name
        : null,
  };
}

async function createTelefunRecordingUrl(
  admin: ReturnType<typeof createAdminClient>,
  path: string | null | undefined,
): Promise<string | null> {
  if (typeof path !== "string") return null;

  const { data, error } = await admin.storage
    .from("telefun-recordings")
    .createSignedUrl(path, TELEFUN_RECORDING_SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    console.warn("[monitoring] Failed to sign Telefun recording URL:", error);
    return null;
  }

  return data.signedUrl;
}

export async function getMonitoringReviewDetail(params: {
  module: "ketik" | "pdkt" | "telefun";
  historyId: string;
  canSignTelefunRecording: boolean;
  allowLegacyTelefun?: boolean;
  staffOwnerId?: string;
}): Promise<MonitoringReviewDetail> {
  const admin = createAdminClient();

  const ownerFilter = params.staffOwnerId
    ? { user_id: params.staffOwnerId }
    : {};

  if (params.module === "ketik") {
    const { data: history, error: historyError } = await admin
      .from("ketik_history")
      .select(
        "scenario_title, date, review_status, final_score, empathy_score, probing_score, resolution_score, typo_score, compliance_score, consumer_name, consumer_phone, consumer_city, consumer_nik, consumer_email, simulation_duration, messages, user_id, simulation_subject_type, simulation_subject_peserta_id, simulation_subject_name, simulation_subject_batch_name, simulation_subject_team",
      )
      .eq("id", params.historyId)
      .match(ownerFilter)
      .single();

    if (historyError || !history) {
      const notFound = !historyError || historyError.code === "PGRST116";
      throw notFound
        ? new MonitoringReviewNotFoundError("Sesi KETIK tidak ditemukan.")
        : new MonitoringReviewDataError("Gagal membaca sesi KETIK.");
    }

    const ketikActor = await readActorProjection(
      admin,
      history.user_id,
      Boolean(params.staffOwnerId),
    );
    const ketikSubject = mapSimulationSubjectRowToSnapshot(history);
    const ketikHeader: MonitoringReviewHeader = {
      scenario_title: text(history.scenario_title) ?? "Simulasi Chat",
      occurred_at: text(history.date),
      actor_name: ketikActor.name,
      duration_seconds: ketikTranscriptDurationSeconds(
        timestampAt(history.messages, 0),
        timestampAt(history.messages, -1),
      ),
    };

    if (history.review_status !== "completed") {
      return {
        module: "ketik",
        header: ketikHeader,
        user_id: history.user_id ?? null,
        user_email: ketikActor.email,
        user_role: ketikActor.role,
        simulationSubject: ketikSubject,
        review_status: history.review_status || "not_started",
        scores: {
          final: history.final_score,
          empathy: history.empathy_score,
          probing: history.probing_score,
          resolution: history.resolution_score,
          typo: history.typo_score,
          compliance: history.compliance_score,
        },
        session: {
          consumerName: history.consumer_name ?? null,
          consumerPhone: history.consumer_phone ?? null,
          consumerCity: history.consumer_city ?? null,
          consumerNik: history.consumer_nik ?? null,
          consumerEmail: history.consumer_email ?? null,
          simulationDuration: history.simulation_duration ?? null,
          messages: normalizeKetikMessages(history.messages),
        },
        review: null,
        typos: [],
      };
    }

    const [reviewResult, typosResult] = await Promise.all([
      admin
        .from("ketik_session_reviews")
        .select("*")
        .eq("session_id", params.historyId)
        .maybeSingle(),
      admin
        .from("ketik_typo_findings")
        .select("*")
        .eq("session_id", params.historyId),
    ]);

    if (reviewResult.error || typosResult.error) {
      throw new MonitoringReviewDataError("Gagal membaca hasil review KETIK.");
    }

    return {
      module: "ketik",
      header: ketikHeader,
      user_id: history.user_id ?? null,
      user_email: ketikActor.email,
      user_role: ketikActor.role,
      simulationSubject: ketikSubject,
      review_status: "completed",
      scores: {
        final: history.final_score,
        empathy: history.empathy_score,
        probing: history.probing_score,
        resolution: history.resolution_score,
        typo: history.typo_score,
        compliance: history.compliance_score,
      },
      review: reviewResult.data
        ? {
            id: reviewResult.data.id,
            sessionId: reviewResult.data.session_id,
            aiSummary: reviewResult.data.ai_summary,
            strengths: reviewResult.data.strengths,
            weaknesses: reviewResult.data.weaknesses,
            coachingFocus: reviewResult.data.coaching_focus,
            education:
              reviewResult.data.education ??
              buildKetikEducation(undefined, {
                final: history.final_score ?? 0,
                empathy: history.empathy_score ?? 0,
                probing: history.probing_score ?? 0,
                resolution: history.resolution_score ?? 0,
                typo: history.typo_score ?? 0,
                compliance: history.compliance_score ?? 0,
              }),
            createdAt: reviewResult.data.created_at,
          }
        : null,
      session: {
        consumerName: history.consumer_name ?? null,
        consumerPhone: history.consumer_phone ?? null,
        consumerCity: history.consumer_city ?? null,
        consumerNik: history.consumer_nik ?? null,
        consumerEmail: history.consumer_email ?? null,
        simulationDuration: history.simulation_duration ?? null,
        messages: normalizeKetikMessages(history.messages),
      },
      typos: (typosResult.data || []).map((typo: any) => ({
        id: typo.id,
        sessionId: typo.session_id,
        messageId: typo.message_id,
        originalWord: typo.original_word,
        correctedWord: typo.corrected_word,
        severity: typo.severity,
      })),
    };
  }

  if (params.module === "pdkt") {
    const { data: history, error: historyError } = await admin
      .from("pdkt_history")
      .select(
        "evaluation, evaluation_status, evaluation_error, time_taken, emails, config, timestamp, created_at, user_id, simulation_subject_type, simulation_subject_peserta_id, simulation_subject_name, simulation_subject_batch_name, simulation_subject_team",
      )
      .eq("id", params.historyId)
      .match(ownerFilter)
      .single();

    if (historyError || !history) {
      const notFound = !historyError || historyError.code === "PGRST116";
      throw notFound
        ? new MonitoringReviewNotFoundError("Sesi PDKT tidak ditemukan.")
        : new MonitoringReviewDataError("Gagal membaca sesi PDKT.");
    }

    const config = params.staffOwnerId
      ? null
      : normalizePdktConfig(history.config);
    const storedEmails = normalizePdktEmails(history.emails);
    const emails = params.staffOwnerId
      ? storedEmails.map(toPdktSimulationEmail)
      : storedEmails;
    const metadata = normalizePdktMetadata(history.config, emails);
    const actor = await readActorProjection(
      admin,
      history.user_id,
      Boolean(params.staffOwnerId),
    );

    return {
      module: "pdkt",
      header: {
        scenario_title: pdktScenarioTitle(history.config),
        occurred_at: text(history.timestamp) ?? text(history.created_at),
        actor_name: actor.name,
        duration_seconds:
          typeof history.time_taken === "number" ? history.time_taken : null,
      },
      user_id: history.user_id ?? null,
      user_email: actor.email,
      user_role: actor.role,
      simulationSubject: mapSimulationSubjectRowToSnapshot(history),
      review_status: normalizeReviewStatus(history.evaluation_status),
      session: {
        config,
        emails,
        created_at: history.created_at ?? history.timestamp ?? null,
        consumer_name: metadata.consumer_name ?? null,
        consumer_type: metadata.consumer_type ?? null,
        recipient: params.staffOwnerId ? null : (metadata.recipient ?? null),
        contact: metadata.contact ?? null,
      },
      evaluation: normalizePdktEvaluation(history.evaluation),
      evaluation_error: history.evaluation_error || null,
      time_taken: history.time_taken ?? null,
      emails,
    };
  }

  const { data: history, error: historyError } = await admin
    .from("telefun_history")
    .select(
      "id, user_id, created_at, score, status, scoring_status, recording_path, agent_recording_path, scenario_title, duration_seconds, voice_assessment, session_metrics, ai_summary, strengths, weaknesses, coaching_focus, messages, consumer_name, consumer_phone, consumer_city, consumer_gender, persona_config, simulation_subject_type, simulation_subject_peserta_id, simulation_subject_name, simulation_subject_batch_name, simulation_subject_team",
    )
    .eq("id", params.historyId)
    .match(ownerFilter)
    .single();

  if (
    params.staffOwnerId &&
    history &&
    history.status !== "completed" &&
    history.status !== "failed"
  ) {
    throw new MonitoringReviewNotFoundError("Sesi Telefun tidak ditemukan.");
  }

  let legacy = false;
  let telefunHistory = history;
  if (historyError && historyError.code !== "PGRST116") {
    throw new MonitoringReviewDataError("Gagal membaca sesi Telefun.");
  }

  if (!telefunHistory && params.allowLegacyTelefun !== false) {
    const { data: legacyRow, error: legacyError } = await admin
      .from("results")
      .select("id, module, score, details, history, created_at")
      .eq("id", params.historyId)
      .match(ownerFilter)
      .eq("module", "telefun")
      .maybeSingle();
    if (legacyError) {
      throw new MonitoringReviewDataError("Gagal membaca riwayat Telefun.");
    }
    if (!legacyRow) {
      throw new MonitoringReviewNotFoundError("Sesi Telefun tidak ditemukan.");
    }
    const details =
      legacyRow.details && typeof legacyRow.details === "object"
        ? legacyRow.details
        : {};
    telefunHistory = {
      id: params.historyId,
      user_id: params.staffOwnerId ?? null,
      created_at: legacyRow.created_at,
      score: typeof legacyRow.score === "number" ? legacyRow.score : null,
      status: null,
      scoring_status: null,
      recording_path: null,
      agent_recording_path: null,
      session_metrics: null,
      scenario_title:
        typeof details.scenario_title === "string"
          ? details.scenario_title
          : typeof details.scenario === "string"
            ? details.scenario
            : "Simulasi Telepon",
      duration_seconds:
        typeof details.duration === "number" &&
        Number.isFinite(details.duration)
          ? details.duration
          : null,
      voice_assessment: null,
      ai_summary: null,
      strengths: null,
      weaknesses: null,
      coaching_focus: null,
      messages: Array.isArray(legacyRow.history) ? legacyRow.history : [],
      consumer_name: null,
      consumer_phone: null,
      consumer_city: null,
      consumer_gender: null,
      persona_config: null,
      simulation_subject_type: null,
      simulation_subject_peserta_id: null,
      simulation_subject_name: null,
      simulation_subject_batch_name: null,
      simulation_subject_team: null,
    };
    legacy = true;
  }

  if (!telefunHistory) {
    throw new MonitoringReviewNotFoundError("Sesi Telefun tidak ditemukan.");
  }

  const telefunActor = await readActorProjection(
    admin,
    telefunHistory.user_id,
    Boolean(params.staffOwnerId),
  );
  const telefunSubject = mapSimulationSubjectRowToSnapshot(telefunHistory);
  const voiceAssessment = legacy
    ? null
    : normalizeTelefunAssessmentWithHold(
        telefunHistory.voice_assessment,
        telefunHistory.session_metrics,
      );
  const normalizedScore =
    voiceAssessment &&
    typeof voiceAssessment === "object" &&
    typeof voiceAssessment.overallScore === "number"
      ? voiceAssessment.overallScore
      : telefunHistory.score;

  const transcript = resolveTelefunReviewTranscript(
    telefunHistory.messages,
    telefunHistory.voice_assessment,
  );
  const { data: coachingSummary, error: coachingError } = await admin
    .from("telefun_coaching_summary")
    .select("recommendations, generated_at")
    .eq("session_id", params.historyId)
    .maybeSingle();
  if (coachingError) {
    throw new MonitoringReviewDataError("Gagal membaca coaching Telefun.");
  }

  const ownedFullPath = isOwnedTelefunRecordingPath(
    telefunHistory.recording_path,
    telefunHistory.user_id,
    params.historyId,
    "full_call",
  )
    ? telefunHistory.recording_path
    : null;
  const ownedAgentPath = isOwnedTelefunRecordingPath(
    telefunHistory.agent_recording_path,
    telefunHistory.user_id,
    params.historyId,
    "agent_only",
  )
    ? telefunHistory.agent_recording_path
    : null;
  const recordingUrl = params.canSignTelefunRecording
    ? await createTelefunRecordingUrl(admin, ownedFullPath || ownedAgentPath)
    : null;

  return {
    module: "telefun",
    header: {
      scenario_title: text(telefunHistory.scenario_title) ?? "Simulasi Telepon",
      occurred_at: text(telefunHistory.created_at),
      actor_name: telefunActor.name,
      duration_seconds: telefunHistory.duration_seconds ?? null,
    },
    user_id: telefunHistory.user_id ?? null,
    user_email: telefunActor.email,
    user_role: telefunActor.role,
    simulationSubject: telefunSubject,
    review_status:
      typeof telefunHistory.scoring_status === "string"
        ? normalizeReviewStatus(telefunHistory.scoring_status)
        : telefunHistory.status === "pending"
          ? "pending"
          : telefunHistory.status === "active"
            ? "processing"
            : telefunHistory.status === "failed"
              ? "failed"
              : typeof normalizedScore === "number"
                ? "completed"
                : "not_started",
    score: normalizedScore,
    recording_path: ownedFullPath,
    agent_recording_path: ownedAgentPath,
    recording_url: recordingUrl,
    scenario_title: telefunHistory.scenario_title,
    duration_seconds: telefunHistory.duration_seconds,
    voice_assessment: voiceAssessment || null,
    transcript,
    ai_summary: telefunHistory.ai_summary || null,
    strengths: telefunHistory.strengths || null,
    weaknesses: telefunHistory.weaknesses || null,
    coaching_focus: telefunHistory.coaching_focus || null,
    coaching_recommendations: normalizeTelefunCoachingRecommendations(
      coachingSummary?.recommendations,
    ),
    coaching_generated_at: coachingSummary?.generated_at ?? null,
    consumer_name: telefunHistory.consumer_name ?? null,
    consumer_phone: telefunHistory.consumer_phone ?? null,
    consumer_city: telefunHistory.consumer_city ?? null,
    consumer_gender: telefunHistory.consumer_gender ?? null,
    persona_config: normalizePersonaConfig(telefunHistory.persona_config),
    telefun_legacy: legacy,
  };
}
