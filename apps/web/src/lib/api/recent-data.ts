import { useAuthStore } from "../../store/authStore";

/**
 * Recently loaded API data, kept so a page opened again shows it at once while
 * a fresh request runs (`useApi` with `reuseRecent`). Memory only: never
 * written to localStorage, gone on reload, grouped per signed-in account and
 * cleared on logout (`clearAuthLocalState`).
 */

const MAX_AGE_MS = 10 * 60 * 1000;
const MAX_ENTRIES = 60;

type Entry = { data: unknown; savedAt: number };

const entries = new Map<string, Entry>();

function keyFor(path: string): string | null {
  const userId = useAuthStore.getState().session?.user?.id;
  return userId ? `${userId} ${path}` : null;
}

export function readRecentData<T>(path: string): T | undefined {
  const key = keyFor(path);
  if (!key) return undefined;
  const entry = entries.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.savedAt > MAX_AGE_MS) {
    entries.delete(key);
    return undefined;
  }
  return entry.data as T;
}

export function saveRecentData(path: string, data: unknown): void {
  const key = keyFor(path);
  if (!key) return;
  entries.delete(key);
  entries.set(key, { data, savedAt: Date.now() });
  while (entries.size > MAX_ENTRIES) {
    const oldest = entries.keys().next().value;
    if (oldest === undefined) break;
    entries.delete(oldest);
  }
}

export function clearRecentData(): void {
  entries.clear();
}
