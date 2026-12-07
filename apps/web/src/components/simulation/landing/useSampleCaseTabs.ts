import {
  useCallback,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from "react";

/** Breakpoint `sm` Tailwind: di bawahnya daftar contoh jadi baris horizontal. */
const VERTICAL_QUERY = "(min-width: 640px)";

let verticalQuery: MediaQueryList | null = null;

/** Satu `MediaQueryList` untuk semua pemakai; dibuat saat pertama diminta. */
function getVerticalQuery() {
  verticalQuery ??= window.matchMedia(VERTICAL_QUERY);
  return verticalQuery;
}

function subscribeVertical(onChange: () => void) {
  const query = getVerticalQuery();
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isVertical() {
  return getVerticalQuery().matches;
}

/**
 * Pilihan contoh di "Contoh telaah" landing simulasi: satu tablist yang
 * vertikal di layar lebar dan baris horizontal yang bisa digeser di ponsel.
 * Pilihan mengikuti fokus; panah di kedua sumbu, Home, dan End berpindah tab.
 */
export function useSampleCaseTabs(count: number) {
  const baseId = useId();
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const vertical = useSyncExternalStore(
    subscribeVertical,
    isVertical,
    () => true,
  );

  const tabId = useCallback(
    (index: number) => `${baseId}-tab-${index}`,
    [baseId],
  );

  const select = useCallback((index: number, focus = false) => {
    setSelected(index);
    const tab = tabRefs.current[index];
    const list = tab?.parentElement;
    if (!tab || !list) return;
    if (focus) tab.focus({ preventScroll: true });
    if (list.scrollWidth <= list.clientWidth) return;

    const tabBounds = tab.getBoundingClientRect();
    const listBounds = list.getBoundingClientRect();
    const left = Math.min(0, tabBounds.left - listBounds.left);
    const right = Math.max(0, tabBounds.right - listBounds.right);
    list.scrollBy({ left: left || right, behavior: "instant" });
  }, []);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      // Pintasan browser (mis. Alt+Kiri untuk kembali) tidak diambil alih.
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const last = count - 1;
      const next = {
        ArrowDown: selected + 1,
        ArrowRight: selected + 1,
        ArrowUp: selected - 1,
        ArrowLeft: selected - 1,
        Home: 0,
        End: last,
      }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      select((next + count) % count, true);
    },
    [count, select, selected],
  );

  return {
    selected,
    select,
    onKeyDown,
    tabRefs,
    tabId,
    vertical,
    panelProps: {
      role: "tabpanel" as const,
      "aria-labelledby": tabId(selected),
      // Panel tidak berisi elemen yang bisa difokus.
      tabIndex: 0,
    },
  };
}
