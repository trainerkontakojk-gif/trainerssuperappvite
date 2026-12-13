import { useRouter } from "@tanstack/react-router";
import type { PageSignal } from "./pageSignal";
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
 * Tiga bagian kecil, tanpa library animasi:
 * - `PageEnter`: isi halaman baru memudar masuk saat path berganti.
 * - `PageLoadBar`: garis tipis selama halaman baru masih dimuat.
 * - `PageSkeleton`: kerangka saat halaman pertama dimuat (fallback Suspense).
 */

const ENTER_DURATION_MS = 180;
const ENTER_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";
const ENTER_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "translateY(6px)" },
  { opacity: 1, transform: "none" },
];

function prefersReducedMotion() {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Taruh di dalam Suspense yang sama dengan `<Outlet />`. Efeknya baru jalan
 * saat halaman baru benar-benar tampil (ikut commit bersama halaman itu),
 * bukan saat navigasi dimulai. Halaman tidak di-mount ulang: yang dianimasikan
 * hanya elemen teratas halaman di `contentRef`, tanpa pembungkus tambahan.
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
  const previousPath = useRef<string | null>(null);
  const running = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const previous = previousPath.current;
    previousPath.current = pathname;
    signal.entered(pathname);
    // Muatan pertama tidak dianimasikan; kerangka sudah menjembatani.
    if (previous === null || previous === pathname) return;

    const content = contentRef.current;
    if (!content || prefersReducedMotion()) return;

    running.current.forEach((animation) => animation.cancel());
    running.current = Array.from(content.children)
      .filter(
        (child): child is HTMLElement =>
          child instanceof HTMLElement && typeof child.animate === "function",
      )
      .map((child) =>
        child.animate(ENTER_KEYFRAMES, {
          duration: ENTER_DURATION_MS,
          easing: ENTER_EASING,
        }),
      );
  }, [pathname, contentRef, signal]);

  useEffect(
    () => () => {
      running.current.forEach((animation) => animation.cancel());
    },
    [],
  );

  return null;
}

/**
 * Garis tipis di bawah header selama halaman baru dimuat. Tampil (setelah
 * jeda 0.15s di CSS) saat path mulai berganti, hilang saat halaman baru
 * tampil atau navigasi selesai, batal, atau dialihkan kembali. State-nya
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
    const stopResolved = router.subscribe("onResolved", () => {
      setPending(false);
    });
    const stopEntered = signal.subscribe(() => setPending(false));
    return () => {
      stopBefore();
      stopResolved();
      stopEntered();
    };
  }, [router, signal]);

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
