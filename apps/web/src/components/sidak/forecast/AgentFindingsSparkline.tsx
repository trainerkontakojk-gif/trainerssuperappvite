import { formatCount } from "../../../utils/forecastFormat";

const WIDTH = 112;
const HEIGHT = 28;
const PAD = 3;

/**
 * Grafik kecil temuan agen per bulan: garis aktual bertinta teks, lalu satu
 * segmen putus-putus ke prediksi. Satu seri, jadi tanpa legenda; nilainya
 * dibacakan lewat `aria-label`.
 */
export default function AgentFindingsSparkline({
  values,
  projected,
}: {
  values: number[];
  projected: number;
}) {
  const all = [...values, projected];
  const max = Math.max(1, ...all);
  const step = all.length > 1 ? (WIDTH - PAD * 2) / (all.length - 1) : 0;
  const point = (value: number, index: number) => ({
    x: PAD + index * step,
    y: HEIGHT - PAD - (value / max) * (HEIGHT - PAD * 2),
  });
  const actual = values.map(point);
  const last = actual.at(-1);
  const next = point(projected, values.length);
  const label = `Tren temuan per bulan: ${values
    .map(formatCount)
    .join(", ")}; prediksi ${formatCount(projected)}`;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      width={WIDTH}
      height={HEIGHT}
      className="shrink-0 overflow-visible"
    >
      {actual.length > 1 ? (
        <polyline
          points={actual.map(({ x, y }) => `${x},${y}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinejoin="round"
          strokeLinecap="round"
          className="text-foreground"
        />
      ) : null}
      {last ? (
        <>
          <line
            x1={last.x}
            y1={last.y}
            x2={next.x}
            y2={next.y}
            stroke="currentColor"
            strokeWidth={1.5}
            strokeDasharray="3 3"
            className="text-muted-foreground"
          />
          <circle cx={last.x} cy={last.y} r={2.5} className="fill-foreground" />
        </>
      ) : null}
      <circle
        cx={next.x}
        cy={next.y}
        r={2.5}
        strokeWidth={1.5}
        className="fill-background stroke-muted-foreground"
      />
    </svg>
  );
}
