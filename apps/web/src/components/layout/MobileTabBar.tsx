import { Link, useLocation } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { buildNavModel } from "./nav-config";
import { useNavBadgeMap } from "./nav-badges";
import { NavBadgeMark } from "./NavBadgeMark";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

interface MobileTabBarProps {
  profile: { role?: string } | null;
  onOpenDrawer: () => void;
  /** Menu layar penuh sedang terbuka; diumumkan lewat `aria-expanded`. */
  drawerOpen?: boolean;
}

/** Tinggi tab bawah tanpa safe area; `Layout` memakai nilai yang sama. */
export const MOBILE_TAB_BAR_HEIGHT = 64;

/**
 * Tab bawah ponsel (<1024px). Tab aktif ditandai satu pil yang bergeser ke
 * belakang ikon tab aktif, warna teks, dan `aria-current`; tebal huruf sama di
 * semua tab supaya label tidak bergeser saat pindah tab. Tombol terakhir
 * membuka Menu layar penuh.
 */
export function MobileTabBar({
  profile,
  onOpenDrawer,
  drawerOpen = false,
}: MobileTabBarProps) {
  const { pathname } = useLocation();

  const tabs = buildNavModel(profile?.role).mobileTabs;
  const badges = useNavBadgeMap();
  const activeIndex = tabs.findIndex((tab) => isTabActive(tab, pathname));
  // Semua slot (tab + Menu) sama lebar karena `flex-1` dengan basis 0.
  const slotCount = tabs.length + 1;

  return (
    <nav
      aria-label="Navigasi utama"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface-elevated pb-[env(safe-area-inset-bottom,0px)] lg:hidden"
    >
      <div
        className="relative flex items-stretch px-1.5"
        style={{ height: MOBILE_TAB_BAR_HEIGHT }}
      >
        {activeIndex >= 0 && (
          <span
            aria-hidden="true"
            className="mobile-tab-indicator"
            style={
              {
                "--tab-slots": slotCount,
                "--tab-index": activeIndex,
              } as CSSProperties
            }
          >
            <span className="mobile-tab-indicator-pill bg-foreground/10" />
          </span>
        )}
        {tabs.map((tab) => {
          const active = isTabActive(tab, pathname);

          return (
            <Link
              key={tab.id}
              to={tab.href as any}
              aria-current={active ? "page" : undefined}
              className={cn(
                "mobile-tab flex min-w-0 flex-1 flex-col items-center justify-center gap-1",
                active ? "text-foreground" : "text-muted-foreground",
              )}
            >
              <TabIcon>
                <tab.icon className="size-[20px]" aria-hidden="true" />
                <NavBadgeMark
                  badge={badges[tab.id]}
                  className="nav-badge absolute -top-1 right-2 h-[18px] min-w-[18px] px-1 text-caption"
                />
              </TabIcon>
              <TabLabel>{tab.label}</TabLabel>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onOpenDrawer}
          aria-haspopup="dialog"
          aria-expanded={drawerOpen}
          className="mobile-tab flex min-w-0 flex-1 cursor-pointer flex-col items-center justify-center gap-1 text-muted-foreground hover:text-foreground"
        >
          <TabIcon>
            <Menu className="size-[20px]" aria-hidden="true" />
          </TabIcon>
          <TabLabel>Menu</TabLabel>
        </button>
      </div>
    </nav>
  );
}

function isTabActive(
  tab: { id: string; href: string; activePrefix?: string },
  pathname: string,
) {
  return tab.id === "dashboard"
    ? pathname === tab.href
    : pathname.startsWith(tab.activePrefix ?? tab.href);
}

/** Ikon tab; `relative` supaya digambar di atas pil penanda. */
function TabIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="mobile-tab-icon relative flex h-[30px] w-[56px] items-center justify-center rounded-full">
      {children}
    </span>
  );
}

function TabLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="max-w-full truncate px-0.5 text-caption font-semibold leading-[14px]">
      {children}
    </span>
  );
}
