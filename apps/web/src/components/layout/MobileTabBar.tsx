import { Link, useLocation } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { buildNavModel } from "./nav-config";
import { useNavBadgeMap } from "./nav-badges";
import { NavBadgeMark } from "./NavBadgeMark";
import { cn } from "@/lib/utils";

interface MobileTabBarProps {
  profile: { role?: string } | null;
  onOpenDrawer: () => void;
}

/** Tinggi tab bawah tanpa safe area; `Layout` memakai nilai yang sama. */
export const MOBILE_TAB_BAR_HEIGHT = 64;

/**
 * Tab bawah ponsel (<1024px). Tab aktif ditandai pil di belakang ikon dan
 * `aria-current`; tombol terakhir membuka Menu layar penuh.
 */
export function MobileTabBar({ profile, onOpenDrawer }: MobileTabBarProps) {
  const { pathname } = useLocation();

  const tabs = buildNavModel(profile?.role).mobileTabs;
  const badges = useNavBadgeMap();

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface-elevated pb-[env(safe-area-inset-bottom,0px)] lg:hidden"
    >
      <div
        className="flex items-stretch px-1.5"
        style={{ height: MOBILE_TAB_BAR_HEIGHT }}
      >
        {tabs.map((tab) => {
          const active =
            tab.id === "dashboard"
              ? pathname === tab.href
              : pathname.startsWith(tab.activePrefix ?? tab.href);

          return (
            <Link
              key={tab.id}
              to={tab.href as any}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center justify-center gap-1 transition-colors",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <TabIcon active={active}>
                <tab.icon className="size-[20px]" aria-hidden="true" />
                <NavBadgeMark
                  badge={badges[tab.id]}
                  className="nav-badge absolute -top-1 right-2 h-[18px] min-w-[18px] px-1 text-caption"
                />
              </TabIcon>
              <TabLabel active={active}>{tab.label}</TabLabel>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawer}
          aria-haspopup="dialog"
          className="flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          <TabIcon active={false}>
            <Menu className="size-[20px]" aria-hidden="true" />
          </TabIcon>
          <TabLabel active={false}>Menu</TabLabel>
        </button>
      </div>
    </nav>
  );
}

function TabIcon({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "relative flex h-[30px] w-[56px] items-center justify-center rounded-full transition-colors",
        active && "bg-foreground/10",
      )}
    >
      {children}
    </span>
  );
}

function TabLabel({
  active,
  children,
}: {
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "max-w-full truncate px-0.5 text-caption leading-[14px]",
        active ? "font-bold" : "font-medium",
      )}
    >
      {children}
    </span>
  );
}
