/** Bucket intensitas hasil turunan data, bukan ambang tetap. */
export type IntensityBucket = {
  label: string;
  min: number;
  max: number | null;
  level: 0 | 1 | 2 | 3 | 4;
};

/**
 * Susun bucket intensitas dari sebaran data tahun aktif, bukan ambang tetap.
 *
 * Bucket `0` selalu ada. Hari yang punya temuan dibagi memakai kuartil,
 * sehingga tiap warna mewakili porsi hari yang sebanding dan skalanya tetap
 * terbaca berapa pun volume temuannya. Ambang yang bertabrakan digabung supaya
 * tidak pernah muncul bucket kosong.
 */
export function buildIntensityBuckets(
  counts: readonly number[],
): IntensityBucket[] {
  const zero: IntensityBucket = { label: "0", min: 0, max: 0, level: 0 };

  const positive = counts.filter((count) => count > 0).sort((a, b) => a - b);
  if (positive.length === 0) return [zero];

  const min = positive[0];
  const max = positive[positive.length - 1];
  const cuts = [
    ...new Set(
      [
        quantile(positive, 0.25),
        quantile(positive, 0.5),
        quantile(positive, 0.75),
      ].filter((cut) => cut >= min && cut < max),
    ),
  ].sort((a, b) => a - b);

  const ranges: Array<{ min: number; max: number | null }> = [];
  let start = min;
  for (const cut of cuts) {
    if (cut < start) continue;
    ranges.push({ min: start, max: cut });
    start = cut + 1;
  }
  // Sisa di atas potongan terakhir menjadi bucket terbuka.
  if (start <= max) ranges.push({ min: start, max: null });

  return [
    zero,
    ...ranges.map((range, index) => {
      // Warna disebar merata sehingga bucket tertinggi selalu paling kuat.
      const level = (
        ranges.length === 1
          ? 4
          : Math.round((index / (ranges.length - 1)) * 3) + 1
      ) as IntensityBucket["level"];
      const label =
        range.max === null
          ? range.min === max
            ? `${range.min}`
            : `${range.min}+`
          : range.min === range.max
            ? `${range.min}`
            : `${range.min}–${range.max}`;
      return { label, min: range.min, max: range.max, level };
    }),
  ];
}

/** Kuantil "nearest-rank", dijaga tetap di dalam batas array. */
function quantile(sorted: readonly number[], fraction: number): number {
  const index = Math.min(
    sorted.length - 1,
    Math.floor(fraction * sorted.length),
  );
  return sorted[index];
}

/** Bucket yang memuat sebuah count. Rentang selalu menutup semua nilai. */
export function intensityBucketFor(
  count: number,
  buckets: readonly IntensityBucket[],
) {
  return (
    buckets.find(
      (bucket) =>
        count >= bucket.min && (bucket.max === null || count <= bucket.max),
    ) ?? buckets[buckets.length - 1]
  );
}
