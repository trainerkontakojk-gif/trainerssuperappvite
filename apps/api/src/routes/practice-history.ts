import { can } from "@trainers/types";
import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { AuthVariables } from "../middleware/auth";
import { createAdminClient } from "../lib/supabase";
import { requireCapability } from "../middleware/role";
import {
  getMonitoringReviewDetail,
  MonitoringReviewNotFoundError,
} from "../services/monitoring-review-service";

const moduleParam = z.enum(["ketik", "pdkt", "telefun"]);
const params = z.object({ module: moduleParam });
const query = z.object({
  q: z.string().trim().max(120).optional(),
  status: z
    .enum(["not_started", "pending", "processing", "failed", "completed"])
    .optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
const pageSize = 25;
const columns =
  "id,scenario_title,occurred_at,actor_name,actor_role,subject_name,score,review_status";
const notFound = {
  success: false as const,
  error: { code: "NOT_FOUND", message: "Sesi tidak ditemukan." },
};
const readError = {
  success: false as const,
  error: {
    code: "HISTORY_LOAD_FAILED",
    message: "Gagal memuat riwayat latihan.",
  },
};

export const practiceHistory = new Hono<{ Variables: AuthVariables }>()
  .use(
    "*",
    requireCapability("practice.history.staff.read"),
    async (c, next) => {
      c.header("Cache-Control", "private, no-store");
      await next();
    },
  )
  .get(
    "/history/:module",
    zValidator("param", params),
    zValidator("query", query),
    async (c) => {
      const { page, q, status } = c.req.valid("query");
      const offset = (page - 1) * pageSize;
      let rows = createAdminClient()
        .from("practice_staff_history")
        .select(columns, { count: "exact" })
        .eq("module", c.req.valid("param").module)
        .order("occurred_at", { ascending: false, nullsFirst: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (status) rows = rows.eq("review_status", status);
      if (q)
        rows = rows.ilike("search_text", `%${q.replace(/[\\%_]/g, "\\$&")}%`);
      const { data, count, error } = await rows;
      if (error) return c.json(readError, 500);
      return c.json({
        success: true as const,
        data: { items: data, total: count ?? 0, page, pageSize },
      });
    },
  )
  .get(
    "/history/:module/:id",
    zValidator("param", params.extend({ id: z.uuid() })),
    async (c) => {
      const { module, id } = c.req.valid("param");
      const { data, error } = await createAdminClient()
        .from("practice_staff_history")
        .select("legacy,user_id")
        .eq("module", module)
        .eq("id", id)
        .maybeSingle();
      if (error) return c.json(readError, 500);
      if (!data) return c.json(notFound, 404);
      try {
        const review = await getMonitoringReviewDetail({
          module,
          historyId: id,
          canSignTelefunRecording: can(
            c.get("profile").role,
            "telefun.recording.read",
          ),
          allowLegacyTelefun: data.legacy === true,
          staffOwnerId: data.user_id,
        });
        return c.json({ success: true as const, data: review });
      } catch (error) {
        if (error instanceof MonitoringReviewNotFoundError)
          return c.json(notFound, 404);
        return c.json(readError, 500);
      }
    },
  );
