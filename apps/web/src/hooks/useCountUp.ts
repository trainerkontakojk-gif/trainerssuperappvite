import { useEffect, useRef, useState } from "react";
import { useMediaQuery } from "./useMediaQuery";

/** Sama dengan batas durasi animasi di `docs/design.md` §6 (maks. 0.6s). */
const DURATION_MS = 600;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Melambat di akhir (quart), tanpa memantul. */
const easeOutQuart = (t: number) => 1 - (1 - t) ** 4;

/**
 * Angka yang menghitung naik ke `target`: dari 0 saat pertama tampil, dari
 * angka yang sedang tampil saat `target` berubah. Dengan
 * `prefers-reduced-motion: reduce` selalu langsung `target`.
 *
 * Mengembalikan angka pecahan; pemanggil membulatkan saat memformat.
 */
export function useCountUp(target: number, duration = DURATION_MS): number {
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const [value, setValue] = useState(0);
  const shown = useRef(0);

  useEffect(() => {
    if (reduced || !Number.isFinite(target)) {
      shown.current = target;
      return;
    }
    const from = shown.current;
    let frame = 0;
    if (from === target) {
      // Mis. reduced motion baru saja dimatikan: tampilkan nilai yang sama.
      frame = requestAnimationFrame(() => setValue(target));
      return () => cancelAnimationFrame(frame);
    }
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const progress = Math.min(1, (now - start) / duration);
      const next =
        progress === 1
          ? target
          : from + (target - from) * easeOutQuart(progress);
      shown.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduced]);

  return reduced || !Number.isFinite(target) ? target : value;
}
