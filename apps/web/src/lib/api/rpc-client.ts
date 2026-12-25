import { hc } from "hono/client";
import { fetchOrNetworkError } from "./network-error";
import type { ClientResponse } from "hono/client";
import type { AppType, GuestLiveRoomsRoute, HealthRouteType, LiveRoomsRoute, PracticeHistoryRoute, SidakAgentSlideReportRoute, SidakHeatmapRoute, SidakManagementReportRoute, SimulationAssignmentsRoute } from "@trainers/api/types";
import type {
  AccessGroupItemRow,
  AccountUsageSummary,
  AiModelPolicyAuditEntry,
  AiModelPolicyItem,
  AiThinkingLevel,
  AiThinkingPolicyAuditListResponse,
  AiThinkingPolicyListResponse,
  BulkUserResponse,
  PesertaSuggestion,
  AccessGroupRow,
  ApiResponse,
  JadwalShiftingMonthResponse,
  JadwalShiftingResponse,
  MonitoringHistoryStatusFilter,
  MonitoringReviewByModule,
  MonitoringSessionPage,
  PracticeLimitsOverview,
  PracticeModule,
  SidakScoringPolicy,
  SidakSessionSelection,
  SidakSimulationDetail,
  SidakSimulationModule,
  SidakSimulationPage,
  TelefunLivePolicy,
} from "@trainers/types";

export type {
  MonitoringHistoryEntry,
  MonitoringSessionPage,
  MonitoringSessionRow,
  KetikMonitoringReview,
  PdktMonitoringReview,
  TelefunMonitoringReview,
} from "@trainers/types";

type RpcResponse<T> = ClientResponse<ApiResponse<T>, number, "json">;
type MonitoringModule = "ketik" | "pdkt" | "telefun";

export type {
  SidakSimulationDetail,
  SidakSimulationModule,
  SidakSimulationPage,
  SidakSimulationSummary,
} from "@trainers/types";

export type SimulationSubjectOption = {
  id: string;
  nama: string;
  tim: string;
  batch_name: string;
};

type ProfilerSubjectClient = {
  peserta: {
    options: {
      $get(args: {
        query: { search: string };
        signal?: AbortSignal;
      }): Promise<RpcResponse<SimulationSubjectOption[]>>;
    };
  };
};

export type { MonitoringReviewByModule } from "@trainers/types";

export type UsageAggregation = {
  user_id: string;
  user_name: string | null;
  user_email: string | null;
  user_role: string | null;
  total_calls: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  total_cost_idr: number;
  simulation_cost_idr: number;
  review_cost_idr: number;
  other_cost_idr: number;
  models: Array<{
    model_id: string;
    module: string;
    action: string;
    action_category: "simulation" | "review" | "other";
    calls: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    cost_idr: number;
  }>;
};

export type PricingRates = {
  input_price_usd_per_million: number;
  output_price_usd_per_million: number;
  input_text_price_usd_per_million: number | null;
  cached_input_text_price_usd_per_million: number | null;
  input_audio_price_usd_per_million: number | null;
  cached_input_audio_price_usd_per_million: number | null;
  output_text_price_usd_per_million: number | null;
  output_audio_price_usd_per_million: number | null;
};

export type PricingEntry = PricingRates & {
  model_id: string;
  model_name: string;
  provider: string;
  pricing_mode: "simple" | "realtime";
  /** Read-only rate kept in code (image models only). */
  image_output_price_usd_per_million?: number | null;
  /** When the price shown took effect (ISO); null = unknown. */
  effective_since?: string | null;
  /** Earliest scheduled price not yet in effect. */
  next_price?: (PricingRates & { id: string; effective_from: string }) | null;
  /** Old model kept for history; prices cannot be edited. */
  historical?: boolean;
  editable?: boolean;
};

type AdminClient = {
  users: {
    $get(): Promise<RpcResponse<import("@trainers/types").ManagedUser[]>>;
    ":id": {
      status: {
        $put(args: {
          param: { id: string };
          json: { status: "approved" | "pending" | "rejected" };
        }): Promise<RpcResponse<null>>;
      };
      role: {
        $put(args: {
          param: { id: string };
          json: { role: string };
        }): Promise<RpcResponse<null>>;
      };
      "reset-password": {
        $post(args: {
          param: { id: string };
        }): Promise<RpcResponse<{ email: string }>>;
      };
      peserta: {
        $put(args: {
          param: { id: string };
          json: { peserta_id: string };
        }): Promise<RpcResponse<null>>;
        $delete(args: { param: { id: string } }): Promise<RpcResponse<null>>;
      };
      approve: {
        $post(args: {
          param: { id: string };
          json: {
            role: string;
            peserta_id: string | null;
            active_until?: string | null;
          };
        }): Promise<RpcResponse<null>>;
      };
      "active-until": {
        $put(args: {
          param: { id: string };
          json: { active_until: string | null };
        }): Promise<RpcResponse<null>>;
      };
      "pdkt-monitor": {
        $put(args: {
          param: { id: string };
          json: { enabled: boolean };
        }): Promise<RpcResponse<null>>;
      };
      "practice-limits": {
        ":module": {
          $put(args: {
            param: { id: string; module: PracticeModule };
            json: {
              daily_limit: number | null;
              ends_on: string | null;
              note: string | null;
            };
          }): Promise<RpcResponse<null>>;
          $delete(args: {
            param: { id: string; module: PracticeModule };
          }): Promise<RpcResponse<null>>;
        };
      };
      $delete(args: { param: { id: string } }): Promise<RpcResponse<null>>;
    };
    "bulk-peserta-suggestions": {
      $post(args: {
        json: { user_ids: string[] };
      }): Promise<RpcResponse<PesertaSuggestion[]>>;
    };
    "bulk-approve": {
      $post(args: {
        json: {
          user_ids: string[];
          role: string;
          active_until: string | null;
          links: { user_id: string; peserta_id: string }[];
        };
      }): Promise<RpcResponse<BulkUserResponse>>;
    };
    "bulk-suspend": {
      $post(args: {
        json: { user_ids: string[] };
      }): Promise<RpcResponse<BulkUserResponse>>;
    };
    "bulk-active-until": {
      $post(args: {
        json: { user_ids: string[]; active_until: string | null };
      }): Promise<RpcResponse<BulkUserResponse>>;
    };
    "bulk-practice-limit": {
      $post(args: {
        json: {
          user_ids: string[];
          module: PracticeModule;
          limit: {
            daily_limit: number | null;
            ends_on: string | null;
            note: string | null;
          } | null;
        };
      }): Promise<RpcResponse<BulkUserResponse>>;
    };
  };
  "practice-limits": {
    $get(): Promise<RpcResponse<PracticeLimitsOverview>>;
    rules: {
      $put(args: {
        json: {
          rules: Array<{
            module: PracticeModule;
            role: "agent" | "leader";
            daily_limit: number | null;
          }>;
        };
      }): Promise<RpcResponse<null>>;
    };
  };
  "access-groups": {
    $post(args: {
      json: { name: string; description?: string };
    }): Promise<RpcResponse<AccessGroupRow>>;
    ":id": {
      $put(args: {
        param: { id: string };
        json: {
          name?: string;
          description?: string;
          is_active?: boolean;
        };
      }): Promise<RpcResponse<null>>;
      items: {
        $post(args: {
          param: { id: string };
          json: {
            fieldName: AccessGroupItemRow["field_name"];
            fieldValue: string;
          };
        }): Promise<RpcResponse<AccessGroupItemRow>>;
      };
    };
    items: {
      ":itemId": {
        $delete(args: {
          param: { itemId: string };
        }): Promise<RpcResponse<null>>;
      };
    };
  };
  "leader-requests": {
    ":id": {
      approve: {
        $post(args: {
          param: { id: string };
          json: { accessGroupIds: string[] };
        }): Promise<RpcResponse<null>>;
      };
      reject: {
        $post(args: {
          param: { id: string };
          json: { note?: string };
        }): Promise<RpcResponse<null>>;
      };
      revoke: {
        $post(args: {
          param: { id: string };
          json: { note?: string };
        }): Promise<RpcResponse<null>>;
      };
      groups: {
        $put(args: {
          param: { id: string };
          json: { accessGroupIds: string[] };
        }): Promise<RpcResponse<null>>;
      };
    };
  };
  "activity-logs": {
    ":id": {
      $delete(args: { param: { id: string } }): Promise<RpcResponse<null>>;
    };
  };
};

type AiClient = {
  "monitoring/history": {
    $get(args: {
      query: {
        module?: MonitoringModule;
        status?: MonitoringHistoryStatusFilter;
        from?: string;
        to?: string;
        q?: string;
        page?: string;
      };
    }): Promise<RpcResponse<MonitoringSessionPage>>;
  };
  "monitoring/history/:module/:id/review": {
    $get<M extends MonitoringModule>(args: {
      param: { module: M; id: string };
    }): Promise<RpcResponse<MonitoringReviewByModule[M]>>;
  };
  "monitoring/history/:module/:id": {
    $delete(args: {
      param: { module: MonitoringModule; id: string };
    }): Promise<RpcResponse<null>>;
  };
  "monitoring/aggregation": {
    $get(args: {
      query: { year: string; month: string; module?: string; user_id?: string };
    }): Promise<RpcResponse<UsageAggregation[]>>;
  };
  "monitoring/account-usage": {
    $get(args: {
      query: { days?: string };
    }): Promise<RpcResponse<AccountUsageSummary>>;
  };
  "monitoring/pricing": {
    $get(): Promise<RpcResponse<PricingEntry[]>>;
    $put(args: {
      json: Pick<
        PricingEntry,
        | "model_id"
        | "input_price_usd_per_million"
        | "output_price_usd_per_million"
      > &
        Partial<
          Pick<
            PricingEntry,
            | "input_text_price_usd_per_million"
            | "cached_input_text_price_usd_per_million"
            | "input_audio_price_usd_per_million"
            | "cached_input_audio_price_usd_per_million"
            | "output_text_price_usd_per_million"
            | "output_audio_price_usd_per_million"
          >
        > & {
          /** YYYY-MM-DD: schedule from 00.00 WIB that day instead of now. */
          effective_from?: string;
        };
    }): Promise<RpcResponse<null>>;
  };
  "monitoring/pricing/schedule/:id": {
    $delete(args: { param: { id: string } }): Promise<RpcResponse<null>>;
  };
  "monitoring/models": {
    $get(): Promise<RpcResponse<{ items: AiModelPolicyItem[] }>>;
  };
  "monitoring/models/:task": {
    $put(args: {
      param: { task: string };
      json: { modelId: string };
    }): Promise<RpcResponse<null>>;
    $delete(args: {
      param: { task: string };
    }): Promise<RpcResponse<null>>;
  };
  "monitoring/models/audit": {
    $get(): Promise<RpcResponse<{ items: AiModelPolicyAuditEntry[] }>>;
  };
  "monitoring/telefun-live-policy": {
    $get(): Promise<RpcResponse<TelefunLivePolicy>>;
    $put(args: {
      json: { contextCompressionEnabled: boolean };
    }): Promise<RpcResponse<TelefunLivePolicy>>;
  };
  "monitoring/thinking": {
    $get(): Promise<RpcResponse<AiThinkingPolicyListResponse>>;
  };
  "monitoring/thinking/audit": {
    $get(): Promise<RpcResponse<AiThinkingPolicyAuditListResponse>>;
  };
  "monitoring/thinking/:scope": {
    $put(args: {
      param: { scope: string };
      json: { thinkingLevel: AiThinkingLevel | null };
    }): Promise<RpcResponse<null>>;
    $delete(args: { param: { scope: string } }): Promise<RpcResponse<null>>;
  };
  "monitoring/billing": {
    $get(): Promise<RpcResponse<{ usd_to_idr_rate: number }>>;
    $post(args: {
      json: { usd_to_idr_rate: number };
    }): Promise<RpcResponse<null>>;
  };
  usage: {
    summary: {
      $get(args: { query: { module: string } }): Promise<RpcResponse<unknown>>;
    };
  };
};

type SidakClient = {
  /** Cara SIDAK memilih 5 sesi terburuk per agen (global). */
  "scoring-policy": {
    $get(): Promise<RpcResponse<SidakScoringPolicy>>;
    $put(args: {
      json: { sessionSelection: SidakSessionSelection };
    }): Promise<RpcResponse<SidakScoringPolicy>>;
  };
  /**
   * Read-only jadwal shifting dari WFM Dash Pro.
   *
   * Typed eksplisit (bukan `any`) supaya allowlist field di
   * `JadwalShiftingResponse` benar-benar ditegakkan di sisi web: field yang
   * tidak ada di tipe ini tidak bisa dibacanya, bukan sekadar tidak dipakai.
   */
  "jadwal-shifting": {
    $get(args?: {
      query?: { date?: string };
      signal?: AbortSignal;
    }): Promise<RpcResponse<JadwalShiftingResponse>>;
  };
  /**
   * Kalender satu bulan penuh (maksimal 31 hari per permintaan).
   * Kontraknya terpisah dari jalur harian supaya field bulanan yang lebih
   * ramping tidak bisa tercampur dengan `JadwalShiftingResponse`.
   */
  "jadwal-shifting/month": {
    $get(args?: {
      query?: { month?: string };
      signal?: AbortSignal;
    }): Promise<RpcResponse<JadwalShiftingMonthResponse>>;
  };
  "agents/:id/simulations": {
    $get(args: {
      param: { id: string };
      query: {
        module: "all" | SidakSimulationModule;
        cursor?: string;
      };
      signal?: AbortSignal;
    }): Promise<RpcResponse<SidakSimulationPage>>;
  };
  "agents/:id/simulations/:module/:historyId": {
    $get(args: {
      param: {
        id: string;
        module: SidakSimulationModule;
        historyId: string;
      };
      signal?: AbortSignal;
    }): Promise<RpcResponse<SidakSimulationDetail>>;
  };
};

/**
 * Base URL for the Hono RPC client.
 *
 * The Hono server is mounted with `basePath("/api")`, and routes
 * are under `/v1/*`.  The `hc` client uses this value as the prefix
 * and appends route paths (e.g. `/v1/me`) automatically.
 *
 * In dev, Vite proxies `/api` → target API server (see vite.config.ts).
 * In production, same-origin `/api` works via the Hono server's basePath.
 *
 * If `VITE_API_URL` is set (e.g. `https://api.example.com/api/v1`),
 * the trailing `/v1` is stripped so the HC client's base matches the
 * Hono `basePath("/api")`.
 */
const resolveBaseUrl = (): string => {
  const raw = import.meta.env.VITE_API_URL || "/api/v1";
  // Strip trailing /v1 if present — the Hono client adds it back
  // via the route definitions (e.g. `/v1/me`).
  return raw.replace(/\/v1\/?$/, "") || "/api";
};

const HC_BASE_URL = resolveBaseUrl();

/**
 * Custom fetch for the Hono RPC client.
 *
 * Preserves the same auth/error semantics as `fetchApi` in `useApi.ts`:
 * - Adds `Authorization: Bearer *** from localStorage
 * - Adds `X-Requested-With: XMLHttpRequest`
 * - 401 → clears session + redirects to `/`
 * - HTML content-type → throws descriptive misconfiguration error
 * - Re-throws envelope-level errors so consumers get a consistent reject
 */
export async function rpcFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const token = localStorage.getItem("auth_token");

  const headers = new Headers(init?.headers);

  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  headers.set("X-Requested-With", "XMLHttpRequest");

  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const res = await fetchOrNetworkError(input, { ...init, headers });

  // 401 → session expired
  if (res.status === 401) {
    localStorage.removeItem("auth_token");
    localStorage.removeItem("auth_profile");
    localStorage.removeItem("trainers_login_time");
    localStorage.removeItem("trainers_last_activity");
    window.location.href = "/";
    throw new Error("Sesi telah berakhir. Silakan login kembali.");
  }

  // HTML → SPA fallback / misconfigured API URL
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/html")) {
    throw new Error(
      "API tidak tersedia. Pastikan HC_BASE_URL sudah benar dan ALLOWED_ORIGINS mencakup URL aplikasi ini.",
    );
  }

  return res;
}

/**
 * Typed RPC client backed by `hc<AppType>`.
 *
 * Usage:
 * ```ts
 * import { rpcClient } from "@/lib/api/rpc-client";
 *
 * const res = await rpcClient.v1.me.$get();
 * // res.json() → { success: true, data: ... } or { success: false, error: ... }
 * ```
 *
 * All requests flow through `rpcFetch` automatically: auth headers,
 * 401 redirect, and HTML-fallback detection work identically to the
 * old `fetchApi` / `getApi` / `postApi` / etc. helpers.
 *
 * NOTE: For deeply-nested route groups (KETIK, PDKT, Telefun), use
 * the per-module clients (e.g. `ketikClient`) to avoid TypeScript
 * type-depth limits.
 */
const clientOptions = { fetch: rpcFetch as typeof fetch };

export const practiceHistoryClient = hc<PracticeHistoryRoute>(
  `${HC_BASE_URL}/v1/practice`,
  clientOptions,
);

export const simulationAssignmentsClient = hc<SimulationAssignmentsRoute>(
  `${HC_BASE_URL}/v1/simulation-assignments`,
  clientOptions,
);

export const liveRoomsClient = hc<LiveRoomsRoute>(
  `${HC_BASE_URL}/v1/live-rooms`,
  clientOptions,
);

export const guestLiveRoomsClient = hc<GuestLiveRoomsRoute>(
  `${HC_BASE_URL}/public/live-rooms`,
  clientOptions,
);

export const rpcClient = hc<AppType>(HC_BASE_URL, clientOptions);

/**
 * Per-module typed clients for deeply-nested route groups.
 * These bypass the full AppType depth limit by scoping types to a single module.
 */
// Module route schemas are not preserved by the current unchained server
// router declarations, so these facades remain untyped until those routers
// are converted to chained Hono definitions.
export const ketikClient = (rpcClient as any).v1.ketik;
export const pdktClient = (rpcClient as any).v1.pdkt;
export const telefunClient = (rpcClient as any).v1.telefun;
export const sidakClient = (rpcClient as any).v1.sidak as SidakClient &
  Record<string, any>;
export const sidakAgentSlideReportClient = hc<SidakAgentSlideReportRoute>(
  `${HC_BASE_URL}/v1/sidak`,
  clientOptions,
);
export const sidakHeatmapClient = hc<SidakHeatmapRoute>(`${HC_BASE_URL}/v1/sidak`, clientOptions);
export const sidakManagementReportClient = hc<SidakManagementReportRoute>(
  `${HC_BASE_URL}/v1/sidak`,
  clientOptions,
);
export const aiClient = (rpcClient as any).v1.ai as unknown as AiClient;
export const adminClient = (rpcClient as any).v1
  .admin as unknown as AdminClient;
export const profilerClient = (rpcClient as any).v1.profiler;
export const profilerSubjectClient = profilerClient as ProfilerSubjectClient;
export const healthClient = hc<HealthRouteType>(HC_BASE_URL, clientOptions);
// Router `home` dideklarasikan berantai, jadi skemanya tetap bertipe.
export const homeClient = rpcClient.v1.home;
