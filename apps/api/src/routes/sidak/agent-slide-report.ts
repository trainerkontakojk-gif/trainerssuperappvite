import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { User } from "@supabase/supabase-js";
import {
  normalizeRole,
  sidakAgentSlideReportQuerySchema,
} from "@trainers/types";
import { publicErrorMessage } from "../../lib/user-facing-error";
import { requireCapability } from "../../middleware/role";
import {
  ScopeUnavailableError,
  isPesertaInScope,
  pesertaScopeFromIds,
} from "../../services/access/scope";
import { signProfilerPhotoUrls } from "../../services/profiler-photo-storage";
import { getAccessibleSidakFilters } from "../../services/sidak/access-scope";
import {
  AgentSlideReportError,
  getSidakAgentSlideReport,
} from "../../services/sidak/agent-slide-report";

type Variables = { user: User; profile: { role?: string } };

export const sidakAgentSlideReport = new Hono<{ Variables: Variables }>().get(
  "/agents/:id/slide-report",
  requireCapability("sidak.agent.read"),
  zValidator("query", sidakAgentSlideReportQuerySchema, (result, c) => {
    if (!result.success) {
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Konteks laporan slide tidak valid.",
          },
        },
        400,
      );
    }
  }),
  async (c) => {
    const role = c.get("profile")?.role ?? "";
    const filterScope = await getAccessibleSidakFilters(c.get("user").id, role);
    const id = c.req.param("id");
    if (
      !isPesertaInScope(pesertaScopeFromIds(filterScope?.agentIds ?? null), id)
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Anda tidak memiliki akses ke data agent ini.",
          },
        },
        403,
      );
    }

    // Detail and quickview allow a linked agent to see aggregate benchmarks.
    const self = normalizeRole(role) === "agent";
    try {
      const data = await getSidakAgentSlideReport(id, c.req.valid("query"), {
        filterScope: self ? null : filterScope,
        accessibleAgentIds: self ? null : (filterScope?.agentIds ?? null),
      });
      c.header("Cache-Control", "private, no-store");
      const [photoUrl] = await signProfilerPhotoUrls([data.photoUrl]);
      return c.json({ success: true, data: { ...data, photoUrl: photoUrl ?? null } });
    } catch (error) {
      if (error instanceof ScopeUnavailableError) throw error;
      if (error instanceof AgentSlideReportError) {
        const code = {
          400: "VALIDATION_ERROR",
          403: "FORBIDDEN",
          404: "NOT_FOUND",
        }[error.status];
        return c.json(
          {
            success: false,
            error: {
              code,
              message: publicErrorMessage(
                error,
                "Laporan slide belum dapat dibuat. Coba lagi.",
              ),
            },
          },
          error.status,
        );
      }
      return c.json(
        {
          success: false,
          error: {
            code: "SERVER_ERROR",
            message: "Laporan slide belum dapat dibuat. Coba lagi.",
          },
        },
        500,
      );
    }
  },
);
