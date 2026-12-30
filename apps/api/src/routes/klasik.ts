import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import {
  assignKlasikPackageSchema,
  can,
  createKlasikWalkinSchema,
  klasikSubmissionSchema,
  klasikCaseInputSchema,
  klasikPackageInputSchema,
  previewKlasikCaseSchema,
  reviewKlasikDecisionSchema,
  setKlasikCaseActiveSchema,
  updateKlasikCaseSchema,
  updateKlasikPackageSchema,
  removeAssignmentsSchema,
  uploadKlasikDocumentSchema,
  verifyKlasikWalkinSchema,
} from "@trainers/types";
import { getActor, requireCapability } from "../middleware/role";
import {
  UserFacingError,
  publicErrorMessage,
  validationMessage,
} from "../lib/user-facing-error";
import * as assignments from "../services/klasik/assignments";
import { SimulationAssignmentError } from "../services/simulation-assignments";
import * as rooms from "../services/klasik/rooms";
import { uploadDocument } from "../services/klasik/documents";
import { KlasikError } from "../services/klasik/errors";
import { history, report, session, submit } from "../services/klasik/sessions";
import * as walkins from "../services/klasik/walkins";
import { reviewDecision } from "../services/klasik/review";
import {
  createCase,
  createPackage,
  deleteCase,
  deletePackage,
  getCaseAtVersion,
  getSettings,
  listApplications,
  listPackageOptions,
  previewApplication,
  setCaseActive,
  updateCase,
  updatePackage,
} from "../services/klasik/store";

type Variables = { user: User; profile: unknown };

/** Run a handler body; a failure becomes a message a trainer can act on. */
async function respond<T>(
  c: Context,
  action: "LOAD" | "SAVE",
  run: () => Promise<T>,
) {
  try {
    return c.json({ success: true as const, data: await run() });
  } catch (error) {
    if (!(error instanceof UserFacingError))
      console.error("[klasik] failed", action, error);
    const known =
      error instanceof KlasikError || error instanceof SimulationAssignmentError
        ? error
        : null;
    return c.json(
      {
        success: false as const,
        error: {
          code: known?.code ?? `KLASIK_${action}_FAILED`,
          message: publicErrorMessage(
            error,
            action === "LOAD"
              ? "Data KLASIK belum bisa dimuat. Coba lagi."
              : "Perubahan belum tersimpan. Coba lagi.",
          ),
        },
      },
      known?.status ?? 500,
    );
  }
}

const json = <T extends z.ZodType>(schema: T) =>
  zValidator("json", schema, (result, c) => {
    if (result.success) return;
    return c.json(
      {
        success: false as const,
        error: {
          code: "VALIDATION_ERROR",
          message: validationMessage(result.error, "Isian belum lengkap."),
        },
      },
      400,
    );
  });
const idParam = zValidator("param", z.object({ id: z.uuid() }));
const canManage = requireCapability("klasik.settings.manage");
const canPractise = requireCapability("klasik.landing");
const walkinViewer = (c: Context): walkins.WalkinViewer => {
  const { id, role } = getActor(c);
  return { id, manages: can(role, "klasik.settings.manage") };
};

/** plans/markdown/klasik-pengaturan.md */
export const klasik = new Hono<{ Variables: Variables }>()
  .get("/rooms", canManage, (c) =>
    respond(c, "LOAD", () => rooms.currentRoom(getActor(c).id)),
  )
  .post(
    "/rooms",
    canManage,
    json(z.strictObject({ packageId: z.uuid() })),
    (c) =>
      respond(c, "SAVE", () =>
        rooms.createRoom(getActor(c).id, c.req.valid("json").packageId),
      ),
  )
  .get("/rooms/:id", canManage, idParam, (c) =>
    respond(c, "LOAD", () =>
      rooms.monitor(getActor(c).id, c.req.valid("param").id),
    ),
  )
  .post("/rooms/:id/end", canManage, idParam, (c) =>
    respond(c, "SAVE", () =>
      rooms.endRoom(getActor(c).id, c.req.valid("param").id),
    ),
  )
  .post("/rooms/:id/join", canPractise, idParam, (c) =>
    respond(c, "SAVE", () =>
      rooms.joinRoom(getActor(c).id, c.req.valid("param").id),
    ),
  )
  .get("/sessions/:id/room", canPractise, idParam, (c) =>
    respond(c, "LOAD", () =>
      rooms.roomStatus(getActor(c).id, c.req.valid("param").id),
    ),
  )
  .get("/sessions", canPractise, (c) =>
    respond(c, "LOAD", () => history(getActor(c).id)),
  )
  .get("/sessions/:id/report", canManage, idParam, (c) =>
    respond(c, "LOAD", () => report(getActor(c).id, c.req.valid("param").id)),
  )
  .get("/sessions/:id", canPractise, idParam, (c) =>
    respond(c, "LOAD", () => session(getActor(c).id, c.req.valid("param").id)),
  )
  .post(
    "/sessions/:id",
    canPractise,
    idParam,
    json(klasikSubmissionSchema),
    (c) =>
      respond(c, "SAVE", () =>
        submit(getActor(c).id, c.req.valid("param").id, c.req.valid("json")),
      ),
  )
  .get(
    "/practice-package",
    canPractise,
    zValidator("query", z.object({ participantId: z.uuid().optional() })),
    (c) =>
      respond(c, "LOAD", () =>
        assignments.practicePackage(
          getActor(c),
          c.req.valid("query").participantId ?? null,
        ),
      ),
  )
  .get("/assignments", canManage, (c) =>
    respond(c, "LOAD", assignments.listAssignments),
  )
  .put("/assignments", canManage, json(assignKlasikPackageSchema), (c) =>
    respond(c, "SAVE", async () => {
      await assignments.assignPackage(getActor(c).id, c.req.valid("json"));
      return null;
    }),
  )
  .post("/assignments/remove", canManage, json(removeAssignmentsSchema), (c) =>
    respond(c, "SAVE", async () => {
      await assignments.removeAssignments(c.req.valid("json").participantIds);
      return null;
    }),
  )
  .get(
    "/walkins",
    canPractise,
    zValidator(
      "query",
      z.object({ before: z.iso.datetime({ offset: true }).optional() }),
    ),
    (c) =>
      respond(c, "LOAD", () =>
        walkins.listWalkins(walkinViewer(c), c.req.valid("query").before),
      ),
  )
  .get("/walkins/:id", canPractise, idParam, (c) =>
    respond(c, "LOAD", () =>
      walkins.getWalkin(walkinViewer(c), c.req.valid("param").id),
    ),
  )
  .post(
    "/walkins/:id",
    canPractise,
    idParam,
    json(createKlasikWalkinSchema),
    (c) =>
      respond(c, "SAVE", () =>
        walkins.createWalkin(
          getActor(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
      ),
  )
  .post(
    "/walkins/:id/verification",
    canPractise,
    idParam,
    json(verifyKlasikWalkinSchema),
    (c) =>
      respond(c, "SAVE", () =>
        walkins.verifyWalkin(
          getActor(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        ),
      ),
  )
  .delete("/walkins/:id", canManage, idParam, (c) =>
    respond(c, "SAVE", async () => {
      await walkins.deleteWalkin(c.req.valid("param").id);
      return null;
    }),
  )
  .get("/settings", canManage, (c) => respond(c, "LOAD", getSettings))
  .post("/documents", canManage, json(uploadKlasikDocumentSchema), (c) =>
    respond(c, "SAVE", () => uploadDocument(c.req.valid("json").dataUrl)),
  )
  .post("/cases", canManage, json(klasikCaseInputSchema), (c) =>
    respond(c, "SAVE", () => createCase(c.req.valid("json"), getActor(c).id)),
  )
  .post("/cases/preview", canManage, json(previewKlasikCaseSchema), (c) =>
    respond(c, "LOAD", () => {
      const { number, input } = c.req.valid("json");
      return previewApplication(number, input);
    }),
  )
  .put("/cases/:id", canManage, idParam, json(updateKlasikCaseSchema), (c) =>
    respond(c, "SAVE", () => {
      const { version, input } = c.req.valid("json");
      return updateCase(
        c.req.valid("param").id,
        version,
        input,
        getActor(c).id,
      );
    }),
  )
  .put(
    "/cases/:id/active",
    canManage,
    idParam,
    json(setKlasikCaseActiveSchema),
    (c) =>
      respond(c, "SAVE", () =>
        setCaseActive(
          c.req.valid("param").id,
          c.req.valid("json").isActive,
          getActor(c).id,
        ),
      ),
  )
  .delete("/cases/:id", canManage, idParam, (c) =>
    respond(c, "SAVE", async () => {
      await deleteCase(c.req.valid("param").id);
      return null;
    }),
  )
  .post(
    "/cases/:id/review",
    canPractise,
    idParam,
    json(reviewKlasikDecisionSchema),
    (c) =>
      respond(c, "LOAD", async () => {
        const { version, ...attempt } = c.req.valid("json");
        await rooms.requireDiscussionOpen(
          getActor(c).id,
          c.req.valid("param").id,
        );
        const item = await getCaseAtVersion(c.req.valid("param").id, version);
        return reviewDecision(item, attempt);
      }),
  )
  .get("/packages", canPractise, (c) => respond(c, "LOAD", listPackageOptions))
  .post("/packages", canManage, json(klasikPackageInputSchema), (c) =>
    respond(c, "SAVE", () =>
      createPackage(c.req.valid("json"), getActor(c).id),
    ),
  )
  .put(
    "/packages/:id",
    canManage,
    idParam,
    json(updateKlasikPackageSchema),
    (c) =>
      respond(c, "SAVE", () => {
        const { version, input } = c.req.valid("json");
        return updatePackage(
          c.req.valid("param").id,
          version,
          input,
          getActor(c).id,
        );
      }),
  )
  .delete("/packages/:id", canManage, idParam, (c) =>
    respond(c, "SAVE", async () => {
      await deletePackage(c.req.valid("param").id);
      return null;
    }),
  )
  .get("/packages/:id/applications", canPractise, idParam, (c) =>
    respond(c, "LOAD", () => listApplications(c.req.valid("param").id)),
  );
