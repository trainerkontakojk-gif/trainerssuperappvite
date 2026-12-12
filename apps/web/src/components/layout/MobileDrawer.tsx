import { Link } from "@tanstack/react-router";
import { Dialog } from "@base-ui/react/dialog";
import { ChevronRight, LogOut, Search, X } from "lucide-react";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { normalizeRoleLabel } from "../../lib/app-config";
import { cn } from "@/lib/utils";
import { buildNavModel, type NavModel } from "./nav-config";
import { useNavBadgeMap } from "./nav-badges";
import { NavBadgeMark } from "./NavBadgeMark";
import { ThemeMode } from "../../hooks/useThemeMode";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  profile: any;
  session: any;
  theme: ThemeMode;
  setTheme: (t: ThemeMode) => void;
  handleLogout: () => void;
}

interface MenuEntry {
  id: string;
  label: string;
  /** Konteks kecil di hasil cari, mis. modul induk. */
  context?: string;
  href: string;
  exact?: boolean;
}

/** Semua halaman yang boleh dibuka peran ini, untuk kolom cari. */
function searchableEntries(model: NavModel): MenuEntry[] {
  return model.groups.flatMap((group) =>
    group.items.flatMap((item) => [
      {
        id: item.id,
        label: item.label,
        context: item.description ?? group.label,
        href: item.href,
      },
      ...(item.children ?? []).map((child) => ({
        id: `${item.id}:${child.to}`,
        label: child.label,
        context: item.label,
        href: child.to,
        exact: child.exactMatch,
      })),
    ]),
  );
}

function matches(entry: MenuEntry, query: string) {
  return `${entry.label} ${entry.context ?? ""}`.toLowerCase().includes(query);
}

/**
 * Menu ponsel (<1024px), layar penuh: cari halaman, akun, modul, halaman
 * SIDAK, Administrasi, tema, dan Keluar. Isinya dari `buildNavModel`, sama
 * dengan sidebar. Base UI Dialog menangani fokus, Esc, dan kunci scroll.
 */
export function MobileDrawer({
  isOpen,
  onClose,
  profile,
  session,
  theme,
  setTheme,
  handleLogout,
}: MobileDrawerProps) {
  // Ditutup karena pindah halaman: fokus diatur `useRouteFocus`, bukan
  // dikembalikan ke tombol pembuka.
  const navigatedRef = useRef(false);
  const [query, setQuery] = useState("");
  const model = useMemo(() => buildNavModel(profile?.role), [profile?.role]);
  const badges = useNavBadgeMap();

  const name = profile?.full_name || session?.user?.email || "Pengguna";
  const roleLabel = normalizeRoleLabel(profile?.role);
  const normalizedQuery = query.trim().toLowerCase();
  const results = normalizedQuery
    ? searchableEntries(model).filter((entry) =>
        matches(entry, normalizedQuery),
      )
    : [];

  const moduleItems = model.groups
    .filter((group) => group.id !== "administrasi")
    .flatMap((group) => group.items);
  const adminItems =
    model.groups.find((group) => group.id === "administrasi")?.items ?? [];
  const sidak = moduleItems.find((item) => item.children?.length);

  const handleNavigate = () => {
    navigatedRef.current = true;
    onClose();
  };

  return (
    <Dialog.Root
      open={isOpen}
      onOpenChange={(open) => {
        if (open) return;
        onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (open) navigatedRef.current = false;
        else setQuery("");
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          aria-label="Menu navigasi"
          finalFocus={() => !navigatedRef.current}
          className="mobile-drawer fixed inset-0 z-[80] flex flex-col bg-background outline-none lg:hidden"
          style={{
            paddingTop: "env(safe-area-inset-top, 0px)",
            paddingBottom: "env(safe-area-inset-bottom, 0px)",
          }}
        >
          <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2">
            {/* Judul biasa, bukan Dialog.Title: nama dialog tetap "Menu navigasi". */}
            <h2 className="font-display text-h2 font-extrabold tracking-[-0.02em] text-foreground">
              Menu
            </h2>
            <Dialog.Close
              aria-label="Tutup menu"
              className="flex size-[44px] cursor-pointer items-center justify-center rounded-md text-fg2 transition-colors hover:bg-foreground/5"
            >
              <X className="size-[20px]" aria-hidden="true" />
            </Dialog.Close>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-6">
            <label className="flex h-[44px] items-center gap-2 rounded-[10px] border border-border bg-surface-elevated px-3 text-muted-foreground focus-within:border-ring">
              <Search className="size-[18px] shrink-0" aria-hidden="true" />
              <input
                type="search"
                aria-label="Cari halaman"
                placeholder="Cari halaman, mis. Ranking"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="min-w-0 flex-1 bg-transparent text-[16px] text-foreground outline-none placeholder:text-muted-foreground"
              />
            </label>

            {normalizedQuery ? (
              <section aria-label="Hasil pencarian" className="mt-4">
                {results.length === 0 ? (
                  <p className="py-6 text-center text-body text-fg2">
                    Tidak ada halaman yang cocok
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-surface-elevated">
                    {results.map((entry) => (
                      <li key={entry.id}>
                        <MenuRow
                          entry={entry}
                          onNavigate={handleNavigate}
                          idPrefix="menu-hasil"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ) : (
              <>
                <Link
                  to="/account"
                  onClick={handleNavigate}
                  className="mt-3 flex min-h-[56px] items-center gap-3 rounded-lg px-1 py-2 text-foreground transition-colors hover:bg-foreground/5"
                >
                  <span
                    className="flex size-[40px] shrink-0 items-center justify-center rounded-full bg-primary text-body font-bold text-primary-foreground"
                    aria-hidden="true"
                  >
                    {name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-body font-semibold">
                      {name}
                    </span>
                    <span className="text-caption text-muted-foreground">
                      {roleLabel} · Pengaturan akun
                    </span>
                  </span>
                  <ChevronRight
                    className="size-[18px] shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>

                <MenuSection title="Modul">
                  <ul className="grid grid-cols-2 gap-2">
                    {moduleItems.map((item) => (
                      <li key={item.id} className="min-w-0">
                        <Link
                          to={item.href as any}
                          activeOptions={{ exact: item.id === "dashboard" }}
                          onClick={handleNavigate}
                          aria-describedby={
                            item.description ? `menu-desc-${item.id}` : undefined
                          }
                          className="menu-module flex min-h-[56px] items-center gap-2.5 rounded-[10px] border border-border bg-surface-elevated p-2.5 text-foreground transition-colors hover:border-foreground/30"
                          style={{ "--mc": item.moduleColor } as CSSProperties}
                        >
                          <span
                            className="size-[10px] shrink-0 rounded-full"
                            style={{
                              background: item.moduleColor ?? "var(--fg3)",
                            }}
                            aria-hidden="true"
                          />
                          <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-body font-bold">
                              {item.label}
                            </span>
                            {item.description && (
                              <span
                                id={`menu-desc-${item.id}`}
                                aria-hidden="true"
                                className="truncate text-caption text-muted-foreground"
                              >
                                {item.description}
                              </span>
                            )}
                          </span>
                          <NavBadgeMark badge={badges[item.id]} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </MenuSection>

                {sidak?.children && (
                  <MenuSection title={`Halaman ${sidak.label}`}>
                    <ul className="flex flex-wrap gap-2">
                      {sidak.children.map((child) => (
                        <li key={child.to}>
                          <Link
                            to={child.to as any}
                            activeOptions={{ exact: Boolean(child.exactMatch) }}
                            onClick={handleNavigate}
                            className="menu-chip flex h-[40px] items-center rounded-full border border-border bg-surface-elevated px-3.5 text-label font-medium text-fg2 transition-colors hover:text-foreground"
                          >
                            {child.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </MenuSection>
                )}

                {adminItems.length > 0 && (
                  <MenuSection title="Administrasi">
                    <ul className="grid grid-cols-2 gap-x-2">
                      {adminItems.map((item) => (
                        <li key={item.id} className="min-w-0">
                          <Link
                            to={item.href as any}
                            onClick={handleNavigate}
                            className="menu-admin flex min-h-[44px] items-center justify-between gap-2 border-b border-border px-1 text-body text-foreground"
                          >
                            <span className="truncate">{item.label}</span>
                            <NavBadgeMark badge={badges[item.id]} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </MenuSection>
                )}

                <div className="mt-6 flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Tema"
                    className="flex h-[44px] flex-1 rounded-[10px] bg-foreground/10 p-[3px]"
                  >
                    {(
                      [
                        ["light", "Terang"],
                        ["dark", "Gelap"],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={theme === mode}
                        onClick={() => setTheme(mode)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-lg text-label transition-colors",
                          theme === mode
                            ? "bg-surface-elevated font-semibold text-foreground shadow-sm"
                            : "font-medium text-fg2",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleNavigate();
                      handleLogout();
                    }}
                    className="flex h-[44px] cursor-pointer items-center gap-2 rounded-[10px] border border-border bg-surface-elevated px-3.5 text-label font-semibold text-foreground"
                  >
                    <LogOut
                      className="size-[16px] text-destructive-text"
                      aria-hidden="true"
                    />
                    Keluar
                  </button>
                </div>
              </>
            )}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function MenuSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-label font-semibold text-fg2">{title}</h3>
      {children}
    </section>
  );
}

function MenuRow({
  entry,
  onNavigate,
  idPrefix,
}: {
  entry: MenuEntry;
  onNavigate: () => void;
  idPrefix: string;
}) {
  const descId = `${idPrefix}-${entry.id}`.replace(/[^a-zA-Z0-9_-]/g, "");
  return (
    <Link
      to={entry.href as any}
      activeOptions={{ exact: Boolean(entry.exact) }}
      onClick={onNavigate}
      aria-describedby={entry.context ? descId : undefined}
      className="flex min-h-[52px] items-center gap-3 px-3.5 py-2 text-foreground"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-body font-semibold">{entry.label}</span>
        {entry.context && (
          <span
            id={descId}
            aria-hidden="true"
            className="truncate text-caption text-muted-foreground"
          >
            {entry.context}
          </span>
        )}
      </span>
      <ChevronRight
        className="size-[18px] shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
    </Link>
  );
}
