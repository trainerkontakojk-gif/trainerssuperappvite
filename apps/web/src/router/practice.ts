import { createRoute, redirect } from "@tanstack/react-router";
import { lazyPage as lazy } from "../lib/lazyPage";
import { rootRoute } from "./root";
import { requireAuth, requireCapability } from "./guards";

const KetikLanding = lazy(() => import("../routes/ketik/index"));
const KetikHistory = lazy(() => import("../routes/ketik/history"));
const PdktLanding = lazy(() => import("../routes/pdkt/index"));
const PdktHistory = lazy(() => import("../routes/pdkt/history"));
const TelefunLanding = lazy(() => import("../routes/telefun/index"));
const TelefunHistory = lazy(() => import("../routes/telefun/history"));
const KlasikLanding = lazy(() => import("../routes/klasik/index"));

const LiveRooms = lazy(() => import("../routes/ruang-nonton/index"));
const LiveRoomWatch = lazy(() => import("../routes/ruang-nonton/tonton"));
const LiveRoomControl = lazy(() => import("../routes/ruang-nonton/kendali"));

const ketikRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ketik",
  component: KetikLanding,
  validateSearch: (
    search: Record<string, unknown>,
  ): { sesi?: string; tahap?: "telaah" | "chat" } => ({
    ...(typeof search.sesi === "string" && search.sesi
      ? { sesi: search.sesi }
      : {}),
    ...(search.tahap === "telaah"
      ? { tahap: "telaah" as const }
      : search.tahap === "chat"
        ? { tahap: "chat" as const }
        : {}),
  }),
  beforeLoad: requireAuth(),
});

const ketikSimulationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ketik/simulation",
  beforeLoad: () => {
    throw redirect({ to: "/ketik", search: {}, replace: true });
  },
});

const ketikHistoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ketik/history",
  component: KetikHistory,
  beforeLoad: requireAuth(),
});

const pdktRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pdkt",
  component: PdktLanding,
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    sesi?: string;
    ruang?: 1;
    email?: string;
    dari?: "riwayat";
    tahap?: "telaah";
  } => ({
    ...(typeof search.sesi === "string" && search.sesi
      ? { sesi: search.sesi }
      : {}),
    ...(search.ruang === 1 || search.ruang === "1" ? { ruang: 1 } : {}),
    ...(typeof search.email === "string" && search.email
      ? { email: search.email }
      : {}),
    ...(search.dari === "riwayat" ? { dari: "riwayat" } : {}),
    ...(search.tahap === "telaah" ? { tahap: "telaah" } : {}),
  }),
  beforeLoad: requireCapability("pdkt.use"),
});

const pdktSimulationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pdkt/simulation",
  beforeLoad: () => {
    throw redirect({ to: "/pdkt", search: {}, replace: true });
  },
});

const pdktHistoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pdkt/history",
  component: PdktHistory,
  beforeLoad: requireCapability("pdkt.use"),
});

const telefunRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/telefun",
  component: TelefunLanding,
  validateSearch: (
    search: Record<string, unknown>,
  ): { sesi?: string; tahap?: "telaah"; prompt?: "lama" } => ({
    ...(typeof search.sesi === "string" && search.sesi
      ? { sesi: search.sesi }
      : {}),
    ...(search.prompt === "lama" ? { prompt: "lama" } : {}),
    ...(search.tahap === "telaah" ? { tahap: "telaah" } : {}),
  }),
  beforeLoad: requireAuth(),
});

const telefunHistoryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/telefun/history",
  component: TelefunHistory,
  beforeLoad: requireAuth(),
});

// Halaman replay lama digabung ke tahap Telaah; tautan lama tetap berfungsi.
const telefunReplayRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/telefun/replay/$id",
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/telefun",
      search: { sesi: params.id, tahap: "telaah" },
      replace: true,
    });
  },
});

const klasikRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/klasik",
  component: KlasikLanding,
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    tahap?: "verifikasi" | "walk-in" | "alur";
    paket?: string;
    sesi?: string;
    permohonan?: string;
    /** Walk-in yang diverifikasi; `layanan` memilih antrean yang tampil. */
    walkin?: string;
    layanan?: "online";
  } => {
    const text = (key: "paket" | "sesi" | "permohonan" | "walkin") => {
      const value = search[key];
      return typeof value === "string" && value ? { [key]: value } : {};
    };
    if (search.tahap === "walk-in") return { tahap: "walk-in" };
    if (search.tahap === "alur") return { tahap: "alur", ...text("paket") };
    const opened = {
      ...text("paket"),
      ...text("sesi"),
      ...text("permohonan"),
      ...text("walkin"),
    };
    if (
      search.tahap !== "verifikasi" ||
      !("paket" in opened || "walkin" in opened)
    )
      return {};
    return {
      tahap: "verifikasi",
      ...opened,
      ...(search.layanan === "online" && "paket" in opened
        ? { layanan: "online" as const }
        : {}),
    };
  },
  beforeLoad: requireCapability("klasik.landing"),
});

const liveRoomsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ruang-nonton",
  component: LiveRooms,
  beforeLoad: requireCapability("live.rooms.watch"),
});

const liveRoomWatchRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ruang-nonton/$id",
  component: LiveRoomWatch,
  validateSearch: (search: Record<string, unknown>): { layar?: "proyektor" } =>
    search.layar === "proyektor" ? { layar: "proyektor" } : {},
  beforeLoad: requireCapability("live.rooms.watch"),
});

const liveRoomControlRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/ruang-nonton/$id/kendali",
  component: LiveRoomControl,
  beforeLoad: requireCapability("live.rooms.manage"),
});

export const practiceRoutes = [
  ketikRoute,
  ketikSimulationRoute,
  ketikHistoryRoute,
  pdktRoute,
  pdktSimulationRoute,
  pdktHistoryRoute,
  telefunRoute,
  telefunHistoryRoute,
  telefunReplayRoute,
  klasikRoute,
  liveRoomsRoute,
  liveRoomWatchRoute,
  liveRoomControlRoute,
] as const;
