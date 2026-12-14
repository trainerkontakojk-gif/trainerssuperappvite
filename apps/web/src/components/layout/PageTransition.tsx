import { useLocation, useRouter } from "@tanstack/react-router";
import type { PageSignal } from "./pageSignal";
import { isPublicRoute } from "../../lib/publicRoutes";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
} from "react";

/**
 * Transisi antar halaman di shell (rencana `plans/markdown/transisi-halaman.md`).
 *
 * Bagian kecil, tanpa library animasi:
 * - `PageEnter`: isi halaman baru memudar masuk saat path berganti.
 * - `PageLoadBar`: garis tipis selama halaman baru masih dimuat.
 * - `PageSkeleton` / `RoutePending`: kerangka saat halaman masih dimuat
 *   (dipasang sebagai `defaultPendingComponent` router).
 */

const ENTER_DURATION_MS = 180;
const ENTER_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const ENTER_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(6px)" },
  { opacity: 1, transform: "none" },
];
const SKELETON_SELECTOR = ".page-skeleton";

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Elemen teratas halaman yang sedang terlihat (React menyembunyikan isi yang menunggu dengan `display: none`). */
function visibleChildren(content: HTMLElement) {
  return Array.from(content.children).filter(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.style.display !== "none",
  );
}

type PendingEnter = {
  path: string;
  /** Elemen yang sudah tampil sebelum navigasi; belum dianggap halaman baru. */
  before: Set<Element>;
  /** Router sudah selesai memasang halaman tujuan. */
  resolved: boolean;
};

/**
 * Taruh di dalam `section` isi halaman. `pathname` dari `useLocation` sudah
 * berganti begitu navigasi dimulai, padahal isi lama masih tampil (atau isi
 * baru masih menunggu modulnya). Karena itu animasi menunggu sampai isi baru
 * benar-benar ada di layar: elemen teratas yang baru, tanpa kerangka, atau
 * router sudah selesai dan isinya terlihat (untuk tata letak bersarang yang
 * elemen teratasnya tetap). Halaman tidak di-mount ulang dan tidak dibungkus;
 * yang dianimasikan hanya elemen teratas di `contentRef`.
 * Pergantian query saja tidak memicu animasi karena `pathname` sama.
 */
export function PageEnter({
  pathname,
  contentRef,
  signal,
}: {
  pathname: string;
  contentRef: RefObject<HTMLElement | null>;
  signal: PageSignal;
}) {
  const router = useRouter();
  const shownPath = useRef<string | null>(null);
  const pending = useRef<PendingEnter | null>(null);
  const tryEnter = useRef<() => void>(() => {});
  const running = useRef<Animation[]>([]);

  useEffect(() => {
    const content = contentRef.current;
    if (!content) return;

    const enter = () => {
      const next = pending.current;
      if (!next) return;
      const visible = visibleChildren(content);
      if (visible.length === 0) return;
      if (content.querySelector(SKELETON_SELECTOR)) return;
      const fresh = visible.some((child) => !next.before.has(child));
      if (!fresh && !next.resolved) return;

      pending.current = null;
      shownPath.current = next.path;
      if (!prefersReducedMotion()) {
        running.current.forEach((animation) => animation.cancel());
        running.current = visible
          .filter((child) => typeof child.animate === "function")
          .map((child) =>
            child.animate(ENTER_KEYFRAMES, {
              duration: ENTER_DURATION_MS,
              easing: ENTER_EASING,
            }),
          );
      }
      signal.entered(next.path);
    };
    tryEnter.current = enter;

    const observer = new MutationObserver(enter);
    observer.observe(content, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
    let frame = 0;
    const stopResolved = router.subscribe("onResolved", (event) => {
      const next = pending.current;
      if (!next || event.toLocation.pathname !== next.path) return;
      next.resolved = true;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(enter);
    });

    return () => {
      tryEnter.current = () => {};
      observer.disconnect();
      stopResolved();
      cancelAnimationFrame(frame);
      running.current.forEach((animation) => animation.cancel());
      running.current = [];
    };
  }, [contentRef, router, signal]);

  useLayoutEffect(() => {
    // Muatan pertama tidak dianimasikan; kerangka sudah menjembatani.
    if (shownPath.current === null || pathname === shownPath.current) {
      shownPath.current = pathname;
      pending.current = null;
      signal.entered(pathname);
      return;
    }
    if (pending.current?.path === pathname) return;
    const content = contentRef.current;
    pending.current = {
      path: pathname,
      before: new Set(content ? visibleChildren(content) : []),
      resolved: false,
    };
    tryEnter.current();
  }, [pathname, contentRef, signal]);

  return null;
}

/**
 * Garis tipis di bawah header selama halaman baru dimuat. Tampil (setelah
 * jeda 0.15s di CSS) saat path mulai berganti, hilang saat halaman baru
 * tampil (sinyal dari `PageEnter`) atau navigasi kembali ke halaman yang tampil. State-nya
 * lokal di sini supaya `Layout` tidak ikut di-render ulang.
 */
export function PageLoadBar({ signal }: { signal: PageSignal }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const stopBefore = router.subscribe("onBeforeNavigate", (event) => {
      if (!event.pathChanged) return;
      if (event.toLocation.pathname === signal.shownPath) return;
      setPending(true);
    });
    const stopEntered = signal.subscribe(() => setPending(false));
    return () => {
      stopBefore();
      stopEntered();
    };
  }, [router, signal]);

  // Jaga-jaga kalau halaman tujuan tidak pernah menampilkan apa pun.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(false), 15000);
    return () => window.clearTimeout(timer);
  }, [pending]);

  if (!pending) return null;
  return (
    <div className="page-load-bar" aria-hidden="true">
      <span className="page-load-bar-fill" />
    </div>
  );
}

/** Kerangka abu-abu selama halaman pertama dimuat; tampil setelah 0.15s. */
export function PageSkeleton() {
  return (
    <div
      role="status"
      aria-label="Memuat halaman"
      data-route-pending=""
      className="page-skeleton mx-auto flex w-full max-w-5xl flex-col gap-4 p-4 sm:p-6"
    >
      <span className="page-skeleton-block h-7 w-2/5 rounded-lg" />
      <span className="page-skeleton-block h-4 w-3/5 rounded-md" />
      <span className="page-skeleton-block h-28 w-full rounded-2xl" />
      <span className="page-skeleton-block h-16 w-full rounded-2xl" />
      <span className="page-skeleton-block h-16 w-full rounded-2xl" />
    </div>
  );
}

/** Pemuat halaman publik (tanpa shell), sama seperti sebelumnya. */
export function PublicPageLoading() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-4">
        <div className="w-8 h-8 border-4 border-primary/20 border-t-primary rounded-full animate-spin" />
        <p className="text-label font-medium text-muted-foreground">
          Memuat halaman...
        </p>
      </div>
    </div>
  );
}

/**
 * `defaultPendingComponent` router: tampil selama modul halaman (React.lazy)
 * belum siap. Tanpa ini, Suspense bawaan router di `<Outlet />` akar tidak
 * menampilkan apa pun, dan kerangka di `Layout` tidak pernah terlihat.
 */
export function RoutePending() {
  const { pathname } = useLocation();
  return isPublicRoute(pathname) ? <PublicPageLoading /> : <PageSkeleton />;
}
