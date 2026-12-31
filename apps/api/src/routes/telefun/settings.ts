import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import { User } from "@supabase/supabase-js";
import {
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  TELEFUN_TRANSPORTS,
  getTelefunLiveModel,
  isRetiredTelefunOpenAiRealtimeSelection,
  isValidTelefunModelTransportPair,
  normalizePersistedTelefunSettings,
  normalizeTelefunLiveModelSelection,
} from "@trainers/types";
import { createAdminClient } from "../../lib/supabase";
import {
  applyTelefunDefaultModel,
  readTelefunDefaultModel,
} from "../../lib/telefun-default-model";
import { publicErrorMessage } from "../../lib/user-facing-error";

type Variables = { user: User; profile: any };

const telefunSettings = new Hono<{ Variables: Variables }>();

const TELEFUN_SIMULATION_CHALLENGE_IDS = [
  "technical_term_confusion",
  "repeated_question",
  "misunderstanding",
  "interruption",
  "incomplete_data",
  "unclear_voice",
  "emotional_escalation",
] as const;

export const telefunSimulationChallengeTypesSchema = z
  .array(z.enum(TELEFUN_SIMULATION_CHALLENGE_IDS))
  .max(3);

const TELEFUN_OPENAI_DISABLED_ERROR = {
  success: false as const,
  error: {
    code: "TELEFUN_OPENAI_DISABLED",
    message: "OpenAI Realtime tidak tersedia untuk Telefun.",
  },
};

export const telefunSettingsPayloadSchema = z
  .object({
    selectedModel: z.string(),
    voiceName: z.string(),
    consumerName: z.string(),
    consumerGender: z.string(),
    scenarioTitle: z.string().optional(),
    scenarios: z
      .array(
        z.object({
          id: z.string(),
          title: z.string(),
          instruction: z.string(),
          isActive: z.boolean(),
          category: z.string().optional(),
          script: z.string().optional(),
        }),
      )
      .optional(),
    consumerTypes: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          gender: z.string(),
          description: z.string(),
          difficulty: z.string().optional(),
        }),
      )
      .optional(),
    maxCallDuration: z.number().optional(),
    responsePacingMode: z.enum(["realistic", "training_fast"]).optional(),
    simulationChallengeTypes: telefunSimulationChallengeTypesSchema.optional(),
    realisticModeEnabled: z.boolean().optional(),
    realisticModeDisruptionTypes: z.array(z.string()).optional(),
    preferredConsumerTypeId: z.string().optional(),
    identitySettings: z.any().optional(),
    telefunModelId: z.string().optional(),
    telefunTransport: z
      .enum(TELEFUN_TRANSPORTS)
      .optional(),
    telefunModelDefaultRevision: z.string().max(64).nullable().optional(),
  })
  .passthrough()
  .superRefine((body, ctx) => {
    if (
      isRetiredTelefunOpenAiRealtimeSelection({
        modelId: body.telefunModelId,
        transport: body.telefunTransport,
        selectedModel: body.selectedModel,
      })
    ) {
      // Let the route return its stable public disabled shape before any DB
      // access instead of leaking a generic pair-validation error.
      return;
    }

    const hasModel = body.telefunModelId !== undefined;
    const hasTransport = body.telefunTransport !== undefined;
    if (!hasModel && !hasTransport) return;

    if (!hasModel || !hasTransport) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: hasModel ? ["telefunTransport"] : ["telefunModelId"],
        message: "Model dan transport Telefun harus dikirim bersama.",
      });
      return;
    }

    const modelId = body.telefunModelId;
    const transport = body.telefunTransport;
    if (modelId === undefined || transport === undefined) return;

    if (!getTelefunLiveModel(modelId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["telefunModelId"],
        message: "Model Telefun tidak dikenal.",
      });
      return;
    }

    if (!isValidTelefunModelTransportPair(modelId, transport)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["telefunTransport"],
        message: "Model dan transport Telefun tidak cocok.",
      });
    }
  });

telefunSettings.get("/settings", async (c) => {
  const user = c.get("user");
  const adminClient = createAdminClient();

  try {
    const [{ data, error }, shared] = await Promise.all([
      adminClient
        .from("user_settings")
        .select("settings")
        .eq("user_id", user.id)
        .maybeSingle(),
      readTelefunDefaultModel(adminClient),
    ]);

    if (error) throw error;
    const persistedSettings = data?.settings?.telefun || null;
    const settings = applyTelefunDefaultModel(
      normalizePersistedTelefunSettings(persistedSettings).settings,
      shared,
    );
    return c.json({ success: true, settings, data: settings });
  } catch (error: any) {
    console.error("[telefun] load settings failed", error);
    return c.json(
      {
        success: false,
        error: {
          code: "DATABASE_ERROR",
          message: publicErrorMessage(
            error,
            "Gagal memuat pengaturan Telefun. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      500,
    );
  }
});

export function buildTelefunSettingsUpsertPayload(params: {
  userId: string;
  existingSettings: any;
  telefunSettings: any;
  now: string;
}) {
  return {
    user_id: params.userId,
    settings: {
      ...(params.existingSettings || {}),
      telefun: params.telefunSettings,
    },
    updated_at: params.now,
  };
}

telefunSettings.put(
  "/settings",
  zValidator("json", telefunSettingsPayloadSchema),
  async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");
    if (
      isRetiredTelefunOpenAiRealtimeSelection({
        modelId: body.telefunModelId,
        transport: body.telefunTransport,
        selectedModel: body.selectedModel,
      })
    ) {
      return c.json(TELEFUN_OPENAI_DISABLED_ERROR, 400);
    }
    const adminClient = createAdminClient();

    try {
      const { data: existing } = await adminClient
        .from("user_settings")
        .select("settings")
        .eq("user_id", user.id)
        .maybeSingle();

      const {
        realisticModeEnabled: _legacyEnabled,
        realisticModeDisruptionTypes: _legacyTypes,
        telefunDefaultModelId: _sharedDefault,
        ...settingsToSave
      } = body;
      const normalizedSelection = normalizeTelefunLiveModelSelection(
        body.telefunModelId ?? DEFAULT_TELEFUN_LIVE_MODEL_ID,
        body.telefunTransport,
      );
      const upsertPayload = buildTelefunSettingsUpsertPayload({
        userId: user.id,
        existingSettings: existing?.settings,
        telefunSettings: {
          ...settingsToSave,
          telefunModelId: normalizedSelection.model.id,
          telefunTransport: normalizedSelection.transport,
        },
        now: new Date().toISOString(),
      });

      const { error } = await adminClient
        .from("user_settings")
        .upsert(upsertPayload, { onConflict: "user_id" });

      if (error) throw error;
      return c.json({
        success: true,
        message: "Pengaturan Telefun berhasil disimpan.",
      });
    } catch (error: any) {
      console.error("[telefun] save settings failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "DATABASE_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal menyimpan pengaturan Telefun. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

export { telefunSettings };
