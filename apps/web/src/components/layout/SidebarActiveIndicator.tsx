import { useLayoutEffect, useRef } from "react";

const ACTIVE_ITEM = '.nav-item[aria-current="page"], .nav-item[data-current]';

/**
 * Satu penanda di menu samping desktop yang bergeser ke item aktif, padanan
 * pil tab bawah di HP (rencana `plans/markdown/transisi-halaman.md`).
 *
 * Posisi diukur dari item aktif dan diukur ulang saat item aktif berganti,
 * item menu muncul, grup dibuka atau ditutup, atau sidebar diciutkan. Selama penanda tampil,
 * latar item aktif sendiri dimatikan lewat `data-indicator` di `nav`; tanpa
 * JavaScript atau tanpa item aktif, tampilan lama tetap berlaku.
 */
export function SidebarActiveIndicator() {
  const markerRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    // `nav` diambil dari induk penanda, bukan dari ref milik Sidebar: ref
    // induk belum terpasang lagi saat efek ini dijalankan ulang (StrictMode).
    const marker = markerRef.current;
    const nav = marker?.parentElement;
    if (!nav || !marker) return;

    let frame = 0;
    const measure = () => {
      const active = nav.querySelector<HTMLElement>(ACTIVE_ITEM);
      if (!active) {
        nav.removeAttribute("data-indicator");
        marker.hidden = true;
        return;
      }
      const navBox = nav.getBoundingClientRect();
      const box = active.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) return;
      marker.style.setProperty(
        "--indicator-x",
        `${box.left - navBox.left + nav.scrollLeft}px`,
      );
      marker.style.setProperty(
        "--indicator-y",
        `${box.top - navBox.top + nav.scrollTop}px`,
      );
      marker.style.setProperty("--indicator-w", `${box.width}px`);
      marker.style.setProperty("--indicator-h", `${box.height}px`);
      marker.hidden = false;
      nav.setAttribute("data-indicator", "");
      // Posisi pertama dipasang tanpa transisi, baru setelah itu bergeser.
      if (!marker.hasAttribute("data-ready")) {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() =>
          marker.setAttribute("data-ready", ""),
        );
      }
    };

    const resize =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => measure())
        : null;
    resize?.observe(nav);
    const update = () => {
      // Item menu bisa baru muncul setelah profil dimuat atau grup dibuka.
      nav
        .querySelectorAll(".nav-group")
        .forEach((group) => resize?.observe(group));
      measure();
    };

    update();
    const mutations = new MutationObserver(update);
    mutations.observe(nav, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-current", "data-current", "aria-expanded"],
    });

    return () => {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resize?.disconnect();
      nav.removeAttribute("data-indicator");
    };
  }, []);

  return (
    <span
      ref={markerRef}
      className="sidebar-active-indicator"
      aria-hidden="true"
      hidden
    />
  );
}
