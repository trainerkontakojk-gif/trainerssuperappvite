import type { CSSProperties } from "react";

/**
 * Urutan baris untuk kelas `.motion-row` (`index.css`): baris ke-`index`
 * muncul 40 ms setelah baris sebelumnya, dibatasi 8 baris. Pakai bersama
 * `className="motion-row"`.
 */
export function rowMotion(index: number): CSSProperties {
  return { "--i": index } as CSSProperties;
}
