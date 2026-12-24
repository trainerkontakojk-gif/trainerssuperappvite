import {
  resolveAccountScope,
  isAccountInScope,
} from "../../services/access/scope";
import { getActor, requireCapability } from "../../middleware/role";
import { createHash } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { User } from "@supabase/supabase-js";
import { createAdminClient } from "../../lib/supabase";
import { generateGeminiContent } from "../../lib/gemini";
import { generateOpenAIContent } from "../../lib/openai";
import { toOpenAIJsonSchema } from "../../lib/openai-json-schema";
import {
  hasTelefunPricing,
  TELEFUN_PRICING_ERROR,
} from "../../lib/telefun-openai-budget";
import { convertToMp3 } from "../../lib/telefun-ffmpeg";
import { getProviderFromModelId } from "../../lib/ai-models";
import { resolveTaskModel } from "../../lib/ai-model-policy";
import { resolveAiThinkingLevel } from "../../lib/ai-thinking-policy";

type Variables = { user: User; profile: any };

const ANNOTATION_CATEGORIES = [
  "strength",
  "improvement_area",
  "critical_moment",
  "technique_used",
] as const;
const ANNOTATION_MOMENTS = [
  "missed_empathy",
  "good_de_escalation",
  "long_pause",
  "interruption",
  "technique_usage",
] as const;

export function createReplayAnnotationChecksum(
  annotations: Array<{
    timestamp_ms: number;
    category: string;
    moment: string | null;
    text: string;
    is_manual: boolean;
  }>,
): string {
  const payload = annotations
    .filter((annotation) => !annotation.is_manual)
    .map(({ timestamp_ms, category, moment, text }) => ({
      timestamp_ms,
      category,
      moment,
      text,
    }))
    .sort((a, b) => {
      if (a.timestamp_ms !== b.timestamp_ms)
        return a.timestamp_ms - b.timestamp_ms;
      return `${a.category}:${a.moment ?? ""}:${a.text}`.localeCompare(
        `${b.category}:${b.moment ?? ""}:${b.text}`,
      );
    });

  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

const telefunAnnotations = new Hono<{ Variables: Variables }>();

telefunAnnotations.get("/annotations/:id", async (c) => {
  const sessionId = c.req.param("id");

  const adminClient = createAdminClient();

  try {
    const { data: session, error: sessionError } = await adminClient
      .from("telefun_history")
      .select("user_id")
      .eq("id", sessionId)
      .maybeSingle();

    if (sessionError) throw sessionError;
    if (!session) {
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
        session.user_id,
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

    const { data, error } = await adminClient
      .from("telefun_replay_annotations")
      .select("*")
      .eq("session_id", sessionId)
      .order("timestamp_ms", { ascending: true });

    if (error) throw error;
    return c.json({ success: true, data: data ?? [] });
  } catch {
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: "Gagal memuat anotasi. Silakan coba lagi.",
        },
      },
      500,
    );
  }
});

telefunAnnotations.post(
  "/annotations/:id",
  zValidator(
    "json",
    z.object({
      timestamp_ms: z.number().int(),
      category: z.enum(ANNOTATION_CATEGORIES),
      moment: z.string(),
      text: z.string().max(500),
      is_manual: z.boolean().default(true),
    }),
  ),
  async (c) => {
    const sessionId = c.req.param("id");

    const adminClient = createAdminClient();
    const body = c.req.valid("json");

    try {
      const { data: session, error: sessionError } = await adminClient
        .from("telefun_history")
        .select("user_id")
        .eq("id", sessionId)
        .maybeSingle();

      if (sessionError) throw sessionError;
      if (!session) {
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
          session.user_id,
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

      const { data, error } = await adminClient
        .from("telefun_replay_annotations")
        .insert({
          session_id: sessionId,
          user_id: session.user_id,
          timestamp_ms: body.timestamp_ms,
          category: body.category,
          moment: body.moment,
          text: body.text,
          is_manual: true,
        })
        .select()
        .single();

      if (error) throw error;
      return c.json({ success: true, data });
    } catch {
      return c.json(
        {
          success: false,
          error: {
            code: "DATABASE_ERROR",
            message: "Gagal menyimpan anotasi. Silakan coba lagi.",
          },
        },
        500,
      );
    }
  },
);

telefunAnnotations.delete("/annotations/:annotationId", async (c) => {
  const annotationId = c.req.param("annotationId");

  const adminClient = createAdminClient();

  try {
    const { data: annotation, error: fetchError } = await adminClient
      .from("telefun_replay_annotations")
      .select("user_id, session_id, is_manual")
      .eq("id", annotationId)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!annotation) {
      return c.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message: "Anotasi tidak ditemukan." },
        },
        404,
      );
    }

    if (
      !isAccountInScope(
        resolveAccountScope(getActor(c), "telefun.manage"),
        annotation.user_id,
      )
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: "UNAUTHORIZED",
            message: "Anda tidak memiliki akses untuk menghapus anotasi ini.",
          },
        },
        403,
      );
    }

    if (!annotation.is_manual) {
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Hanya anotasi manual yang dapat dihapus.",
          },
        },
        400,
      );
    }

    const { error: deleteError } = await adminClient
      .from("telefun_replay_annotations")
      .delete()
      .eq("id", annotationId)
      .eq("is_manual", true);

    if (deleteError) throw deleteError;
    return c.json({ success: true, message: "Anotasi berhasil dihapus." });
  } catch {
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: "Gagal menghapus anotasi. Silakan coba lagi.",
        },
      },
      500,
    );
  }
});

// --- AI Annotation Generation ---

export const REPLAY_ANNOTATION_SCHEMA = {
  type: "object",
  properties: {
    annotations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          timestamp_ms: {
            type: "integer",
            description: "Waktu dalam milidetik pada rekaman, minimal 0",
          },
          category: {
            type: "string",
            enum: ANNOTATION_CATEGORIES,
          },
          moment: {
            type: "string",
            enum: ANNOTATION_MOMENTS,
          },
          text: {
            type: "string",
            description: "Deskripsi maksimal 500 karakter",
          },
        },
        required: ["timestamp_ms", "category", "moment", "text"],
      },
      description: "Maksimal 30 anotasi",
    },
    recommendations: {
      type: "array",
      items: {
        type: "object",
        properties: {
          text: { type: "string" },
          priority: { type: "integer", description: "Prioritas 1 sampai 5" },
        },
        required: ["text", "priority"],
      },
      description: "Maksimal 5 rekomendasi coaching",
    },
  },
  required: ["annotations", "recommendations"],
};

// Keep bounds in backend validation: numeric/array bounds expand Gemini's
// constrained-output grammar and can make this request fail with INVALID_ARGUMENT.
const replayAnnotationResultSchema = z.object({
  annotations: z
    .array(
      z.object({
        timestamp_ms: z.number().int().nonnegative(),
        category: z.enum(ANNOTATION_CATEGORIES),
        moment: z.enum(ANNOTATION_MOMENTS),
        text: z
          .string()
          .min(1)
          .transform((text) => text.slice(0, 500)),
      }),
    )
    .transform((annotations) => annotations.slice(0, 30)),
  recommendations: z
    .array(
      z.object({
        text: z.string().min(1),
        priority: z.number().int().min(1).max(5),
      }),
    )
    .transform((recommendations) => recommendations.slice(0, 5)),
});

// Never reuse manual edits or a summary from an unrelated scoring pass.
async function readReplayAnalysis(
  admin: ReturnType<typeof createAdminClient>,
  sessionId: string,
) {
  const { data: summary, error } = await admin
    .from("telefun_coaching_summary")
    .select("recommendations, ai_annotation_count, ai_annotation_checksum")
    .eq("session_id", sessionId)
    .maybeSingle();
  if (error) throw error;
  if (!summary?.ai_annotation_checksum || !summary.ai_annotation_count)
    return null;
  const { data: annotations, error: readError } = await admin
    .from("telefun_replay_annotations")
    .select("*")
    .eq("session_id", sessionId)
    .eq("is_manual", false)
    .order("timestamp_ms");
  if (readError) throw readError;
  if (
    !annotations ||
    annotations.length !== summary.ai_annotation_count ||
    createReplayAnnotationChecksum(annotations) !==
      summary.ai_annotation_checksum
  )
    return null;
  const result = replayAnnotationResultSchema.safeParse({
    annotations,
    recommendations: summary.recommendations,
  });
  return result.success
    ? { annotations, recommendations: result.data.recommendations }
    : null;
}

// Analisis AI penuh atas rekaman tanpa batas harian: hanya trainer/admin.
telefunAnnotations.post(
  "/annotations/generate/:id",
  requireCapability("telefun.manage"),
  async (c) => {
    const sessionId = c.req.param("id");
    const user = c.get("user");
    const adminClient = createAdminClient();

    try {
      // 1. Validate session ownership
      const { data: session, error: sessionError } = await adminClient
        .from("telefun_history")
        .select("*")
        .eq("id", sessionId)
        .maybeSingle();

      if (sessionError) throw sessionError;
      if (!session) {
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
          session.user_id,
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

      // 2. Get recording
      const recordingPath = session.agent_recording_path;
      if (!recordingPath) {
        return c.json(
          {
            success: false,
            error: {
              code: "NO_RECORDING",
              message: "Tidak ada rekaman agen untuk sesi ini.",
            },
          },
          400,
        );
      }

      const { modelId } = await resolveTaskModel("telefun_assessment");
      const openAI = getProviderFromModelId(modelId) === "openai";
      if (openAI && c.req.query("regenerate") !== "true") {
        const cached = await readReplayAnalysis(adminClient, sessionId);
        if (cached) return c.json({ success: true, data: cached });
      }
      if (openAI && !(await hasTelefunPricing(modelId)))
        return c.json(
          {
            success: false,
            error: { code: "MODEL_NO_PRICING", message: TELEFUN_PRICING_ERROR },
          },
          503,
        );
      const { data: audioData, error: downloadError } =
        await adminClient.storage
          .from("telefun-recordings")
          .download(recordingPath);

      if (downloadError || !audioData) {
        return c.json(
          {
            success: false,
            error: {
              code: "DOWNLOAD_FAILED",
              message: "Gagal mengunduh rekaman.",
            },
          },
          500,
        );
      }

      const recording = Buffer.from(await audioData.arrayBuffer());

      // 3. Ask the assessment model for annotations
      const prompt = `Analisis rekaman telepon simulasi layanan konsumen berikut.
Skenario: ${session.scenario_title || "Tidak diketahui"}
Konsumen: ${session.consumer_name || "Tidak diketahui"}

Identifikasi momen-momen penting dalam percakapan:
- strength: Kekuatan agen (penanganan baik, empati, solusi tepat)
- improvement_area: Area yang perlu perbaikan
- critical_moment: Momen kritis (eskalasi, konfrontasi, titik balik)
- technique_used: Teknik yang digunakan (probing, clarifying, summarizing)

Jenis momen (moment):
- missed_empathy: Kesempatan empati terlewat
- good_de_escalation: De-eskalasi yang baik
- long_pause: Jeda panjang yang signifikan
- interruption: Interupsi
- technique_usage: Penggunaan teknik spesifik

Berikan maksimal 30 anotasi dan 5 rekomendasi coaching. Deskripsi maksimal 500 karakter.
Gunakan timestamp_ms berupa bilangan bulat minimal 0 dan priority berupa bilangan bulat 1 sampai 5.`;

      const request = {
        model: modelId,
        thinkingLevel: await resolveAiThinkingLevel(
          "telefun_assessment",
          modelId,
        ),
        systemInstruction:
          "Anda adalah pelatih komunikasi profesional. Analisis rekaman telepon dan berikan catatan objektif dalam format JSON. Gunakan Bahasa Indonesia.",
        responseMimeType: "application/json",
        usageContext: {
          module: "telefun",
          action: "replay-annotation-generation",
        },
        userId: user.id,
      } as const;
      // The whole recording, silence included: annotations carry timestamps.
      const result = openAI
        ? await generateOpenAIContent({
            maxOutputTokens: 8192,
            ...request,
            thinkingLevel: request.thinkingLevel ?? "LOW",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            audio: {
              mimeType: "audio/mpeg",
              data: await convertToMp3(recording),
            },
            responseSchema: toOpenAIJsonSchema(REPLAY_ANNOTATION_SCHEMA),
          })
        : await generateGeminiContent({
            ...request,
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
                  {
                    inlineData: {
                      mimeType: "audio/webm",
                      data: recording.toString("base64"),
                    },
                  },
                ],
              },
            ],
            responseSchema: REPLAY_ANNOTATION_SCHEMA,
          });

      if (!result.success) {
        return c.json(
          {
            success: false,
            error: {
              code: "GENERATION_ERROR",
              message: "Gagal menghasilkan anotasi AI. Silakan coba lagi.",
            },
          },
          500,
        );
      }

      let parsed: z.infer<typeof replayAnnotationResultSchema>;
      try {
        const resultText = result.text || "";
        const jsonText = resultText.match(/\{[\s\S]*\}/)?.[0] ?? resultText;
        parsed = replayAnnotationResultSchema.parse(JSON.parse(jsonText));
      } catch {
        return c.json(
          {
            success: false,
            error: {
              code: "GENERATION_ERROR",
              message: "Hasil anotasi AI tidak valid. Silakan coba lagi.",
            },
          },
          500,
        );
      }
      const { annotations, recommendations } = parsed;

      if (annotations.length === 0) {
        return c.json(
          {
            success: false,
            error: {
              code: "NO_ANNOTATIONS",
              message: "AI tidak menghasilkan anotasi.",
            },
          },
          500,
        );
      }

      // 4. Delete stale AI annotations
      await adminClient
        .from("telefun_replay_annotations")
        .delete()
        .eq("session_id", sessionId)
        .eq("is_manual", false);

      // 5. Insert new AI annotations
      const annotationRows = annotations.map((a) => ({
        session_id: sessionId,
        user_id: session.user_id,
        timestamp_ms: a.timestamp_ms,
        category: a.category,
        moment: a.moment ?? null,
        text: (a.text || "").slice(0, 500),
        is_manual: false,
      }));

      const { data: insertedAnnotations, error: insertError } =
        await adminClient
          .from("telefun_replay_annotations")
          .insert(annotationRows)
          .select("*");

      if (insertError) throw insertError;

      // 6. Update coaching summary
      const checksum = createReplayAnnotationChecksum(annotationRows);

      const { error: rpcError } = await adminClient.rpc(
        "upsert_telefun_coaching_summary",
        {
          p_session_id: sessionId,
          p_recommendations: recommendations.map((r) => ({
            text: r.text,
            priority: r.priority,
          })),
          p_ai_annotation_count: annotationRows.length,
          p_ai_annotation_checksum: checksum,
        },
      );

      if (rpcError) {
        throw new Error(
          `Gagal menyimpan coaching summary: ${rpcError.message}`,
        );
      }

      return c.json({
        success: true,
        data: {
          annotations: insertedAnnotations || [],
          recommendations,
        },
      });
    } catch (error: any) {
      console.error("[Telefun] Annotation generation error:", error);
      return c.json(
        {
          success: false,
          error: {
            code: "GENERATION_ERROR",
            message: "Gagal menghasilkan anotasi. Silakan coba lagi.",
          },
        },
        500,
      );
    }
  },
);

export { telefunAnnotations };
