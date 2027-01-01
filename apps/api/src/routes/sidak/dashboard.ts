import {
  isPesertaInScope,
  pesertaScopeFromIds,
} from "../../services/access/scope";
import { ScopeUnavailableError } from "../../services/access/scope";
import { Hono } from "hono";
import { z } from "zod";
import { User } from "@supabase/supabase-js";
import { can, getSidakLatestSelectableMonth, getSidakOpenPeriod, normalizeRole, serviceTypeSchema } from "@trainers/types";
import { publicErrorMessage } from "../../lib/user-facing-error";
import { requireCapability } from "../../middleware/role";
import * as sidakService from "../../services/sidak-service";
import { listEfekTrainingForAgent } from "../../services/efek/training";
import { withProfilerPhotoUrl, withProfilerPhotoUrls } from "../../services/profiler-photo-storage";
import {
  getRankingData,
  RankingInputError,
} from "../../services/sidak-ranking-service";

type Variables = { user: User; profile: any };

const sidakDashboard = new Hono<{ Variables: Variables }>();

const agentQuickviewQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  service_type: serviceTypeSchema,
});

async function resolveSidakFilterScope(
  c: any,
): Promise<sidakService.SidakFilterScope | null> {
  const user = c.get("user");
  const profile = c.get("profile");
  return sidakService.getAccessibleSidakFilters(user.id, profile?.role ?? "");
}

/** Agents are scoped to their own linked participant by `getAccessibleAgentIds`. */
function isSelfAgent(role: string | undefined): boolean {
  return normalizeRole(role) === "agent";
}

// ── Agents ─────────────────────────────────────────────
sidakDashboard.get("/agents", requireCapability("sidak.read"), async (c) => {
  const user = c.get("user");
  const profile = c.get("profile");
  const current = getSidakOpenPeriod();
  const yearQuery = c.req.query("year");
  const monthQuery = c.req.query("month");
  const year = yearQuery ? parseInt(yearQuery, 10) : current.year;
  const month = monthQuery === "latest" ? monthQuery : Number(monthQuery);
  const maxMonth = getSidakLatestSelectableMonth(year);
  if (
    monthQuery !== undefined &&
    ((yearQuery !== undefined && !/^\d{4}$/.test(yearQuery)) ||
      (month !== "latest" &&
        (!/^(?:[1-9]|1[0-2])$/.test(monthQuery) || month > maxMonth)))
  ) {
    return c.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Periode daftar agen tidak valid.",
        },
      },
      400,
    );
  }
  const showAll = c.req.query("show_all") === "true";
  const [accessibleIds, filterScope] = await Promise.all([
    sidakService.getAccessibleAgentIds(user.id, profile?.role ?? ""),
    resolveSidakFilterScope(c),
  ]);
  const directoryArgs = [
    year,
    accessibleIds ?? undefined,
    showAll,
    filterScope?.allowedServices ?? undefined,
  ] as const;
  const result =
    monthQuery === undefined
      ? await sidakService.getAgentDirectorySummary(...directoryArgs)
      : await sidakService.getAgentDirectorySummary(...directoryArgs, month);
  c.header("Cache-Control", "private, no-store");
  return c.json({
    success: true,
    data: { ...result, agents: await withProfilerPhotoUrls(result.agents) },
  });
});

sidakDashboard.get(
  "/agents/:id/quickview",
  requireCapability("sidak.agent.read"),
  async (c) => {
    const parsed = agentQuickviewQuerySchema.safeParse(c.req.query());
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error: {
            code: "VALIDATION_ERROR",
            message: "Konteks quickview agent tidak valid.",
          },
        },
        400,
      );
    }

    const user = c.get("user");
    const profile = c.get("profile");
    const agentId = c.req.param("id");
    const accessibleAgentIds = await sidakService.getAccessibleAgentIds(
      user.id,
      profile?.role ?? "",
    );
    if (!isPesertaInScope(pesertaScopeFromIds(accessibleAgentIds), agentId)) {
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

    // An agent reached this point only for their own ID. Rank against the
    // real team (only position/total/folder label leave the server).
    const self = isSelfAgent(profile?.role);
    const filterScope = self ? null : await resolveSidakFilterScope(c);
    try {
      const data = await sidakService.getSidakAgentQuickview({
        agentId,
        year: parsed.data.year,
        requestedServiceType: parsed.data.service_type,
        accessibleAgentIds: self ? null : accessibleAgentIds,
        filterScope,
      });
      // EFEK training is a TNA view: admin/trainer only, and never blocks SIDAK.
      if (can(profile?.role, "tna.read")) {
        const training = await listEfekTrainingForAgent(agentId).catch(
          () => null,
        );
        if (training) data.efekTraining = training;
      }
      return c.json({ success: true, data });
    } catch (error) {
      if (error instanceof ScopeUnavailableError) throw error;
      console.error("[sidak] agent quickview failed", error);
      const message = publicErrorMessage(
        error,
        "Quickview agent tidak tersedia.",
      );
      return c.json(
        {
          success: false,
          error: { code: "NOT_FOUND", message },
        },
        404,
      );
    }
  },
);

sidakDashboard.get(
  "/agents/:id",
  requireCapability("sidak.agent.read"),
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const id = c.req.param("id");
    const year = c.req.query("year")
      ? parseInt(c.req.query("year")!)
      : undefined;
    const serviceType = c.req.query("service_type") || undefined;
    const startMonth = c.req.query("startMonth")
      ? parseInt(c.req.query("startMonth")!)
      : undefined;
    const endMonth = c.req.query("endMonth")
      ? parseInt(c.req.query("endMonth")!)
      : undefined;
    const accessibleIds = await sidakService.getAccessibleAgentIds(
      user.id,
      profile?.role ?? "",
    );
    if (!isPesertaInScope(pesertaScopeFromIds(accessibleIds), id)) {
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
    const filterScope = await resolveSidakFilterScope(c);
    try {
      const detail = await sidakService.getAgentDetail(
        id,
        year,
        serviceType,
        startMonth,
        endMonth,
        filterScope?.allowedServices ?? undefined,
        // Agent (own ID only, checked above): compare with the real team
        // cohorts; the comparison rows carry averages, never identities.
        isSelfAgent(profile?.role) ? null : accessibleIds,
      );
      c.header("Cache-Control", "private, no-store");
      return c.json({
        success: true,
        data: { ...detail, peserta: await withProfilerPhotoUrl(detail.peserta) },
      });
    } catch (e: any) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[sidak] agent detail failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "NOT_FOUND",
            message: publicErrorMessage(e, "Data agent tidak ditemukan."),
          },
        },
        404,
      );
    }
  },
);

// ── Dashboard ──────────────────────────────────────────
sidakDashboard.get(
  "/dashboard",
  requireCapability("sidak.dashboard.read"),
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const period_ids = c.req.query("period_ids")?.split(",");
    const service_type = c.req.query("service_type");
    const folder_ids = c.req.query("folder_ids")?.split(",");
    const year = c.req.query("year")
      ? parseInt(c.req.query("year")!)
      : undefined;
    const startMonth = c.req.query("startMonth")
      ? parseInt(c.req.query("startMonth")!)
      : undefined;
    const endMonth = c.req.query("endMonth")
      ? parseInt(c.req.query("endMonth")!)
      : undefined;
    const showArchived = c.req.query("show_archived") === "true";

    const [accessibleIds, filterScope] = await Promise.all([
      sidakService.getAccessibleAgentIds(user.id, profile?.role ?? ""),
      resolveSidakFilterScope(c),
    ]);
    const effectiveServiceType = sidakService.resolveScopedServiceType(
      service_type,
      filterScope,
    );

    const data = await sidakService.getDashboardData({
      period_ids,
      service_type: effectiveServiceType,
      folder_ids,
      year,
      startMonth,
      endMonth,
      agent_ids: accessibleIds ?? undefined,
      showArchived,
      allowedServiceTypes: filterScope?.allowedServices ?? undefined,
    });
    // The Tim menu is built from `folders`, so it must list the same teams
    // whichever team is selected. getDashboardData answers a team-filtered
    // request with only the selected team, and the web loads the default team
    // on the first visit, so other teams went missing from the menu.
    if (folder_ids && folder_ids.length > 0) {
      data.folders = await sidakService.getFolderOptions({
        period_ids,
        year,
        startMonth,
        endMonth,
      });
    }
    return c.json({ success: true, data });
  },
);

sidakDashboard.post(
  "/dashboard/refresh-summary",
  requireCapability("sidak.summary.refresh"),
  async (c) => {
    const body = await c.req.json();
    const parsed = z
      .object({
        periodId: z.string().uuid(),
        serviceType: z.string().optional(),
      })
      .safeParse(body);
    if (!parsed.success)
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    try {
      const result = await sidakService.refreshDashboardSummary(
        parsed.data.periodId,
        parsed.data.serviceType,
      );
      return c.json({ success: true, data: result });
    } catch (e: any) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[sidak] refresh dashboard summary failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "REFRESH_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal memperbarui ringkasan dashboard. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

sidakDashboard.post(
  "/dashboard/forecast",
  requireCapability("sidak.forecast.generate"),
  async (c) => {
    const user = c.get("user");
    const body = await c.req.json();

    const parsed = z
      .object({
        filters: z.object({
          year: z.number().optional(),
          periodIds: z.array(z.string().uuid()).optional(),
          serviceType: z.string().optional(),
          folderIds: z.array(z.string().uuid()).optional(),
          batchNames: z.array(z.string()).optional(),
          startMonth: z.number().int().min(1).max(12).optional(),
          endMonth: z.number().int().min(1).max(12).optional(),
        }),
        horizonMonths: z.number().min(1).max(6).optional(),
        forceRefresh: z.boolean().optional(),
        cacheOnly: z.boolean().optional(),
      })
      .safeParse(body);

    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    }

    const scope = await resolveForecastScope(c, parsed.data.filters.serviceType);
    if (!scope) return forecastScopeForbidden(c);

    try {
      const result = await sidakService.generateSidakTrendForecast({
        ...parsed.data,
        forceRefresh: parsed.data.forceRefresh ?? false,
        cacheOnly: parsed.data.cacheOnly ?? false,
        filters: { ...parsed.data.filters, ...scope },
        userId: user.id,
      });
      return c.json({ success: true, data: result });
    } catch (e: any) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[sidak] trend forecast failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "FORECAST_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal memproses prediksi tren. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

sidakDashboard.post(
  "/dashboard/forecast/refresh-all",
  requireCapability("sidak.forecast.generate"),
  async (c) => {
    const user = c.get("user");
    const parsed = z
      .object({
        filters: z.object({
          year: z.number().int().min(2000).max(2100).optional(),
          serviceType: z.string().optional(),
          folderIds: z.array(z.string().uuid()).optional(),
          startMonth: z.number().int().min(1).max(12).optional(),
          endMonth: z.number().int().min(1).max(12).optional(),
        }),
        horizonMonths: z.number().int().min(1).max(6).optional(),
      })
      .safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    }

    const scope = await resolveForecastScope(c, parsed.data.filters.serviceType);
    if (!scope) return forecastScopeForbidden(c);
    const serviceType = serviceTypeSchema.safeParse(scope.serviceType);
    if (!serviceType.success) {
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Layanan tidak valid" },
        },
        400,
      );
    }

    try {
      const result = await sidakService.refreshSidakForecastTargets({
        filters: {
          ...parsed.data.filters,
          ...scope,
          serviceType: serviceType.data,
        },
        horizonMonths: parsed.data.horizonMonths,
        userId: user.id,
      });
      return c.json({ success: true, data: result });
    } catch (e: any) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[sidak] forecast refresh-all failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "FORECAST_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal memperbarui prediksi. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

/**
 * The caller's forecast scope: service resolved against their allowed
 * services, plus the agent and service limits that key their snapshots.
 * `null` when the caller has no SIDAK agent scope at all.
 */
async function resolveForecastScope(c: any, requestedService?: string) {
  const user = c.get("user");
  const profile = c.get("profile");
  const [accessibleIds, filterScope] = await Promise.all([
    sidakService.getAccessibleAgentIds(user.id, profile?.role ?? ""),
    resolveSidakFilterScope(c),
  ]);
  if (accessibleIds && accessibleIds.length === 0) return null;
  return {
    serviceType: sidakService.resolveScopedServiceType(
      requestedService,
      filterScope,
    ),
    agentIds: accessibleIds ?? undefined,
    allowedServiceTypes: filterScope?.allowedServices ?? undefined,
  };
}

function forecastScopeForbidden(c: any) {
  return c.json(
    {
      success: false,
      error: {
        code: "FORBIDDEN",
        message: "Anda belum memiliki scope agent SIDAK.",
      },
    },
    403,
  );
}

sidakDashboard.get(
  "/dashboard/available-years",
  requireCapability("sidak.read"),
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const accessibleIds = profile
      ? await sidakService.getAccessibleAgentIds(user.id, profile?.role ?? "")
      : null;
    try {
      const years = await sidakService.getAvailableYears(
        accessibleIds ?? undefined,
      );
      return c.json({ success: true, data: years });
    } catch (error: any) {
      if (error instanceof ScopeUnavailableError) throw error;
      console.error("[sidak] available years failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "SERVER_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal memuat daftar tahun. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

sidakDashboard.get(
  "/dashboard/trend",
  requireCapability("sidak.read"),
  async (c) => {
    const user = c.get("user");
    const profile = c.get("profile");
    const yearQuery = c.req.query("year");
    const startMonthQuery = c.req.query("startMonth");
    const endMonthQuery = c.req.query("endMonth");
    const service_type = c.req.query("service_type");
    const accessibleIds = profile
      ? await sidakService.getAccessibleAgentIds(user.id, profile?.role ?? "")
      : null;

    try {
      if (yearQuery) {
        const year = parseInt(yearQuery);
        const startMonth = startMonthQuery ? parseInt(startMonthQuery) : 1;
        const endMonth = endMonthQuery ? parseInt(endMonthQuery) : 12;
        const trend = await sidakService.getServiceTrendForDashboardByRange(
          year,
          startMonth,
          endMonth,
          accessibleIds ?? undefined,
          service_type,
        );
        return c.json({ success: true, data: trend });
      } else {
        const trendAll = await sidakService.getServiceTrendForDashboard(
          "all",
          accessibleIds ?? undefined,
          service_type,
        );
        const trendMap = {
          "3m": sidakService.sliceTrendData(trendAll, 3),
          "6m": sidakService.sliceTrendData(trendAll, 6),
          all: trendAll,
        };
        return c.json({ success: true, data: { trendMap } });
      }
    } catch (error: any) {
      if (error instanceof ScopeUnavailableError) throw error;
      console.error("[sidak] dashboard trend failed", error);
      return c.json(
        {
          success: false,
          error: {
            code: "SERVER_ERROR",
            message: publicErrorMessage(
              error,
              "Gagal memuat tren dashboard. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        500,
      );
    }
  },
);

// ── Service Weights ────────────────────────────────────
sidakDashboard.get(
  "/service-weights",
  requireCapability("sidak.config.read"),
  async (c) => {
    const weights = await sidakService.getServiceWeights();
    return c.json({ success: true, data: weights });
  },
);

sidakDashboard.put(
  "/service-weights/:serviceType",
  requireCapability("sidak.write"),
  async (c) => {
    const serviceType = c.req.param("serviceType");
    const body = await c.req.json();
    const parsed = z
      .object({
        critical_weight: z.number().min(0).max(1).optional(),
        non_critical_weight: z.number().min(0).max(1).optional(),
        scoring_mode: z.enum(["weighted", "flat", "no_category"]).optional(),
      })
      .safeParse(body);
    if (!parsed.success) {
      return c.json(
        {
          success: false,
          error: { code: "VALIDATION_ERROR", message: "Data tidak valid" },
        },
        400,
      );
    }
    try {
      const result = await sidakService.updateServiceWeight(
        serviceType,
        parsed.data,
      );
      return c.json({ success: true, data: result });
    } catch (e: any) {
      if (e instanceof ScopeUnavailableError) throw e;
      console.error("[sidak] update service weight failed", e);
      return c.json(
        {
          success: false,
          error: {
            code: "UPDATE_ERROR",
            message: publicErrorMessage(
              e,
              "Gagal memperbarui bobot layanan. Coba lagi beberapa saat lagi.",
            ),
          },
        },
        400,
      );
    }
  },
);

// ── Ranking ──────────────────────────────────────────────
sidakDashboard.get("/ranking", requireCapability("sidak.read"), async (c) => {
  const user = c.get("user");
  const profile = c.get("profile");
  const period = c.req.query("period") || "ytd";
  const service_type = c.req.query("service_type") || "call";
  const year = c.req.query("year")
    ? parseInt(c.req.query("year")!)
    : getSidakOpenPeriod().year;
  const folder = c.req.query("folder") || "ALL";
  const startMonth = c.req.query("startMonth")
    ? Number(c.req.query("startMonth"))
    : undefined;
  const endMonth = c.req.query("endMonth")
    ? Number(c.req.query("endMonth"))
    : undefined;

  const accessibleIds = await sidakService.getAccessibleAgentIds(
    user.id,
    profile?.role ?? "",
  );
  if (accessibleIds && accessibleIds.length === 0) {
    return c.json(
      {
        success: false,
        error: {
          code: "FORBIDDEN",
          message: "Anda belum memiliki scope agent SIDAK yang disetujui.",
        },
      },
      403,
    );
  }

  const filterScope = await resolveSidakFilterScope(c);

  try {
    const data = await getRankingData({
      period,
      service_type,
      year,
      startMonth,
      endMonth,
      folder,
      accessibleIds,
      filterScope,
    });

    return c.json({
      success: true,
      data: { ...data, rankings: await withProfilerPhotoUrls(data.rankings) },
    });
  } catch (e: any) {
    if (e instanceof ScopeUnavailableError) throw e;
    if (e instanceof RankingInputError) {
      return c.json(
        {
          success: false,
          error: {
            code: "INVALID_INPUT",
            message: publicErrorMessage(e, "Parameter peringkat tidak valid."),
          },
        },
        400,
      );
    }
    console.error("[sidak] ranking failed", e);
    return c.json(
      {
        success: false,
        error: {
          code: "SERVER_ERROR",
          message: publicErrorMessage(
            e,
            "Gagal memuat peringkat agent. Coba lagi beberapa saat lagi.",
          ),
        },
      },
      500,
    );
  }
});

export { sidakDashboard };
