import {
  useCallback,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

/** `framed`: daftar vertikal berbingkai (laptop). `plain`: chip mendatar (HP). */
export type SamplePreviewLayout = "framed" | "plain";

/**
 * Pilihan contoh di "Contoh telaah" landing simulasi: satu tablist yang
 * vertikal di laptop dan baris chip yang bisa digeser di HP.
 * Pilihan mengikuti fokus; panah di kedua sumbu, Home, dan End berpindah tab.
 */
export function useSampleCaseTabs(
  count: number,
  layout: SamplePreviewLayout = "framed",
) {
  const baseId = useId();
  const plain = layout === "plain";
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const tabId = useCallback(
    (index: number) => `${baseId}-tab-${index}`,
    [baseId],
  );

  const select = useCallback(
    (index: number, focus = false) => {
      setSelected(index);
      const tab = tabRefs.current[index];
      const list = tab?.parentElement;
      if (!tab || !list) return;
      if (focus) tab.focus({ preventScroll: true });
      if (list.scrollWidth <= list.clientWidth) return;

      const tabBounds = tab.getBoundingClientRect();
      const listBounds = list.getBoundingClientRect();
      // Chip HP (`px-4`) berhenti sejajar isi halaman, bukan di tepi layar.
      const edge = plain ? 16 : 0;
      const left = Math.min(0, tabBounds.left - listBounds.left - edge);
      const right = Math.max(0, tabBounds.right - listBounds.right + edge);
      list.scrollBy({ left: left || right, behavior: "instant" });
    },
    [plain],
  );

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
    plain,
    panelProps: {
      role: "tabpanel" as const,
      "aria-labelledby": tabId(selected),
      // Panel tidak berisi elemen yang bisa difokus.
      tabIndex: 0,
    },
  };
}
