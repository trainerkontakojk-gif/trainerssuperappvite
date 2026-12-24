import { randomUUID } from "node:crypto";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import {
  generateEmailPromptSchema,
  PDKT_MAX_RECIPIENTS,
  pdktSessionGenerationSchema,
  simulationSubjectSelectionSchema,
  type PdktMailboxBatch,
  type SimulationSubjectSnapshot,
  type EmailMessage,
} from "@trainers/types";
import * as pdktService from "../../services/pdkt-service";
import { requireCapability } from "../../middleware/role";
import { SimulationSubjectError } from "../../services/simulation-subject-service";
import { aiRateLimitMiddleware } from "../../middleware/rateLimit";
import {
  createMailboxSession,
  createMailboxSessionForParticipants,
  type MailboxRecipient,
} from "../../services/pdkt/mailbox-session";
import {
  PracticeQuotaError,
  consumePracticeQuota,
  refundPracticeQuota,
} from "../../services/practice-quota";
import {
  Variables,
  getUserClient,
  jsonNotFound,
  jsonAiError,
  pdktErrorMessage,
  pdktErrorStatus,
  resolveRequestSimulationSubject,
} from "./route-utils";
import { createPdktMailboxRetryDraft } from "../../services/pdkt/mailbox-retry";
import {
  toPdktSimulationEmail,
  toPdktSimulationScenario,
} from "../../services/pdkt/scenario-projections";
import { publicErrorMessage } from "../../lib/user-facing-error";

const simulation = new Hono<{ Variables: Variables }>();

simulation.get("/scenarios", requireCapability("pdkt.use"), (c) => {
  const scenarios = pdktService.getScenarios().map(toPdktSimulationScenario);
  return c.json({ success: true, data: scenarios });
});

simulation.get("/consumer-types", requireCapability("pdkt.use"), (c) => {
  return c.json({ success: true, data: pdktService.getConsumerTypes() });
});

simulation.post("/generate-identity", requireCapability("pdkt.use"), (c) => {
  return c.json({
    success: true,
    data: pdktService.generateRandomIdentity(),
  });
});

simulation.post(
  "/generate-template",
  requireCapability("pdkt.templates.generate"),
  aiRateLimitMiddleware,
  zValidator("json", generateEmailPromptSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const userId = user?.id;

    let configInfo;
    try {
      configInfo = pdktService.resolvePdktGenerationConfig(body);
    } catch (err: unknown) {
      console.error("[PDKT] Generation config error:", err);
      return jsonNotFound(
        c,
        "Skenario atau karakter konsumen tidak ditemukan.",
      );
    }
    const { scenario, config } = configInfo;

    const result = await pdktService.generateScenarioEmailTemplate(
      scenario,
      config,
      { module: "pdkt", action: "generate_email_template" },
      userId,
    );

    if (!result.success) {
      return jsonAiError(c, result.error || pdktService.PDKT_TEMPLATE_AI_ERROR);
    }

    return c.json({
      success: true,
      data: { subject: result.subject, body: result.body },
    });
  },
);

simulation.post(
  "/session/init",
  requireCapability("pdkt.use"),
  aiRateLimitMiddleware,
  zValidator(
    "json",
    pdktSessionGenerationSchema.extend({
      client_request_id: z.string().max(200).optional(),
      simulationSubject: simulationSubjectSelectionSchema.optional(),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const userId = user?.id;

    let simulationSubject: SimulationSubjectSnapshot;
    try {
      simulationSubject = await resolveRequestSimulationSubject(
        c,
        body.simulationSubject,
      );
    } catch (error: unknown) {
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
      throw error;
    }

    let configInfo;
    try {
      configInfo = pdktService.resolvePdktGenerationConfig(body);
    } catch (err: unknown) {
      console.error("[PDKT] Generation config error:", err);
      return jsonNotFound(
        c,
        "Skenario atau karakter konsumen tidak ditemukan.",
      );
    }
    const { scenario, config } = configInfo;

    // A new email counts against the daily PDKT limit; replies are free.
    const requestKey = body.client_request_id || `pdkt-${randomUUID()}`;
    let counted: boolean;
    try {
      counted = await consumePracticeQuota(userId, "pdkt", requestKey);
    } catch (error: unknown) {
      if (error instanceof PracticeQuotaError)
        return c.json(error.toBody(), error.status);
      throw error;
    }

    const result = await pdktService.initializeEmailSession(
      config,
      { module: "pdkt", action: "start_session" },
      userId,
    );

    if (!result.success || !result.message) {
      if (counted) await refundPracticeQuota(userId, "pdkt", requestKey);
      return jsonAiError(c, result.error || pdktService.PDKT_SESSION_AI_ERROR);
    }
    const initMessage: EmailMessage = result.message;
    const retryBatch: PdktMailboxBatch = {
      client_request_id: requestKey,
      sender_name: config.identity.name,
      sender_email: config.identity.email,
      subject: initMessage.subject,
      snippet: initMessage.body.substring(0, 100),
      scenario_snapshot: scenario,
      config_snapshot: config,
      inbound_email: initMessage,
      simulationSubject: body.simulationSubject ?? { type: "self" as const },
    };
    const retryDraft = createPdktMailboxRetryDraft({
      actorId: userId,
      batch: retryBatch,
      simulationSubjectSnapshot: simulationSubject,
    });

    return c.json({
      success: true,
      data: {
        // Keep the original flat EmailMessage fields for existing callers;
        // additive metadata and the explicit message alias support retry-aware
        // clients without changing the legacy response shape.
        ...toPdktSimulationEmail(initMessage),
        message: toPdktSimulationEmail(initMessage),
        simulationSubject,
        mailboxDraftToken: retryDraft.token,
      },
    });
  },
);

type SessionCreateBody = z.infer<typeof pdktSessionGenerationSchema> & {
  client_request_id?: string;
};

/** Every copy counts as one new email; copies that fail to save are refunded. */
async function createForParticipants(
  c: Context<{ Variables: Variables }>,
  body: SessionCreateBody,
  participantIds: string[],
) {
  const userId = c.get("user").id;
  const requestKey = body.client_request_id || `pdkt-${randomUUID()}`;
  const counted: MailboxRecipient[] = [];
  const refund = (recipients: MailboxRecipient[]) =>
    Promise.all(
      recipients
        .filter((recipient) => counted.includes(recipient))
        .map((recipient) =>
          refundPracticeQuota(userId, "pdkt", recipient.requestKey),
        ),
    );

  try {
    const recipients = await Promise.all(
      participantIds.map(async (participantId) => ({
        participantId,
        requestKey: `${requestKey}:${participantId}`,
        snapshot: await resolveRequestSimulationSubject(c, {
          type: "participant",
          participantId,
        }),
      })),
    );
    // One at a time, so running out of quota stops before any AI cost.
    for (const recipient of recipients)
      if (await consumePracticeQuota(userId, "pdkt", recipient.requestKey))
        counted.push(recipient);

    const result = await createMailboxSessionForParticipants(
      getUserClient(c),
      body,
      recipients,
      userId,
    );
    if (!result.success) {
      await refund(recipients);
      if (result.code === "AI_ERROR") return jsonAiError(c, result.error);
      return jsonNotFound(c, result.error);
    }
    await refund(result.failed);
    const [first] = result.created;
    if (!first)
      return c.json(
        {
          success: false,
          error: {
            code: "MAILBOX_SAVE_FAILED",
            message: "Email belum bisa disimpan. Coba lagi.",
          },
        },
        503,
      );
    return c.json({
      success: true,
      data: {
        id: first.id,
        createdCount: result.created.length,
        failedNames: result.failed.map(
          (recipient) => recipient.snapshot.displayName ?? "Peserta",
        ),
      },
    });
  } catch (error: unknown) {
    await refund(counted);
    if (error instanceof PracticeQuotaError)
      return c.json(error.toBody(), error.status);
    if (error instanceof SimulationSubjectError)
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
    throw error;
  }
}

simulation.post(
  "/session/create",
  requireCapability("pdkt.use"),
  aiRateLimitMiddleware,
  zValidator(
    "json",
    pdktSessionGenerationSchema.extend({
      client_request_id: z.string().max(200).optional(),
      simulationSubject: simulationSubjectSelectionSchema.optional(),
      /** Two or more participants: one AI email, copied to each of them. */
      participantIds: z
        .array(z.uuid())
        .min(2)
        .max(PDKT_MAX_RECIPIENTS)
        .optional(),
    }),
  ),
  async (c) => {
    const { participantIds, ...body } = c.req.valid("json");
    if (participantIds)
      return createForParticipants(c, body, [...new Set(participantIds)]);
    const user = c.get("user");
    const userId = user?.id;
    const userClient = getUserClient(c);
    let simulationSubject: SimulationSubjectSnapshot;
    try {
      simulationSubject = await resolveRequestSimulationSubject(
        c,
        body.simulationSubject,
      );
    } catch (error: unknown) {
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
      throw error;
    }

    // A new email counts against the daily PDKT limit; replies are free.
    const requestKey = body.client_request_id || `pdkt-${randomUUID()}`;
    let counted: boolean;
    try {
      counted = await consumePracticeQuota(userId, "pdkt", requestKey);
    } catch (error: unknown) {
      if (error instanceof PracticeQuotaError)
        return c.json(error.toBody(), error.status);
      throw error;
    }

    let result: Awaited<ReturnType<typeof createMailboxSession>>;
    try {
      result = await createMailboxSession(
        userClient,
        {
          ...body,
          client_request_id: requestKey,
          simulationSubjectSnapshot: simulationSubject,
        },
        userId,
      );
    } catch (error: unknown) {
      if (counted) await refundPracticeQuota(userId, "pdkt", requestKey);
      throw error;
    }
    // A saved email, or one the browser can still save with its retry token,
    // keeps its count; anything else never reached the person.
    if (!result.success && !result.retryDraft && counted)
      await refundPracticeQuota(userId, "pdkt", requestKey);

    if (!result.success) {
      if (result.code === "AI_ERROR") {
        return jsonAiError(
          c,
          result.error || pdktService.PDKT_SESSION_AI_ERROR,
        );
      }
      const status = pdktErrorStatus(result, 503);
      const retryBatch = result.retryDraft?.batch;
      const details =
        result.retryDraft && retryBatch
          ? {
              retryable: true,
              retryDraft: {
                token: result.retryDraft.token,
                inbound_email: toPdktSimulationEmail(retryBatch.inbound_email),
                simulationSubject: result.retryDraft.simulationSubjectSnapshot,
              },
            }
          : undefined;
      return c.json(
        {
          success: false,
          error: {
            code:
              result.code || (status === 409 ? "CONFLICT" : "DATABASE_ERROR"),
            message: pdktErrorMessage(result.error),
            ...(details ? { details } : {}),
          },
        },
        status as any,
      );
    }

    const simulationEmail = toPdktSimulationEmail(result.message);
    return c.json({
      success: true,
      data: {
        id: result.data,
        message: simulationEmail,
        simulationSubject,
      },
    });
  },
);

export { simulation };
