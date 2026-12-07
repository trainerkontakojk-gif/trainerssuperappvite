import { Link, useLocation } from "@tanstack/react-router";
import { PanelLeftOpen, ChevronRight } from "lucide-react";
import { buildBreadcrumb } from "./nav-config";
import { useAuthStore } from "../../store/authStore";

interface AppHeaderProps {
  onOpenMobileMenu: () => void;
  /** Slot kanan untuk aksi halaman; diisi lewat `HeaderActions`. */
  actionsRef: (node: HTMLDivElement | null) => void;
}

export function AppHeader({ onOpenMobileMenu, actionsRef }: AppHeaderProps) {
  const { pathname } = useLocation();
  const role = useAuthStore((s) => s.profile?.role);
  const crumbs = buildBreadcrumb(pathname, role);

  return (
    <header
      className="sticky top-0 z-30 shrink-0 border-b bg-bg"
      style={{
        borderColor: "var(--border)",
        height: "var(--header-height, 48px)",
      }}
    >
      <div className="flex h-full items-center px-4 lg:px-6">
        {/* Mobile hamburger */}
        <button
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          className="-ml-2 mr-1 flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-foreground/5 lg:hidden"
          style={{ color: "var(--fg3)" }}
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>

        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1 text-[13px] font-medium min-w-0"
        >
          {crumbs.map((crumb, i) => (
            <span key={i} className="flex items-center gap-1 min-w-0">
              {i > 0 && (
                <ChevronRight
                  className="h-3 w-3 shrink-0"
                  style={{ color: "var(--fg3)" }}
                />
              )}
              {crumb.href ? (
                <Link
                  to={crumb.href as any}
                  // Below lg the link is a 44px touch target; the negative margin keeps the text in place,
                  // except on the first crumb, which must not overlap the menu button.
                  className="flex min-w-0 transition-colors text-muted-foreground hover:text-foreground max-lg:-mx-2 max-lg:min-h-[44px] max-lg:min-w-[44px] max-lg:items-center max-lg:justify-center max-lg:px-2 max-lg:first:ml-0 max-lg:first:justify-start max-lg:first:pl-0"
                >
                  <span className="truncate">{crumb.label}</span>
                </Link>
              ) : (
                <span
                  aria-current="page"
                  className="truncate text-foreground font-semibold"
                >
                  {crumb.label}
                </span>
              )}
            </span>
          ))}
        </nav>

        {/* Aksi halaman (HeaderActions) */}
        <div
          ref={actionsRef}
          className="ml-auto flex shrink-0 items-center pl-3"
        />
      </div>
    </header>
  );
}
