import { randomUUID } from "node:crypto";
import { Hono } from "hono";
import { z } from "zod";
import { zValidator } from "@hono/zod-validator";
import {
  pdktMailboxBatchPromptSchema,
  pdktMailboxReplyPromptSchema,
  evaluatePromptSchema,
  pdktMailboxBulkDeleteSchema,
} from "@trainers/types";
import * as pdktService from "../../services/pdkt-service";
import { requireCapability } from "../../middleware/role";
import { requirePracticeOpen } from "../../middleware/practice";
import { SimulationSubjectError } from "../../services/simulation-subject-service";
import {
  PDKT_MAILBOX_RETRY_TOKEN_MAX_LENGTH,
  PdktMailboxRetryError,
  verifyPdktMailboxRetryToken,
} from "../../services/pdkt/mailbox-retry";
import { aiRateLimitMiddleware } from "../../middleware/rateLimit";
import {
  PracticeQuotaError,
  consumePracticeQuota,
  ensurePdktReplyCounted,
  refundPracticeQuota,
} from "../../services/practice-quota";
import {
  Variables,
  getMailboxParticipantId,
  getUserClient,
  jsonAiError,
  jsonNotFound,
  jsonServerError,
  resolveRequestSimulationSubject,
} from "./route-utils";
import { publicErrorMessage } from "../../lib/user-facing-error";

const pdktMailboxBatchRequestSchema = z.union([
  pdktMailboxBatchPromptSchema,
  z.object({
    mailboxDraftToken: z
      .string()
      .min(1)
      .max(PDKT_MAILBOX_RETRY_TOKEN_MAX_LENGTH),
  }),
]);

const mailbox = new Hono<{ Variables: Variables }>();

// Limit 0 closes the shared mailbox: no reading, no answering (option A in
// plans/markdown/pdkt-simulation-access.md). RLS enforces the same rule.
const requirePdktOpen = requirePracticeOpen("pdkt");

mailbox.get(
  "/",
  requireCapability("pdkt.mailbox.read"),
  requirePdktOpen,
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const userClient = getUserClient(c);
    const participantId = getMailboxParticipantId(c);

    try {
      const data = await pdktService.fetchMailboxItems(
        userClient,
        { id: user.id, role: profile.role },
        participantId,
      );
      return c.json({ success: true, data });
    } catch (error: unknown) {
      return jsonServerError(c, error);
    }
  },
);

// Registered before "/:id". Without a participant nothing is locked.
mailbox.get(
  "/locked",
  requireCapability("pdkt.mailbox.read"),
  requirePdktOpen,
  async (c) => {
    const participantId = getMailboxParticipantId(c);
    try {
      const data = participantId
        ? await pdktService.fetchLockedMailboxItems(
            getUserClient(c),
            participantId,
          )
        : [];
      return c.json({ success: true, data });
    } catch (error: unknown) {
      return jsonServerError(c, error);
    }
  },
);

mailbox.get(
  "/:id",
  requireCapability("pdkt.mailbox.read"),
  requirePdktOpen,
  async (c) => {
    const id = c.req.param("id");
    const user = c.get("user");
    const profile = c.get("profile");
    const userClient = getUserClient(c);
    const participantId = getMailboxParticipantId(c);

    try {
      // Detail rows keep inline attachments; the list stays text-only so
      // opening the session does not download every attachment up front.
      const data = await pdktService.fetchMailboxItemById(
        userClient,
        { id: user.id, role: profile.role },
        id,
        participantId,
      );

      if (!data) {
        return jsonNotFound(c, "Email tidak ditemukan.");
      }

      return c.json({ success: true, data });
    } catch (error: unknown) {
      return jsonServerError(c, error);
    }
  },
);

mailbox.post(
  "/batch",
  requireCapability("pdkt.mailbox.create"),
  zValidator("json", pdktMailboxBatchRequestSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const userClient = getUserClient(c);

    try {
      if ("mailboxDraftToken" in body) {
        const draft = verifyPdktMailboxRetryToken(
          body.mailboxDraftToken,
          user.id,
        );
        const data = await pdktService.createMailboxItem(
          userClient,
          {
            ...draft.batch,
            simulationSubjectSnapshot: draft.simulationSubjectSnapshot,
          },
          user.id,
        );
        return c.json({ success: true, data });
      }

      const simulationSubject = await resolveRequestSimulationSubject(
        c,
        body.simulationSubject,
      );
      // Saving an email the browser wrote itself counts as a new email.
      const requestKey = body.client_request_id || `pdkt-${randomUUID()}`;
      const counted = await consumePracticeQuota(user.id, "pdkt", requestKey);
      try {
        const data = await pdktService.createMailboxItem(
          userClient,
          {
            ...body,
            client_request_id: requestKey,
            simulationSubjectSnapshot: simulationSubject,
          },
          user.id,
        );
        return c.json({ success: true, data });
      } catch (error: unknown) {
        if (counted) await refundPracticeQuota(user.id, "pdkt", requestKey);
        throw error;
      }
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
      if (error instanceof PdktMailboxRetryError) {
        return jsonServerError(c, error);
      }
      console.error("[PDKT /mailbox/batch] Raw error:", error);
      return jsonServerError(c, error);
    }
  },
);

mailbox.delete("/:id", requireCapability("pdkt.mailbox.delete"), async (c) => {
  const id = c.req.param("id");
  const user = c.get("user");
  const profile = c.get("profile");
  const userClient = getUserClient(c);

  try {
    await pdktService.softDeleteMailboxItem(userClient, id, {
      id: user.id,
      role: profile.role,
    });
    return c.json({ success: true, message: "Mailbox item deleted." });
  } catch (error: unknown) {
    return jsonServerError(c, error);
  }
});

mailbox.post(
  "/batch-delete",
  requireCapability("pdkt.mailbox.delete"),
  zValidator("json", pdktMailboxBulkDeleteSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const profile = c.get("profile");
    const userClient = getUserClient(c);

    try {
      const result = await pdktService.bulkSoftDeleteMailboxItems(
        userClient,
        body.ids,
        {
          id: user.id,
          role: profile.role,
        },
      );
      return c.json({ success: true, data: result });
    } catch (error: unknown) {
      return jsonServerError(c, error);
    }
  },
);

mailbox.post(
  "/reply",
  requireCapability("pdkt.mailbox.reply"),
  requirePdktOpen,
  zValidator("json", pdktMailboxReplyPromptSchema),
  async (c) => {
    const body = c.req.valid("json");
    const userClient = getUserClient(c);

    try {
      const simulationSubject = await resolveRequestSimulationSubject(
        c,
        body.simulationSubject,
      );
      if (simulationSubject.participantId)
        await pdktService.assertMailboxItemForParticipant(
          userClient,
          body.mailboxId,
          simulationSubject.participantId,
        );
      await ensurePdktReplyCounted(c.get("user").id, body.mailboxId);
      const reply = await pdktService.submitMailboxReplyWithOutcome(
        userClient,
        { ...body, simulationSubjectSnapshot: simulationSubject },
      );
      const historyId = reply.historyId;

      // Only the database row-lock winner receives created=true, so a retry
      // never starts evaluation a second time or shifts usage ownership.
      if (reply.created) {
        const evalPromise = pdktService.processPdktEvaluation(
          historyId,
          c.get("user").id,
        );
        try {
          if (c.executionCtx?.waitUntil) {
            c.executionCtx.waitUntil(evalPromise);
          } else {
            evalPromise.catch((err) =>
              console.error("[PDKT Async Eval Error]", err),
            );
          }
        } catch (_execCtxErr) {
          // No ExecutionContext (e.g. app.request() in tests) — silently ignore
          evalPromise.catch((err) =>
            console.error("[PDKT Async Eval Error]", err),
          );
        }
      }

      return c.json({ success: true, data: { historyId } });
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
      console.error("[PDKT /mailbox/reply] Raw error:", error);
      return jsonServerError(c, error);
    }
  },
);

// This endpoint was in pdkt.ts as /evaluate, but it's related to mailbox/agent responses
mailbox.post(
  "/evaluate",
  requireCapability("pdkt.evaluate"),
  aiRateLimitMiddleware,
  zValidator("json", evaluatePromptSchema),
  async (c) => {
    const body = c.req.valid("json");
    const user = c.get("user");
    const userId = user?.id;

    const result = await pdktService.evaluateAgentResponse(
      body.config,
      body.emails,
      { module: "pdkt", action: "evaluate_agent_response" },
      userId,
    );

    if (!result.success) {
      console.error(
        "[PDKT /mailbox/evaluate] Evaluation failed:",
        result.error,
      );
      return jsonAiError(
        c,
        "AI belum bisa menelaah balasan ini. Coba lagi beberapa saat lagi.",
      );
    }

    return c.json({
      success: true,
      data: {
        score: result.score,
        feedback: result.feedback,
        typos: result.typos,
        clarityIssues: result.clarityIssues,
        contentGaps: result.contentGaps,
        scoreBreakdown: result.scoreBreakdown,
        edu: result.edu,
        expectedAnswerAlignment: result.expectedAnswerAlignment,
      },
    });
  },
);

export { mailbox };
