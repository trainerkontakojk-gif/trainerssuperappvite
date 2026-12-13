import { Outlet, useLocation } from "@tanstack/react-router";
import {
  Suspense,
  useState,
  useEffect,
  useRef,
  type CSSProperties,
} from "react";
import { useAuthStore } from "../store/authStore";
import { signOutLocalSession } from "../lib/session-logout";
import { isPublicRoute } from "../lib/publicRoutes";
import { useThemeMode } from "../hooks/useThemeMode";
import {
  Sidebar,
  AppHeader,
  HeaderActionsTargetProvider,
  MobileTabBar,
  MobileDrawer,
} from "./layout/index";
import { useRouteFocus } from "./layout/useRouteFocus";
import { SidakMobileTabs } from "./layout/SidakMobileTabs";
import { MOBILE_TAB_BAR_HEIGHT } from "./layout/MobileTabBar";
import { NavBadgeProvider, useNavBadges } from "./layout/nav-badges";
import { PageEnter, PageLoadBar, PageSkeleton } from "./layout/PageTransition";
import { createPageSignal } from "./layout/pageSignal";

function DashboardLayoutContent() {
  const profile = useAuthStore((s) => s.profile);
  const session = useAuthStore((s) => s.session);
  const { pathname } = useLocation();
  const { theme, setTheme } = useThemeMode();

  const contentRef = useRef<HTMLElement>(null);
  const [pageSignal] = useState(createPageSignal);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [headerActions, setHeaderActions] = useState<HTMLElement | null>(null);
  // Halaman publik mengatur judul sendiri, tanpa shell.
  useRouteFocus(pathname, contentRef, !isPublicRoute(pathname));
  const navBadges = useNavBadges(
    profile?.role,
    pathname,
    !isPublicRoute(pathname),
  );

  useEffect(() => {
    // Close mobile drawer on route change
    setMobileDrawerOpen(false);
  }, [pathname]);

  if (isPublicRoute(pathname)) {
    return (
      <Suspense
        fallback={
          <div className="min-h-dvh flex items-center justify-center bg-background">
            <div className="flex flex-col items-center gap-4">
              <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
              <p className="text-label font-medium text-muted-foreground">
                Memuat halaman...
              </p>
            </div>
          </div>
        }
      >
        <Outlet />
      </Suspense>
    );
  }

  const handleLogout = async () => {
    await signOutLocalSession({ markLoggedOut: true, redirectTo: "/" });
  };

  return (
    <NavBadgeProvider value={navBadges}>
      <div className="flex h-dvh bg-background text-foreground transition-colors duration-300">
        <a
          href="#konten-halaman"
          className="skip-link"
          onClick={(event) => {
            event.preventDefault();
            contentRef.current?.focus();
          }}
        >
          Lewati ke konten
        </a>

        {/* Sidebar */}
        <Sidebar
          pathname={pathname}
          profile={profile}
          session={session}
          theme={theme}
          setTheme={setTheme}
          handleLogout={handleLogout}
        />

        {/* Main Content Area */}
        <main
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden pb-[calc(var(--tab-bar-h)+env(safe-area-inset-bottom,0px))] lg:pb-0"
          style={
            { "--tab-bar-h": `${MOBILE_TAB_BAR_HEIGHT}px` } as CSSProperties
          }
        >
          {/* Sticky Glass Header */}
          {!pathname.startsWith("/profiler") && (
            <AppHeader
              onOpenMobileMenu={() => setMobileDrawerOpen(true)}
              actionsRef={setHeaderActions}
            />
          )}

          {pathname.startsWith("/sidak") && pathname !== "/sidak/saya" && (
            <SidakMobileTabs role={profile?.role} pathname={pathname} />
          )}

          {/* Garis tipis saat halaman baru dimuat; tidak memakan tempat. */}
          <div className="relative h-0">
            <PageLoadBar signal={pageSignal} />
          </div>

          {/* Scrollable Workspace Content */}
          <section
            ref={contentRef}
            id="konten-halaman"
            role="region"
            aria-label="Konten halaman"
            tabIndex={0}
            className={`min-h-0 min-w-0 flex-1 overscroll-contain ${pathname === "/profiler" || pathname === "/profiler/" ? "flex flex-col overflow-hidden" : "overflow-y-auto"}`}
          >
            <Suspense fallback={<PageSkeleton />}>
              <HeaderActionsTargetProvider value={headerActions}>
                <Outlet />
              </HeaderActionsTargetProvider>
              <PageEnter
                pathname={pathname}
                contentRef={contentRef}
                signal={pageSignal}
              />
            </Suspense>
          </section>
        </main>

        {/* Bottom Tab Bar — Mobile Only */}
        <MobileTabBar
          profile={profile}
          onOpenDrawer={() => setMobileDrawerOpen(true)}
          drawerOpen={mobileDrawerOpen}
        />

        {/* Mobile drawer bottom sheet */}
        <MobileDrawer
          isOpen={mobileDrawerOpen}
          onClose={() => setMobileDrawerOpen(false)}
          profile={profile}
          session={session}
          theme={theme}
          setTheme={setTheme}
          handleLogout={handleLogout}
        />
      </div>
    </NavBadgeProvider>
  );
}

export function DashboardLayout() {
  return <DashboardLayoutContent />;
}
