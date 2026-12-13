/**
 * Bagian dari transisi antar halaman (`PageTransition.tsx`).
 */

/**
 * Penghubung `PageEnter` (di dalam Suspense halaman) dan `PageLoadBar` (di
 * luar). Dibuat sekali per shell.
 */
export function createPageSignal() {
  let shownPath: string | null = null;
  const listeners = new Set<() => void>();
  return {
    /** Path halaman yang sedang tampil di layar. */
    get shownPath() {
      return shownPath;
    },
    entered(path: string) {
      shownPath = path;
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type PageSignal = ReturnType<typeof createPageSignal>;
