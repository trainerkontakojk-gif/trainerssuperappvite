import { ScopeUnavailableError } from "../../services/access/scope";
import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import type { z } from "zod";
import { User } from "@supabase/supabase-js";
import { requireCapability } from "../../middleware/role";
import { createUserClient, supabaseAdmin } from "../../lib/supabase";
import {
  getAccessibleSidakFilters,
  resolveFolderFiltersByIds,
} from "../../services/sidak/access-scope";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { loadPeriodTeams } from "../../services/sidak/period-teams";
import { validationDetails } from "../../lib/user-facing-error";
import { getSidakHeatmap, getSidakHeatmapTimeProfile, type HeatmapScope } from "../../services/sidak/heatmap-service";
import { normalizeRole, sidakHeatmapQuerySchema, sidakHeatmapTimeProfileQuerySchema } from "@trainers/types";

type Variables = { user: User; profile: any; token: string };

type HeatmapEnv = { Variables: Variables };
type HeatmapFilters = z.infer<typeof sidakHeatmapTimeProfileQuerySchema>;
type HeatmapServiceArgs = Parameters<typeof getSidakHeatmapTimeProfile>[0];

/**
 * Heatmap ketidaksesuaian. Mode `qa` hanya memilih kolom tanggal, bukan akses role
 * `qa`. Leader dibaca lewat service-role PLUS filter scope: jangan pernah
 * bergantung pada RLS untuk leader.
 * Detail: docs/catatan-teknis/sidak.md#heatmap-siapa-melihat-apa
 */
const agentRead = requireCapability("sidak.agent.read");
function heatmapValidation(
  result: { success: true } | { success: false; error: Pick<z.ZodError, "issues"> },
  c: Context,
) {
  if (!result.success) {
    return c.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Parameter heatmap tidak valid",
          details: validationDetails(result.error),
        },
      },
      400,
    );
  }
}

async function readHeatmap<T>(
  c: Context<HeatmapEnv>,
  filters: HeatmapFilters,
  loadData: (args: HeatmapServiceArgs) => Promise<T>,
) {
  const {
    year,
    service_type,
    count_by,
    agent_id,
    folder_ids,
    start_month,
    end_month,
  } = filters;
  const token = c.get("token");
  const user = c.get("user");
  const profile = c.get("profile");
  if (!token || !user) {
    return c.json(
      {
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Sesi tidak valid. Silakan masuk kembali.",
        },
      },
      401,
    );
  }

  try {
    // `null` untuk admin/trainer (tanpa batas), objek scope untuk leader.
    const filterScope = await getAccessibleSidakFilters(
      user.id,
      profile?.role ?? "",
    );

    // Leader tidak boleh meminta agent di luar scope-nya; agent hanya boleh
    // heatmap per-agent untuk dirinya sendiri (detail agen), bukan agregat.
    const agentWithoutOwnId =
      normalizeRole(profile?.role) === "agent" && !agent_id;
    if (
      agentWithoutOwnId ||
      (agent_id && filterScope && !filterScope.agentIds.includes(agent_id))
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

    // Leader yang terkunci ke layanan tertentu tidak boleh meminta layanan lain.
    if (
      filterScope?.serviceTypeLocked &&
      service_type &&
      !filterScope.allowedServices.includes(service_type)
    ) {
      return c.json(
        {
          success: false,
          error: {
            code: "FORBIDDEN",
            message: "Anda tidak memiliki akses ke layanan ini.",
          },
        },
        403,
      );
    }

    let scope: HeatmapScope | undefined = filterScope
      ? {
          agentIds: filterScope.agentIds,
          serviceTypes:
            filterScope.allowedServices.length > 0
              ? filterScope.allowedServices
              : null,
        }
      : undefined;

    // Admin/trainer lewat JWT (RLS). Leader lewat service-role + scope app-side.
    const supabase = filterScope ? supabaseAdmin : createUserClient(token);

    if (folder_ids) {
      const { filterNames } = await resolveFolderFiltersByIds(folder_ids);
      const teams = await loadPeriodTeams();
      const names = new Set(filterNames);
      type Member = { id: string; batch_name: string | null };
      const readMembers = (column: "batch_name" | "id", values: string[]) =>
        values.length === 0
          ? []
          : fetchAllPages<Member>({
              build: ({ from, to }) =>
                supabase
                  .from("profiler_peserta")
                  .select("id, batch_name")
                  .in(column, values)
                  .order("id", { ascending: true })
                  .range(from, to),
            });
      const members = (
        await Promise.all([
          readMembers("batch_name", filterNames),
          readMembers("id", [...new Set(teams.formerMembers(filterNames))]),
        ])
      ).flat();
      const memberById = new Map(members.map((member) => [member.id, member]));
      const allowedIds = filterScope ? new Set(filterScope.agentIds) : null;
      scope = {
        // Everyone who was in the team at some point; `inTeam` then keeps the
        // findings of the periods they were actually in it.
        agentIds: [...memberById.keys()].filter((id) => !allowedIds || allowedIds.has(id)),
        inTeam: (pesertaId, periodId) => {
          const member = memberById.get(pesertaId);
          return (
            member !== undefined &&
            names.has(teams.inPeriod(member, periodId).batch_name ?? "")
          );
        },
        serviceTypes: scope?.serviceTypes ?? null,
      };
    }

    const data = await loadData({
      supabase,
      year,
      startMonth: start_month,
      endMonth: end_month,
      serviceType: service_type,
      countBy: count_by,
      agentId: agent_id,
      scope,
    });
    return c.json({ success: true, data });
  } catch (error) {
    if (error instanceof ScopeUnavailableError) throw error;
    // Kegagalan query TIDAK boleh berubah jadi heatmap kosong yang terlihat
    // seperti "tidak ada temuan".
    return c.json(
      {
        success: false,
        error: {
          code: "HEATMAP_ERROR",
          message: "Gagal memuat data heatmap. Coba lagi sebentar.",
        },
      },
      500,
    );
  }
}

export const sidakHeatmap = new Hono<HeatmapEnv>()
  .get("/heatmap", agentRead,
    zValidator("query", sidakHeatmapQuerySchema, heatmapValidation),
    (c) => {
      const filters = c.req.valid("query");
      return readHeatmap(c, filters, (args) => getSidakHeatmap({ ...args, mode: filters.mode }));
    },
  )
  .get("/heatmap/time-profile", agentRead,
    zValidator("query", sidakHeatmapTimeProfileQuerySchema, heatmapValidation),
    (c) => readHeatmap(c, c.req.valid("query"), getSidakHeatmapTimeProfile),
  );
