import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { buildNavModel } from "./nav-config";

interface SidakMobileTabsProps {
  role: string | null | undefined;
  pathname: string;
}

/**
 * Strip tab sub-halaman SIDAK untuk ponsel (<1024px). Isinya `children` modul
 * SIDAK dari `buildNavModel`, jadi tersaring capability yang sama dengan
 * sidebar. Tidak tampil bila peran tidak punya sub-halaman (agent).
 */
export function SidakMobileTabs({ role, pathname }: SidakMobileTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const sidak = buildNavModel(role)
    .groups.flatMap((group) => group.items)
    .find((item) => item.id === "qa-analyzer");
  const children = sidak?.children ?? [];

  // Tab aktif digeser ke tampilan saat halaman berganti.
  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(
      '[aria-current="page"]',
    );
    active?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [pathname]);

  if (children.length === 0) return null;

  return (
    <nav
      aria-label={`Halaman ${sidak?.label ?? "SIDAK"}`}
      className="shrink-0 border-b border-border bg-bg lg:hidden"
    >
      <div
        ref={listRef}
        data-scroll-x="sidak-pages"
        className="no-scrollbar flex gap-1 overflow-x-auto px-3"
      >
        {children.map((child) => (
          <Link
            key={child.to}
            to={child.to as any}
            activeOptions={{ exact: Boolean(child.exactMatch) }}
            className="sidak-tab flex min-h-[44px] shrink-0 items-center whitespace-nowrap border-b-2 border-transparent px-2.5 text-body font-medium text-fg2 transition-colors hover:text-foreground"
          >
            {child.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
