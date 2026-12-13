import { useCountUp } from "@/hooks/useCountUp";

const INTEGER = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/**
 * Bilangan bulat yang menghitung naik ke `value` (lihat `useCountUp`).
 * Tanpa framer-motion, supaya halaman yang memakainya tidak memuat library
 * animasi. Impor langsung dari file ini, bukan dari `components/motion`.
 */
export function CountUp({
  value,
  format = (n) => INTEGER.format(n),
}: {
  value: number;
  format?: (n: number) => string;
}) {
  const shown = useCountUp(value);
  return <>{format(Math.round(shown))}</>;
}
