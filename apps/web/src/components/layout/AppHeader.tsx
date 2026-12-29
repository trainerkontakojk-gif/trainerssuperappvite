import { Link, useLocation } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { buildBreadcrumb } from "./nav-config";
import { cn } from "@/lib/utils";
import { useAuthStore } from "../../store/authStore";

const PRACTICE_HOMES = new Set(["/ketik", "/telefun", "/pdkt", "/klasik"]);

interface AppHeaderProps {
  onOpenMobileMenu: () => void;
  /** Slot kanan untuk aksi halaman; diisi lewat `HeaderActions`. */
  actionsRef: (node: HTMLDivElement | null) => void;
}

export function AppHeader({ onOpenMobileMenu, actionsRef }: AppHeaderProps) {
  const { pathname, search } = useLocation();
  const role = useAuthStore((s) => s.profile?.role);
  const name = useAuthStore(
    (s) => s.profile?.full_name || s.session?.user?.email || "Pengguna",
  );
  const crumbs = buildBreadcrumb(pathname, role);
  // Di HP nama modul menjadi judul layar landing; `?sesi=` dan `?ruang=`
  // membuka tahap lain di rute yang sama.
  const practiceHome =
    PRACTICE_HOMES.has(pathname) && Object.keys(search).length === 0;

  return (
    <header
      className="sticky top-0 z-30 shrink-0 border-b bg-bg"
      style={{
        borderColor: "var(--border)",
        height: "var(--header-height, 48px)",
      }}
    >
      <div className="flex h-full items-center px-4 lg:px-6">
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1 text-label font-medium min-w-0"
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
                  className={cn(
                    "truncate text-foreground font-semibold",
                    practiceHome &&
                      "max-lg:font-display max-lg:text-h2 max-lg:font-extrabold max-lg:tracking-[-0.02em]",
                  )}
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

        {/* Ponsel: avatar membuka Menu layar penuh (tab bawah punya tombol yang sama). */}
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Buka menu navigasi"
          aria-haspopup="dialog"
          className="-mr-2 ml-1 flex size-[44px] shrink-0 cursor-pointer items-center justify-center rounded-full lg:hidden"
        >
          <span
            aria-hidden="true"
            className="flex size-[32px] items-center justify-center rounded-full bg-primary text-caption font-bold text-primary-foreground"
          >
            {name.charAt(0).toUpperCase()}
          </span>
        </button>
      </div>
    </header>
  );
}
