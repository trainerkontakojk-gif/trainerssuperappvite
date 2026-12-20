import { lazy, type ComponentType } from "react";

/**
 * Imports a page's code before it is shown (`lib/preloadOnIntent.ts`). Not
 * named `preload`: TanStack Router awaits a component's `preload` while
 * loading a route, which would change how page transitions wait today.
 */
export type PreloadablePage = { preloadPage: () => Promise<void> };

/**
 * `React.lazy` that also keeps its import as `preloadPage`, so the page's code can
 * be downloaded while the user points at or touches a link to it. The browser
 * imports each module once, so a later render reuses the same download.
 */
export function lazyPage<T extends ComponentType<any>>(
  load: () => Promise<{ default: T }>,
) {
  const preloadPage = () => load().then(() => undefined);
  return Object.assign(lazy(load), { preloadPage });
}

export function isPreloadablePage(value: unknown): value is PreloadablePage {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as Partial<PreloadablePage>).preloadPage === "function"
  );
}
