import { compareAgentTranscript } from "./telefun-tinyasr";
import { TELEFUN_INVALID_ASSESSMENT_ERROR } from "./telefun-scoring-errors";
import { createAdminClient } from "./supabase";
import { generateGeminiContent } from "./gemini";
import { resolveAiThinkingLevel } from "./ai-thinking-policy";
import { getProviderFromModelId } from "./ai-models";
import { generateCompatibleContent } from "./ai-text";
import {
  coachingSummarySchema,
  COACHING_RESPONSE_SCHEMA,
  type CoachingSummary,
} from "./telefun-coaching-contract";
import {
  hasTelefunPricing,
  TELEFUN_PRICING_ERROR,
} from "./telefun-openai-budget";
import { resolveTaskModel } from "./ai-model-policy";
import { isTelefunCaptureScoringReady } from "./telefun-capture-readiness";
import {
  parseTelefunTranscript,
  parseVoiceQualityAssessment,
} from "@trainers/types";
import type { VoiceQualityAssessment } from "@trainers/types";
import { isRetiredTelefunOpenAiRealtimeSelection } from "@trainers/types";
import { parseJsonFromModelText } from "./ai-json";
import { applyTelefunSpeechMetrics } from "./telefun-speech-metrics";
import { scoreTelefunRecording } from "./telefun-scoring";
import {
  normalizeTelefunHoldMetrics,
  evaluateTelefunHoldAssessment,
  applyHoldAssessmentToOverallScore,
} from "./telefun-hold-assessment";
import { TELEFUN_OPENAI_SCORING_DISABLED_REASON } from "./telefun-openai-assessment";
import {
  logTelefunContentReview,
  normalizeTelefunContentReview,
} from "./telefun-content-review";

export type { VoiceQualityAssessment };

function isTelefunAssessmentDetailed(
  assessment: VoiceQualityAssessment,
): boolean {
  const feedbacks = [
    assessment.speakingRate?.feedback,
    assessment.intonation?.feedback,
    assessment.articulation?.feedback,
    assessment.fillerWords?.feedback,
    assessment.emotionalTone?.feedback,
  ];
  if (feedbacks.some((f) => !f || f.trim().length < 35)) return false;
  const verdicts = [
    assessment.speakingRate?.verdict,
    assessment.intonation?.verdict,
    assessment.articulation?.verdict,
    assessment.fillerWords?.verdict,
    assessment.emotionalTone?.verdict,
  ];
  if (verdicts.some((v) => !v || v.trim().length < 10)) return false;
  if (!assessment.transcript || assessment.transcript.trim().length < 20)
    return false;
  if (!assessment.highlights || assessment.highlights.length < 3) return false;
  if (assessment.highlights.some((h) => !h || h.trim().length < 12))
    return false;
  if (!assessment.strengths || assessment.strengths.length < 3) return false;
  if (assessment.strengths.some((s) => !s || s.trim().length < 10))
    return false;
  return true;
}

export function isTelefunWebRtcSeekableAgentPath(params: {
  path: unknown;
  userId: string;
  sessionId: string;
}): boolean {
  return (
    typeof params.path === "string" &&
    params.path ===
      `${params.userId}/${params.sessionId}/agent_only.seekable.webm`
  );
}

export async function analyzeVoiceQuality(
  sessionId: string,
  userId: string,
  signal?: AbortSignal,
  /** `fresh`: abaikan hasil tersimpan (Telaah ulang). */
  options: {
    fresh?: boolean;
    claimTokenHash?: string | null;
    modelId?: string;
  } = {},
): Promise<{
  success: boolean;
  assessment?: VoiceQualityAssessment;
  coaching?: CoachingSummary;
  error?: string;
}> {
  const modelId =
    options.modelId ?? (await resolveTaskModel("telefun_assessment")).modelId;
  const adminClient = createAdminClient();

  const fields =
    "id, user_id, status, scenario_title, recording_status, recording_error, recording_path, agent_recording_path, voice_assessment, session_metrics, messages, telefun_model_id, telefun_transport, scoring_ready_at, scoring_status, scoring_claim_token_hash";
  const load = <Columns extends string>(columns: Columns) =>
    adminClient
      .from("telefun_history")
      .select(columns)
      .eq("id", sessionId)
      .maybeSingle();
  const initial = await load(`${fields}, tinyasr_enabled` as const);
  // A release may precede the separately approved TinyASR migration.
  const { data: row, error: fetchError } =
    initial.error?.code === "42703" || initial.error?.code === "PGRST204"
      ? await load(fields)
      : initial;

  // A shutdown can arrive while the preparation read is in flight. Do not
  // admit a provider call after that read settles.
  if (signal?.aborted) return { success: false, error: "Scoring aborted" };
  if (fetchError || !row) return { success: false, error: "Session not found" };
  if (row.user_id !== userId) return { success: false, error: "Unauthorized" };
  const isWebRtc = row.telefun_transport === "openai-webrtc";

  // Compute hold assessment from session_metrics (shared by both providers)
  const sessionMetrics =
    row.session_metrics &&
    typeof row.session_metrics === "object" &&
    !Array.isArray(row.session_metrics)
      ? (row.session_metrics as Record<string, unknown>)
      : null;
  const holdMetrics = normalizeTelefunHoldMetrics(sessionMetrics?.hold);
  const holdAssessment = evaluateTelefunHoldAssessment(holdMetrics);

  // Return cached if exists, valid, and LENGKAP sesuai 5 indikator (tidak singkat)
  const parsedCached = options.fresh
    ? null
    : parseVoiceQualityAssessment(row.voice_assessment);
  if (parsedCached && isTelefunAssessmentDetailed(parsedCached)) {
    let assessment = parsedCached;

    const rawHasHold =
      row.voice_assessment &&
      typeof row.voice_assessment === "object" &&
      !Array.isArray(row.voice_assessment) &&
      "holdManagement" in row.voice_assessment;

    if (!rawHasHold) {
      const synchronizedAssessment = parseVoiceQualityAssessment({
        ...parsedCached,
        holdManagement: holdAssessment,
        overallScore: applyHoldAssessmentToOverallScore(
          parsedCached.overallScore,
          holdAssessment,
        ),
      });
      if (!synchronizedAssessment) {
        return {
          success: false,
          error: TELEFUN_INVALID_ASSESSMENT_ERROR,
        };
      }
      assessment = synchronizedAssessment;
    }
    return {
      success: true,
      assessment,
    };
  }
  if (parsedCached && !isTelefunAssessmentDetailed(parsedCached)) {
    console.warn(
      "[Telefun] Cached assessment incomplete/too short — re-analyzing per indikator lengkap",
      { sessionId },
    );
  }

  if (
    isRetiredTelefunOpenAiRealtimeSelection({
      modelId: row.telefun_model_id,
      transport: row.telefun_transport,
    })
  ) {
    return { success: false, error: TELEFUN_OPENAI_SCORING_DISABLED_REASON };
  }

  if (!isTelefunCaptureScoringReady(row, userId, sessionId)) {
    return { success: false, error: "Scoring not ready" };
  }

  if (
    isWebRtc &&
    (row.status !== "completed" ||
      !row.scoring_ready_at ||
      row.recording_path !== `${userId}/${sessionId}/full_call.seekable.webm` ||
      !isTelefunWebRtcSeekableAgentPath({
        path: row.agent_recording_path,
        userId,
        sessionId,
      }))
  ) {
    return { success: false, error: "Scoring not ready" };
  }

  const agentPath = row.agent_recording_path;
  if (!agentPath) {
    return { success: false, error: "No agent audio available for assessment" };
  }

  const { data: audioData, error: downloadError } = await adminClient.storage
    .from("telefun-recordings")
    .download(agentPath);

  // Download is another awaited preparation boundary. The provider must not
  // be admitted when shutdown wins while storage is still resolving.
  if (signal?.aborted) return { success: false, error: "Scoring aborted" };
  if (downloadError || !audioData) {
    return {
      success: false,
      error: "Failed to download audio: " + downloadError?.message,
    };
  }

  const recording = Buffer.from(await audioData.arrayBuffer());

  if (signal?.aborted) return { success: false, error: "Scoring aborted" };

  // Storage download and arrayBuffer() are asynchronous preparation boundaries.
  // Re-read durable capture state and the claim immediately before provider
  // admission so a failed capture or superseded claim cannot start new work.
  const expectedClaimTokenHash = options.claimTokenHash;
  if (!expectedClaimTokenHash) {
    return { success: false, error: "Scoring claim is no longer active" };
  }
  const providerAdmissionError = async (): Promise<string | null> => {
    if (signal?.aborted) return "Scoring aborted";
    const { data: currentRow, error: currentError } = await adminClient
      .from("telefun_history")
      .select(
        "id, user_id, status, recording_status, recording_error, recording_path, agent_recording_path, telefun_transport, scoring_ready_at, scoring_status, scoring_claim_token_hash",
      )
      .eq("id", sessionId)
      .maybeSingle();
    if (signal?.aborted) return "Scoring aborted";
    if (
      currentError ||
      !currentRow ||
      currentRow.user_id !== userId ||
      currentRow.scoring_status !== "processing" ||
      currentRow.scoring_claim_token_hash !== expectedClaimTokenHash ||
      !isTelefunCaptureScoringReady(currentRow, userId, sessionId) ||
      currentRow.recording_path !== row.recording_path ||
      currentRow.agent_recording_path !== agentPath ||
      (currentRow.telefun_transport === "openai-webrtc" &&
        (currentRow.status !== "completed" ||
          !currentRow.scoring_ready_at ||
          currentRow.recording_path !==
            `${userId}/${sessionId}/full_call.seekable.webm` ||
          !isTelefunWebRtcSeekableAgentPath({
            path: currentRow.agent_recording_path,
            userId,
            sessionId,
          })))
    )
      return "Scoring claim is no longer active";
    return null;
  };
  const preparationAdmissionError = await providerAdmissionError();
  if (preparationAdmissionError)
    return { success: false, error: preparationAdmissionError };

  // Let the chosen model hear the recording. A failure fails the scoring
  // claim through the existing retry path; no other provider is tried.
  const transcript = parseTelefunTranscript(row.messages);
  const scoring = await scoreTelefunRecording({
    signal,
    modelId,
    userId,
    scenarioTitle: row.scenario_title ?? "",
    recording,
    liveTranscript: transcript,
    admissionError: providerAdmissionError,
  });
  if (!scoring.success) return scoring;
  const { rawAssessment, speechMetrics } = scoring;

  // Measured facts and hold results override the model's own numbers.
  try {
    const parsed = parseVoiceQualityAssessment(rawAssessment);
    if (!parsed) throw new Error("Invalid assessment shape from AI");

    const normalized = applyTelefunSpeechMetrics(parsed, speechMetrics);
    const adjustedOverallScore = applyHoldAssessmentToOverallScore(
      normalized.overallScore,
      holdAssessment,
    );
    const assessment = parseVoiceQualityAssessment({
      ...normalized,
      // Anotasi isi tidak memengaruhi skor; tanpa transkrip dua arah `null`.
      contentReview: scoring.reviewContent
        ? logTelefunContentReview(
            sessionId,
            rawAssessment,
            normalizeTelefunContentReview(rawAssessment, transcript),
          )
        : null,
      // The call transcript is what was reviewed; nothing corrects it.
      reviewTranscript: null,
      holdManagement: holdAssessment,
      overallScore: Math.round(adjustedOverallScore * 10) / 10,
    });
    if (!assessment) {
      throw new Error("Invalid assessment after hold normalization");
    }

    if ("tinyasr_enabled" in row && row.tinyasr_enabled === true && !signal?.aborted) {
      compareAgentTranscript(
        recording,
        transcript
          .filter((t) => t.speaker === "agent")
          .map((t) => t.text)
          .join(" "),
        signal,
      );
    }
    return { success: true, assessment, coaching: scoring.coaching };
  } catch (err) {
    console.error("[Telefun] Parse error for assessment:", err);
    return { success: false, error: TELEFUN_INVALID_ASSESSMENT_ERROR };
  }
}

const COACHING_SYSTEM_INSTRUCTION =
  "Anda adalah pelatih customer service senior dan mentor QA OJK 157 dengan pengalaman coaching agent. Berikan rekomendasi yang TAJAM, SPESIFIK, dan MEMBANGUN — setiap saran harus actionable, merujuk ke indikator penilaian Telefun yang sudah ditentukan, dan dapat langsung dipraktikkan agen. Hindari saran generik atau singkat. Semua balasan WAJIB Bahasa Indonesia.";

/**
 * Text-only coaching after scoring. Its model comes from the
 * `telefun_coaching` policy, separate from the model that heard the audio.
 */
export async function generateCoachingSummary(
  sessionId: string,
  userId: string,
  prepared?: CoachingSummary,
): Promise<{
  success: boolean;
  summary?: { recommendations: Array<{ text: string; priority: number }> };
  error?: string;
}> {
  const { modelId } = await resolveTaskModel("telefun_coaching");
  const adminClient = createAdminClient();

  const { data: row, error: fetchError } = await adminClient
    .from("telefun_history")
    .select("id, user_id, scenario_title, messages, voice_assessment")
    .eq("id", sessionId)
    .maybeSingle();

  if (fetchError || !row) return { success: false, error: "Session not found" };
  if (row.user_id !== userId) return { success: false, error: "Unauthorized" };

  const save = async (summary: CoachingSummary) => {
    const { error } = await adminClient.rpc("upsert_telefun_coaching_summary", {
      p_session_id: sessionId,
      p_recommendations: summary.recommendations,
    });
    return error
      ? { success: false, error: "Gagal menyimpan ringkasan coaching." }
      : { success: true, summary };
  };
  if (prepared) return save(prepared);
  const prompt = `
    Berdasarkan simulasi Telefun berikut:
    Skenario: ${row.scenario_title}

    Data Voice Assessment (5 indikator + transcript, highlights, strengths):
    ${JSON.stringify(
      row.voice_assessment || {},
      // The Telaah transcript repeats the conversation; it is not a finding.
      (key, value) => (key === "reviewTranscript" ? undefined : value),
      2,
    )}

    TUGAS: Berikan 3-5 rekomendasi coaching yang SPESIFIK, KONKRET, dan ACTIONABLE sesuai indikator yang nilainya paling rendah atau yang feedback-nya menyebut kekurangan. Jangan generik.

    ATURAN REKOMENDASI:
    - Setiap rekomendasi harus merujuk ke indikator spesifik (sebutkan: Kecepatan Bicara / Intonasi / Artikulasi / Filler Words / Nada Emosional) atau ke momen di highlights/transcript.
    - Format setiap text: minimal 15 kata, maksimal 30 kata, berisi: (a) perilaku yang perlu diperbaiki + (b) cara konkret memperbaikinya + (c) dampak jika diperbaiki.
    - Contoh baik: "Latih kecepatan 130-150 WPM dengan jeda 1 detik antar kalimat agar konsumen lebih mudah memahami penjelasan produk tanpa terkesan terburu-buru." (bukan: "Perbaiki artikulasi.")
    - Priority 5 = paling kritis/mendesak, 1 = penguatan. Urutkan dari priority tertinggi.
    - Minimal 3, maksimal 5 rekomendasi. Jangan kurang, jangan lebih.
    - Balas dengan objek JSON {"recommendations": [...]}; setiap item punya keys "text" (string) dan "priority" (number 1-5).
    - Contoh: {"recommendations": [{"text": "Kurangi filler 'anu' dan 'eh' dengan mengganti jeda senyap 1 detik; rekam latihan harian 2 menit untuk membiasakan jeda.", "priority": 5}]}

    SEMUA TEKS WAJIB DALAM BAHASA INDONESIA, detail, dan tidak generik.
  `;
  const usageContext = {
    module: "telefun",
    action: "coaching_summary",
  } as const;
  const contents = [{ role: "user", parts: [{ text: prompt }] }];
  const provider = getProviderFromModelId(modelId);
  if (provider === "openai" && !(await hasTelefunPricing(modelId)))
    return { success: false, error: TELEFUN_PRICING_ERROR };
  const response =
    provider === "gemini"
      ? await generateGeminiContent({
          model: modelId,
          thinkingLevel: await resolveAiThinkingLevel(
            "telefun_coaching",
            modelId,
          ),
          systemInstruction: COACHING_SYSTEM_INSTRUCTION,
          contents,
          responseMimeType: "application/json",
          responseSchema: COACHING_RESPONSE_SCHEMA,
          usageContext,
          userId,
        })
      : await generateCompatibleContent(provider, {
          maxOutputTokens: 3072,
          model: modelId,
          systemInstruction: COACHING_SYSTEM_INSTRUCTION,
          contents,
          thinkingLevel: await resolveAiThinkingLevel(
            "telefun_coaching",
            modelId,
          ),
          responseMimeType: "application/json",
          usageContext,
          userId,
        });

  if (!response.success || !response.text) {
    return { success: false, error: "Gagal membuat ringkasan coaching." };
  }
  try {
    const { recommendations } = coachingSummarySchema.parse(
      parseJsonFromModelText(response.text),
    );
    return await save({ recommendations });
  } catch (err) {
    console.error("[Telefun] Error generating summary:", err);
    return { success: false, error: "Gagal membuat ringkasan coaching." };
  }
}
