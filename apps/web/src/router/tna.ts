import { createRoute } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import {
  VALID_SERVICE_TYPES,
  type ServiceType,
  type TnaAgentCategory,
} from "@trainers/types";
import { rootRoute } from "./root";
import { requireCapability } from "./guards";

export interface TnaAgentsSearch {
  kategori?: TnaAgentCategory;
  layanan?: ServiceType;
  /** Opens the list of agents who joined and left coaching. */
  perubahan?: true;
}
const agentCategories: TnaAgentCategory[] = [
  "coaching",
  "pantau",
  "perbaiki",
  "pertahankan",
  "data_kurang",
];
const tnaRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna",
  component: lazy(() => import("../routes/tna/agents")),
  // Coaching and all services are the defaults and stay out of the URL.
  validateSearch: (search: Record<string, unknown>): TnaAgentsSearch => ({
    kategori: agentCategories.find((c) => c === search.kategori),
    layanan: VALID_SERVICE_TYPES.find((s) => s === search.layanan),
    perubahan:
      search.perubahan === true || search.perubahan === "true"
        ? true
        : undefined,
  }),
  beforeLoad: requireCapability("tna.read"),
});
const tnaAgentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/agen/$id",
  component: lazy(() => import("../routes/tna/agent-detail")),
  beforeLoad: requireCapability("tna.read"),
});
const tnaClassesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/kelas",
  component: lazy(() => import("../routes/tna/classes")),
  validateSearch: (search: Record<string, unknown>) => ({
    service: VALID_SERVICE_TYPES.includes(search.service as ServiceType)
      ? (search.service as ServiceType)
      : ("call" as ServiceType),
    period: typeof search.period === "string" ? search.period : "",
    compare: Math.min(6, Math.max(1, Number(search.compare) || 2)),
    all: search.all === true || search.all === "true",
  }),
  beforeLoad: requireCapability("tna.read"),
});
const tnaParameterRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/parameter",
  component: lazy(() => import("../routes/tna/parameter")),
  validateSearch: (search: Record<string, unknown>) => ({
    service: VALID_SERVICE_TYPES.includes(search.service as ServiceType)
      ? (search.service as ServiceType)
      : ("call" as ServiceType),
    period: typeof search.period === "string" ? search.period : "",
    indicator: typeof search.indicator === "string" ? search.indicator : "",
    compare: Math.min(6, Math.max(1, Number(search.compare) || 2)),
    ...(typeof search.previous_plan === "string" && search.previous_plan
      ? { previous_plan: search.previous_plan }
      : {}),
  }),
  beforeLoad: requireCapability("tna.read"),
});
const tnaNeedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/kebutuhan/$id",
  component: lazy(() => import("../routes/tna/need")),
  beforeLoad: requireCapability("tna.read"),
});
const tnaPlanRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/rencana/$id",
  component: lazy(() => import("../routes/tna/plan")),
  beforeLoad: requireCapability("tna.read"),
});
export type TnaResultsSearch = {
  group?: "gap_type" | "service";
  from?: string;
  to?: string;
};
const calendarDay = (value: unknown) =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? value
    : undefined;
const tnaResultsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/hasil",
  component: lazy(() => import("../routes/tna/results")),
  beforeLoad: requireCapability("tna.read"),
  // Program is the default grouping and stays out of the URL.
  validateSearch: (search: Record<string, unknown>): TnaResultsSearch => ({
    group:
      search.group === "gap_type" || search.group === "service"
        ? search.group
        : undefined,
    from: calendarDay(search.from),
    to: calendarDay(search.to),
  }),
});
export interface TnaCatalogSearch {
  ubah?: string;
}
const tnaCatalogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/katalog",
  component: lazy(() => import("../routes/tna/catalog")),
  beforeLoad: requireCapability("tna.read"),
  // `ubah` opens the program workspace: "baru" for a new program, or an id.
  validateSearch: (search: Record<string, unknown>): TnaCatalogSearch =>
    typeof search.ubah === "string" &&
    (search.ubah === "baru" ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        search.ubah,
      ))
      ? { ubah: search.ubah }
      : {},
});

const programSearch = (search: Record<string, unknown>) =>
  typeof search.program === "string" &&
  /^[a-z][a-z0-9_-]{1,31}$/.test(search.program)
    ? { program: search.program }
    : {};
export interface EfekSessionSearch {
  program?: string;
  /** Prefill a new session from this TNA plan. */
  plan?: string;
}
const efekSessionSearch = (
  search: Record<string, unknown>,
): EfekSessionSearch => ({
  ...programSearch(search),
  ...(typeof search.plan === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    search.plan,
  )
    ? { plan: search.plan }
    : {}),
});
export interface EfekReportSearch {
  /** JSON filter, kept verbatim so the backend can reject invalid input. */
  exclusions?: string;
  program?: string;
  window?: number;
  year?: number;
  tim?: string;
  session?: string;
  proper_input?: "include";
}
const efekReportSearch = (
  search: Record<string, unknown>,
): EfekReportSearch => {
  const out: EfekReportSearch = programSearch(search);
  if (typeof search.exclusions === "string") out.exclusions = search.exclusions;
  const window = Number(search.window);
  if (Number.isInteger(window) && window >= 1 && window <= 6)
    out.window = window;
  const year = Number(search.year);
  if (Number.isInteger(year) && year >= 2000 && year <= 2100) out.year = year;
  if (
    typeof search.tim === "string" &&
    search.tim.trim() &&
    search.tim.length <= 100
  )
    out.tim = search.tim;
  if (
    typeof search.session === "string" &&
    /^[0-9a-f-]{36}$/i.test(search.session)
  )
    out.session = search.session;
  if (search.proper_input === "include") out.proper_input = "include";
  return out;
};
const efekRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/efek",
  component: lazy(() => import("../routes/tna/efek")),
  // Exclusions belong to a program analysis with an explicit baseline, not
  // the cross-program overview.
  validateSearch: (search): EfekReportSearch => ({
    ...efekReportSearch(search),
    exclusions: undefined,
  }),
  beforeLoad: requireCapability("tna.read"),
});
const efekProgramRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/efek/program/$code",
  component: lazy(() => import("../routes/tna/efek-program")),
  validateSearch: efekReportSearch,
  beforeLoad: requireCapability("tna.read"),
});
const efekNewSessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/efek/sesi/baru",
  component: lazy(() => import("../routes/tna/efek-session")),
  validateSearch: efekSessionSearch,
  beforeLoad: requireCapability("tna.write"),
});
const efekSessionRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/efek/sesi/$id",
  component: lazy(() => import("../routes/tna/efek-session")),
  validateSearch: efekSessionSearch,
  beforeLoad: requireCapability("tna.write"),
});
const efekImportRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/tna/efek/impor",
  component: lazy(() => import("../routes/tna/efek-import")),
  beforeLoad: requireCapability("tna.write"),
});

export const tnaRoutes = [
  tnaRoute,
  tnaAgentRoute,
  tnaClassesRoute,
  efekRoute,
  efekProgramRoute,
  efekNewSessionRoute,
  efekSessionRoute,
  efekImportRoute,
  tnaParameterRoute,
  tnaNeedRoute,
  tnaPlanRoute,
  tnaCatalogRoute,
  tnaResultsRoute,
] as const;
