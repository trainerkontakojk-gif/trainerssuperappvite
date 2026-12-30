import { useRef, useState } from "react";

interface OpenWindow {
  id: number;
  /** Urutan dokumen yang sedang tampil. */
  index: number;
}

/** Daftar jendela yang terbuka; yang terakhir ada paling depan. */
export function useDocumentWindows() {
  const [windows, setWindows] = useState<readonly OpenWindow[]>([]);
  const nextId = useRef(0);
  const raise = (id: number) =>
    setWindows((list) => {
      const found = list.find((item) => item.id === id);
      return !found || list.at(-1) === found
        ? list
        : [...list.filter((item) => item !== found), found];
    });
  return {
    windows,
    raise,
    open: (index: number) => {
      const shown = windows.find((item) => item.index === index);
      if (shown) return raise(shown.id);
      const id = nextId.current++;
      setWindows((list) => [...list, { id, index }]);
    },
    close: (id: number) =>
      setWindows((list) => list.filter((item) => item.id !== id)),
    show: (id: number, index: number) =>
      setWindows((list) =>
        list.map((item) => (item.id === id ? { id, index } : item)),
      ),
  };
}
