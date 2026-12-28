import { Link } from "@tanstack/react-router";
import { Plus, Trophy } from "lucide-react";
import { isCapabilityAllowed } from "../../../lib/app-config";
import StatePanel from "@/components/ui/state-panel";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Skeleton } from "../../../components/ui/skeleton";
import { ActivityFeed } from "./ActivityFeed";
import { AttentionList } from "./AttentionList";
import { HomeHeader } from "./HomeHeader";
import { ServiceBreakdown } from "./ServiceBreakdown";
import { Shortcuts } from "./Shortcuts";
import { TrendCard } from "./TrendCard";
import { useDashboardTrend } from "./useDashboardTrend";

/**
 * Beranda admin/trainer/leader: Perlu perhatian → Tren temuan + Temuan per
 * layanan → Aktivitas terakhir + Pintasan. Tiap section memuat datanya
 * sendiri, jadi kegagalan satu section tidak mengosongkan section lain.
 */
export function StaffHome({
  role,
  displayName,
}: {
  role: string | null | undefined;
  displayName: string;
}) {
  const trend = useDashboardTrend();
  const canManageSidak = isCapabilityAllowed(role, "sidak.config.manage");
  const primaryAction = canManageSidak
    ? { href: "/sidak/input", label: "Input temuan", Icon: Plus }
    : { href: "/sidak/ranking", label: "Ranking tim", Icon: Trophy };
  const canReadActivity = isCapabilityAllowed(role, "admin.activityLogs.read");

  return (
    <div className="home-page">
      <HomeHeader
        displayName={displayName}
        meta={
          trend.latestLabel ? `Periode QA terakhir: ${trend.latestLabel}` : null
        }
      >
        <Link
          to={primaryAction.href as any}
          className={buttonVariants({ className: "min-h-[44px] gap-2" })}
        >
          <primaryAction.Icon className="h-4 w-4" aria-hidden="true" />
          {primaryAction.label}
        </Link>
        {isCapabilityAllowed(role, "tna.read") && (
          <Link
            to={"/tna" as any}
            className={buttonVariants({
              variant: "outline",
              className: "min-h-[44px]",
            })}
          >
            Prioritas agen
          </Link>
        )}
      </HomeHeader>

      <AttentionList />

      {trend.status === "loading" && (
        <div className="home-grid" aria-busy="true">
          <div className="home-panel home-trend flex flex-col gap-4">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-[46px] w-72 max-w-full" />
            <Skeleton className="h-10 w-56 max-w-full" />
            <Skeleton className="h-[200px] w-full lg:h-[240px]" />
            <Skeleton className="h-5 w-40" />
          </div>
          <div className="home-panel home-bars gap-4">
            <Skeleton className="h-6 w-40 max-w-full" />
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-8 w-full" />
            <Skeleton className="h-5 w-32" />
          </div>
          <span className="sr-only">Memuat tren temuan</span>
        </div>
      )}
      {trend.status === "error" && (
        <StatePanel
          type="error"
          compact
          title="Tren temuan belum dapat dimuat"
          description="Periksa koneksi Anda, lalu coba lagi."
          action={
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={trend.reload}
            >
              Coba lagi
            </Button>
          }
        />
      )}
      {trend.status === "ready" && (
        <div className="home-grid">
          <TrendCard
            trend={trend.trend}
            trendYear={trend.trendYear}
            scope={trend.scope}
            onYearChange={trend.setYear}
            onMonthsChange={trend.setMonths}
            pending={trend.pending}
          />
          <ServiceBreakdown trend={trend.trend} />
        </div>
      )}

      <div className={canReadActivity ? "home-grid" : undefined}>
        {canReadActivity && <ActivityFeed />}
        <Shortcuts role={role} primaryHref={primaryAction.href} />
      </div>
    </div>
  );
}
