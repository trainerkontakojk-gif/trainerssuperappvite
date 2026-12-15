import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import {
  SIDAK_SESSION_SELECTION_LABELS,
  sidakSessionSelectionSchema,
} from "@trainers/types";
import { publicErrorMessage } from "../../lib/user-facing-error";
import { requireCapability } from "../../middleware/role";
import { logActivity } from "../../services/activity-log-service";
import {
  readSidakScoringPolicy,
  setSidakScoringPolicy,
} from "../../services/sidak/scoring-policy";

type Variables = { user: User; profile: unknown };

/** Pengaturan cara SIDAK memilih 5 sesi terburuk (Pengaturan SIDAK). */
const sidakScoringPolicy = new Hono<{ Variables: Variables }>();

sidakScoringPolicy.get(
  "/scoring-policy",
  requireCapability("sidak.config.read"),
  async (c) => {
    try {
      return c.json({ success: true, data: await readSidakScoringPolicy() });
    } catch (error) {
      console.error("[sidak] read scoring policy failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "INTERNAL_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal memuat pengaturan pemilihan sesi. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

sidakScoringPolicy.put(
  "/scoring-policy",
  requireCapability("sidak.config.manage"),
  zValidator(
    "json",
    z.object({ sessionSelection: sidakSessionSelectionSchema }).strict(),
    (result, c) => {
      if (!result.success) {
        return c.json(
          {
            success: false,
            error: {
              code: "VALIDATION_ERROR",
              message: "Pilihan pemilihan sesi tidak dikenal.",
            },
          },
          400,
        );
      }
    },
  ),
  async (c) => {
    const user = c.get("user");
    const { sessionSelection } = c.req.valid("json");
    try {
      const data = await setSidakScoringPolicy(sessionSelection, user.id);
      await logActivity({
        user_id: user.id,
        user_name: user.email ?? "",
        action: `Mengubah pemilihan 5 sesi terburuk SIDAK: ${SIDAK_SESSION_SELECTION_LABELS[sessionSelection]}`,
        module: "SIDAK",
        type: "update",
      });
      return c.json({ success: true, data });
    } catch (error) {
      console.error("[sidak] set scoring policy failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "INTERNAL_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal menyimpan pengaturan pemilihan sesi. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

export { sidakScoringPolicy };
