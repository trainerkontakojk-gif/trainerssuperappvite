import { Link } from "@tanstack/react-router";
import { useLayoutEffect, useRef, useState } from "react";
import { buildNavModel } from "./nav-config";

interface SidakMobileTabsProps {
  role: string | null | undefined;
  pathname: string;
}

/**
 * Strip tab sub-halaman SIDAK untuk ponsel (<1024px). Isinya `children` modul
 * SIDAK dari `buildNavModel`, jadi tersaring capability yang sama dengan
 * sidebar. Tidak tampil bila peran tidak punya sub-halaman (agent).
 *
 * Bila tab tidak muat, tepi yang masih menyimpan tab memudar supaya terlihat
 * bahwa strip bisa digeser, dan geseran berhenti rapi di awal tab.
 */
export function SidakMobileTabs({ role, pathname }: SidakMobileTabsProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const sidak = buildNavModel(role)
    .groups.flatMap((group) => group.items)
    .find((item) => item.id === "qa-analyzer");
  const children = sidak?.children ?? [];

  // Tab aktif digeser ke tampilan saat halaman berganti; tepi pudar mengikuti
  // posisi geser dan lebar layar.
  useLayoutEffect(() => {
    const strip = listRef.current;
    if (!strip) return;

    const updateEdges = () => {
      const start = strip.scrollLeft > 1;
      const end = strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end
          ? previous
          : { start, end },
      );
    };

    const active = strip.querySelector<HTMLElement>('[aria-current="page"]');
    active?.scrollIntoView({ block: "nearest", inline: "center" });
    updateEdges();

    const observer = new ResizeObserver(updateEdges);
    observer.observe(strip);
    strip.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener("scroll", updateEdges);
    };
  }, [pathname, children.length]);

  if (children.length === 0) return null;

  return (
    <nav
      aria-label={`Halaman ${sidak?.label ?? "SIDAK"}`}
      className="relative shrink-0 border-b border-border bg-bg lg:hidden"
    >
      <div
        ref={listRef}
        data-scroll-x="sidak-pages"
        className="no-scrollbar flex snap-x snap-proximity scroll-px-3 gap-1 overflow-x-auto overscroll-x-contain px-3"
      >
        {children.map((child) => (
          <Link
            key={child.to}
            to={child.to as any}
            activeOptions={{ exact: Boolean(child.exactMatch) }}
            className="sidak-tab flex min-h-[44px] shrink-0 snap-start items-center whitespace-nowrap border-b-2 border-transparent px-2.5 text-body font-semibold text-fg2 transition-colors hover:text-foreground"
          >
            {child.label}
          </Link>
        ))}
      </div>
      {edges.start ? (
        <span
          aria-hidden="true"
          data-testid="sidak-tabs-fade-start"
          className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-linear-to-r from-bg to-transparent forced-colors:hidden"
        />
      ) : null}
      {edges.end ? (
        <span
          aria-hidden="true"
          data-testid="sidak-tabs-fade-end"
          className="pointer-events-none absolute inset-y-0 right-0 w-6 bg-linear-to-l from-bg to-transparent forced-colors:hidden"
        />
      ) : null}
    </nav>
  );
}
