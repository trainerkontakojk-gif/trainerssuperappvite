import type { AnyRouter } from "@tanstack/react-router";
import { isPreloadablePage } from "./lazyPage";
import { preloadWithoutReload } from "./stale-chunk-reload";

/**
 * Downloads a page's code when the user points at, touches, or tabs to an
 * internal link, before the click (`plans/markdown/pindah-halaman-cepat.md`).
 * Only the page modules are imported: no route guard runs and no data is
 * fetched, so nothing reaches Supabase or the API here.
 */
export function installPreloadOnIntent(router: AnyRouter): void {
  const started = new Set<string>();

  const preload = (target: EventTarget | null) => {
    if (!(target instanceof Element)) return;
    const link = target.closest("a[href]");
    if (!(link instanceof HTMLAnchorElement)) return;
    if (link.target && link.target !== "_self") return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname) return;
    if (started.has(url.pathname)) return;
    started.add(url.pathname);

    const [matched] = router.getMatchedRoutes(url.pathname);
    for (const route of matched) {
      const component: unknown = route.options.component;
      if (isPreloadablePage(component)) {
        preloadWithoutReload(component.preloadPage).catch(() => {
          // A failed download is retried on the next intent; the click
          // itself still loads the page (and reports a failure there).
          started.delete(url.pathname);
        });
      }
    }
  };

  const onIntent = (event: Event) => preload(event.target);
  document.addEventListener("pointerover", onIntent, { passive: true });
  document.addEventListener("touchstart", onIntent, { passive: true });
  document.addEventListener("focusin", onIntent);
}
