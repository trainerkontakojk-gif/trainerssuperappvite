/**
 * After a redeploy, reloads a tab whose lazy chunks are gone. At most one reload
 * per build, so a second failure never loops.
 * Detail: docs/catatan-teknis/platform.md#muat-ulang-setelah-deploy
 */
const RELOADED_BUILD_KEY = "stale-chunk-reload:build";

function currentBuild(): string {
  const entry = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src*="/assets/"]',
  );
  return entry?.src ?? "";
}

function readReloadedBuild(): string | null {
  try {
    return sessionStorage.getItem(RELOADED_BUILD_KEY);
  } catch {
    return null;
  }
}

function rememberReloadedBuild(build: string): boolean {
  try {
    sessionStorage.setItem(RELOADED_BUILD_KEY, build);
    return true;
  } catch {
    return false;
  }
}

/**
 * Downloads started by pointing at a link (`preloadOnIntent.ts`). A stale
 * chunk found that way must not reload the page under the user's cursor; the
 * click that follows hits the same 404 and reloads then.
 */
let intentPreloads = 0;

export async function preloadWithoutReload(
  load: () => Promise<unknown>,
): Promise<void> {
  intentPreloads += 1;
  try {
    await load();
  } finally {
    intentPreloads -= 1;
  }
}

export function installStaleChunkReload(): void {
  window.addEventListener("vite:preloadError", (event) => {
    if (intentPreloads > 0) return;
    const build = currentBuild();
    if (!build || readReloadedBuild() === build) return;
    // Without storage the guard cannot hold, so do not risk a reload loop.
    if (!rememberReloadedBuild(build)) return;
    event.preventDefault();
    window.location.reload();
  });
}
