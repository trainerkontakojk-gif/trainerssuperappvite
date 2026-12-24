import { randomUUID } from "node:crypto";
import { SupabaseClient } from "@supabase/supabase-js";
import {
  EmailMessage,
  PdktIdentity,
  PdktScenario,
  ResolvedConsumerNameMentionPattern,
  WritingStyleMode,
  PdktConsumerType,
  type PdktMailboxBatch,
  type SimulationSubjectSnapshot,
} from "@trainers/types";
import {
  initializeEmailSession,
  resolvePdktGenerationConfig,
  PDKT_SESSION_AI_ERROR,
} from "../pdkt-service";
import { supabaseAdmin } from "../../lib/supabase";
import { externalizeScenarioAttachments } from "../../lib/scenario-attachments";
import { createMailboxItem } from "./mailbox-service";
import { createPdktMailboxRetryDraft } from "./mailbox-retry";

type MailboxSessionPayload = {
  scenarioId?: string;
  scenarioDraft?: PdktScenario;
  consumerTypeId: string;
  consumerTypeDraft?: PdktConsumerType;
  identity: PdktIdentity;
  enableImageGeneration?: boolean;
  selectedModel?: string;
  resolvedConsumerNameMentionPattern?: ResolvedConsumerNameMentionPattern;
  writingStyleMode?: WritingStyleMode;
  client_request_id?: string;
  simulationSubject?:
    | { type: "self" }
    | { type: "participant"; participantId: string };
  /** Resolved by the authenticated API route; never accepted from browser JSON. */
  simulationSubjectSnapshot?: SimulationSubjectSnapshot;
};

type GenerationFailure = {
  success: false;
  code: string;
  status: number;
  error: string;
};

/** One AI email, ready to save; nothing is stored yet. */
async function generateMailboxBatch(
  payload: MailboxSessionPayload,
  userId: string,
): Promise<{ success: true; batch: PdktMailboxBatch } | GenerationFailure> {
  let configInfo;
  try {
    configInfo = resolvePdktGenerationConfig(payload);
  } catch (err: unknown) {
    console.error("[PDKT] Generation config error:", err);
    return {
      success: false,
      code: "NOT_FOUND",
      status: 404,
      error: "Skenario atau karakter konsumen tidak ditemukan.",
    };
  }

  const { scenario, config } = configInfo;
  const sessionResult = await initializeEmailSession(config, undefined, userId);
  if (!sessionResult.success || !sessionResult.message) {
    return {
      success: false,
      code: "AI_ERROR",
      status: 502,
      error: sessionResult.error || PDKT_SESSION_AI_ERROR,
    };
  }

  const inboundMessage = sessionResult.message;
  return {
    success: true,
    batch: {
      // Give retries a stable idempotency key even for legacy callers that did
      // not send client_request_id. The generated message is the same write
      // attempt.
      client_request_id: payload.client_request_id || `pdkt-${randomUUID()}`,
      sender_name: config.identity.name,
      sender_email: config.identity.email,
      subject: inboundMessage.subject,
      snippet: inboundMessage.body.substring(0, 100),
      scenario_snapshot: scenario,
      config_snapshot: config,
      inbound_email: inboundMessage,
      simulationSubject: payload.simulationSubject ?? { type: "self" },
    },
  };
}

export type MailboxRecipient = {
  requestKey: string;
  participantId: string;
  snapshot: SimulationSubjectSnapshot;
};

const SAVE_CONCURRENCY = 10;

/**
 * One AI email copied to several participants, one mailbox item each. A copy
 * that could not be saved is reported, never hidden behind the others.
 */
export async function createMailboxSessionForParticipants(
  supabaseClient: SupabaseClient,
  payload: MailboxSessionPayload,
  recipients: MailboxRecipient[],
  userId: string,
): Promise<
  | {
      success: true;
      created: { recipient: MailboxRecipient; id: string }[];
      failed: MailboxRecipient[];
    }
  | GenerationFailure
> {
  const generated = await generateMailboxBatch(payload, userId);
  if (!generated.success) return generated;
  // Upload attachments once; every copy then stores the same links.
  const batch = {
    ...generated.batch,
    ...(await externalizeScenarioAttachments(
      {
        scenario_snapshot: generated.batch.scenario_snapshot,
        config_snapshot: generated.batch.config_snapshot,
        inbound_email: generated.batch.inbound_email,
      },
      supabaseAdmin,
    )),
  };

  const created: { recipient: MailboxRecipient; id: string }[] = [];
  const failed: MailboxRecipient[] = [];
  for (let i = 0; i < recipients.length; i += SAVE_CONCURRENCY) {
    const chunk = recipients.slice(i, i + SAVE_CONCURRENCY);
    const results = await Promise.allSettled(
      chunk.map((recipient) =>
        createMailboxItem(
          supabaseClient,
          {
            ...batch,
            client_request_id: recipient.requestKey,
            simulationSubject: {
              type: "participant",
              participantId: recipient.participantId,
            },
            simulationSubjectSnapshot: recipient.snapshot,
          },
          userId,
        ),
      ),
    );
    results.forEach((result, index) => {
      const recipient = chunk[index]!;
      if (result.status === "fulfilled")
        created.push({ recipient, id: result.value });
      else {
        console.error("[PDKT] Saving a copied email failed:", result.reason);
        failed.push(recipient);
      }
    });
  }
  return { success: true, created, failed };
}

type MailboxSaveFailure = {
  success: false;
  message?: EmailMessage;
  error: string;
  status?: number;
  code?: string;
  retryDraft?: ReturnType<typeof createPdktMailboxRetryDraft>;
};

export async function createMailboxSession(
  supabaseClient: SupabaseClient,
  payload: MailboxSessionPayload,
  userId: string,
): Promise<
  | {
      success: true;
      data: string;
      message: EmailMessage;
      retryDraft?: undefined;
    }
  | MailboxSaveFailure
> {
  const generated = await generateMailboxBatch(payload, userId);
  if (!generated.success) return generated;
  const { batch } = generated;
  const inboundMessage = batch.inbound_email;

  try {
    const mailboxId = await createMailboxItem(
      supabaseClient,
      {
        ...batch,
        simulationSubjectSnapshot: payload.simulationSubjectSnapshot,
      },
      userId,
    );

    return {
      success: true,
      data: mailboxId,
      message: inboundMessage,
    };
  } catch (error: unknown) {
    // The generated message is intentionally returned with an encrypted,
    // actor-bound retry draft. A transient save failure must not rerun AI.
    let retryDraft: ReturnType<typeof createPdktMailboxRetryDraft> | undefined;
    if (payload.simulationSubjectSnapshot) {
      retryDraft = createPdktMailboxRetryDraft({
        actorId: userId,
        batch,
        simulationSubjectSnapshot: payload.simulationSubjectSnapshot,
      });
    }

    const status =
      error &&
      typeof error === "object" &&
      "status" in error &&
      typeof (error as { status?: unknown }).status === "number"
        ? (error as { status: number }).status
        : 503;
    const code =
      status === 403
        ? "FORBIDDEN"
        : status === 404
          ? "NOT_FOUND"
          : status === 409
            ? "CONFLICT"
            : "MAILBOX_SAVE_FAILED";

    return {
      success: false,
      message: inboundMessage,
      error:
        error instanceof Error && error.message
          ? error.message
          : "Gagal menyimpan email ke mailbox.",
      status,
      code,
      ...(retryDraft ? { retryDraft } : {}),
    };
  }
}
