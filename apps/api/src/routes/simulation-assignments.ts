import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import {
  ASSIGNABLE_MODULES,
  assignKetikScenariosSchema,
  assignTelefunScenariosSchema,
  removeAssignmentsSchema,
} from "@trainers/types";
import { getActor, requireCapability } from "../middleware/role";
import { publicErrorMessage } from "../lib/user-facing-error";
import {
  assignKetikScenarios,
  assignTelefunScenarios,
  getAssignedTelefunConfiguration,
  hasSimulationAssignment,
  listAssignableParticipants,
  listSimulationAssignments,
  removeSimulationAssignments,
  resolveAssignedParticipantId,
  SimulationAssignmentError,
} from "../services/simulation-assignments";

type Variables = { user: User; profile: unknown };

function failure(
  c: Context<{ Variables: Variables }>,
  error: unknown,
  action: "LOAD" | "SAVE",
) {
  const known = error instanceof SimulationAssignmentError ? error : null;
  if (!known) console.error("[simulation-assignments] failed", action, error);
  return c.json(
    {
      success: false,
      error: {
        code: known?.code ?? `ASSIGNMENT_${action}_FAILED`,
        message: publicErrorMessage(
          error,
          action === "LOAD"
            ? "Penugasan belum bisa dimuat. Coba lagi."
            : "Penugasan belum tersimpan. Coba lagi.",
        ),
      },
    },
    known?.status ?? 500,
  );
}

const moduleParam = zValidator(
  "param",
  z.object({ module: z.enum(ASSIGNABLE_MODULES) }),
);
const participantQuery = zValidator(
  "query",
  z.object({ participantId: z.uuid().optional() }),
);
const canAssign = requireCapability("simulation.assignments.write");
const canRead = requireCapability("simulation.assignments.read");

/** plans/markdown/penugasan-peserta-resmi.md */
export const simulationAssignments = new Hono<{ Variables: Variables }>()
  .get("/participants", canAssign, async (c) => {
    try {
      return c.json({
        success: true,
        data: await listAssignableParticipants(),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  // The picker learns only that a scenario is ready, never which one.
  .get("/:module/status", canRead, moduleParam, participantQuery, async (c) => {
    try {
      const participantId = await resolveAssignedParticipantId(
        getActor(c),
        c.req.valid("query").participantId ?? null,
      );
      const { module } = c.req.valid("param");
      return c.json({
        success: true,
        data: {
          assigned: await hasSimulationAssignment(module, participantId),
        },
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  // Telefun builds its call in the browser, so it needs the configuration.
  .get("/telefun/configuration", canRead, participantQuery, async (c) => {
    try {
      const participantId = await resolveAssignedParticipantId(
        getActor(c),
        c.req.valid("query").participantId ?? null,
      );
      return c.json({
        success: true,
        data: await getAssignedTelefunConfiguration(participantId),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  .get("/:module", canAssign, moduleParam, async (c) => {
    try {
      const { module } = c.req.valid("param");
      return c.json({
        success: true,
        data: await listSimulationAssignments(module),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  .put(
    "/ketik",
    canAssign,
    zValidator("json", assignKetikScenariosSchema),
    async (c) => {
      try {
        await assignKetikScenarios(getActor(c), c.req.valid("json"));
        return c.json({ success: true, data: null });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  )
  .put(
    "/telefun",
    canAssign,
    zValidator("json", assignTelefunScenariosSchema),
    async (c) => {
      try {
        await assignTelefunScenarios(getActor(c), c.req.valid("json"));
        return c.json({ success: true, data: null });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  )
  .post(
    "/:module/remove",
    canAssign,
    moduleParam,
    zValidator("json", removeAssignmentsSchema),
    async (c) => {
      try {
        const { module } = c.req.valid("param");
        await removeSimulationAssignments(
          module,
          c.req.valid("json").participantIds,
        );
        return c.json({ success: true, data: null });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  );
