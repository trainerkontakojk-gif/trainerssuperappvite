import { useEffect, useRef, useState, type PointerEvent } from "react";

export type ChartPoint = { label: string; value: number; partial?: boolean };

const NUMBER = new Intl.NumberFormat("id-ID");
const PAD = { left: 40, right: 20, top: 16, bottom: 28 };

/** Kelipatan sumbu Y yang rapi untuk nilai maksimum `max`. */
function yScale(max: number) {
  const step =
    max > 200 ? 100 : max > 100 ? 50 : max > 40 ? 20 : max > 10 ? 5 : 2;
  const top = Math.max(step, Math.ceil((max * 1.15) / step) * step);
  const ticks: number[] = [];
  for (let t = 0; t <= top; t += step) ticks.push(t);
  return { top, ticks };
}

/**
 * Tren temuan per bulan: garis lurus antarbulan, bulan terakhir
 * disorot beserta angkanya, dan satu titik proyeksi putus-putus bila ada.
 * SVG-nya dekoratif; data yang sama tersedia sebagai tabel untuk pembaca
 * layar.
 */
export function TrendChart({
  points,
  projection,
}: {
  points: ChartPoint[];
  projection: ChartPoint | null;
}) {
  const hostRef = useRef<HTMLElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  const normalizeLabel = (label: string) => label.replace(/^Agt /, "Agu ");
  const labels = [...new Set([...points, ...(projection ? [projection] : [])]
    .map((point) => normalizeLabel(point.label)))];
  const actual = points.filter((point) => !point.partial);
  const pointIndex = (point: ChartPoint) => labels.indexOf(normalizeLabel(point.label));
  const forecastIndex = projection ? pointIndex(projection) : -1;
  const height = width < 520 ? 200 : 240;
  const { top, ticks } = yScale(Math.max(0, ...points.map((p) => p.value), projection?.value ?? 0));
  const span = Math.max(1, labels.length - 1);
  const x = (i: number) =>
    labels.length === 1
      ? (PAD.left + width - PAD.right) / 2
      : PAD.left + (i * (width - PAD.left - PAD.right)) / span;
  const y = (v: number) =>
    PAD.top + (height - PAD.top - PAD.bottom) * (1 - v / top);
  const base = y(0);
  const lastPoint = actual.at(-1);
  const last = lastPoint ? pointIndex(lastPoint) : -1;
  // Label sumbu X: tanpa tahun bila sempit, dan dijarangkan bila masih rapat.
  const slot = (width - PAD.left - PAD.right) / span;
  const shortLabels = slot < 60;
  const labelEvery = Math.max(1, Math.ceil((shortLabels ? 32 : 56) / slot));

  const line = actual
    .map((point, i) => `${i ? "L" : "M"}${x(pointIndex(point))} ${y(point.value)}`)
    .join(" ");
  // Kunci animasi: garis digambar ulang hanya bila datanya berubah.
  const seriesKey = actual.map((p) => `${p.label}:${p.value}`).join("|");

  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const vx = ((event.clientX - rect.left) / rect.width) * width;
    let best = 0;
    labels.forEach((_, i) => {
      if (Math.abs(x(i) - vx) < Math.abs(x(best) - vx)) best = i;
    });
    setActive(best);
  };

  const activeActual = points.find((point) => pointIndex(point) === active);
  const activeProjection = forecastIndex === active ? projection : null;
  const activePoint = activeActual ?? activeProjection;
  const edgeAlign = (i: number) =>
    i === 0 ? "start" : i === labels.length - 1 ? "end" : undefined;

  return (
    <figure ref={hostRef} className="home-chart">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        onPointerMove={onMove}
        onPointerLeave={() => setActive(null)}
      >

        {ticks.map((t) => (
          <g key={t}>
            <line
              className={t === 0 ? "home-chart-base" : "home-chart-grid"}
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t)}
              y2={y(t)}
            />
            <text
              className="home-chart-axis"
              x={PAD.left - 10}
              y={y(t) + 4}
              textAnchor="end"
            >
              {NUMBER.format(t)}
            </text>
          </g>
        ))}

        {projection && last >= 0 && (
          <rect
            className="home-chart-future"
            x={x(last)}
            y={PAD.top}
            width={width - PAD.right - x(last)}
            height={base - PAD.top}
          />
        )}

        {labels.map((label, i) =>
          (labels.length - 1 - i) % labelEvery === 0 ? (
            <text
              key={label}
              className="home-chart-axis"
              data-active={active === i || undefined}
              x={x(i)}
              y={height - 6}
              textAnchor="middle"
            >
              {shortLabels ? label.split(" ")[0] : label}
            </text>
          ) : null,
        )}

        {activePoint && (
          <line
            className="home-chart-cursor"
            x1={x(active!)}
            x2={x(active!)}
            y1={PAD.top}
            y2={base}
          />
        )}

        <g key={seriesKey}>
          <path className="home-chart-line" d={line} pathLength={1} />
        </g>

        {projection && lastPoint && (
          <path
            className="home-chart-projection"
            d={`M${x(last)} ${y(lastPoint.value)} L${x(forecastIndex)} ${y(projection.value)}`}
          />
        )}
        {projection && (
          <>
            <rect
              className="home-chart-projection-dot"
              x={x(forecastIndex) - 4}
              y={y(projection.value) - 4}
              width={8}
              height={8}
            />
            {!activeProjection && (
              <text
                className="home-chart-axis"
                x={x(forecastIndex)}
                y={y(projection.value) - 12}
                textAnchor="middle"
              >
                {NUMBER.format(projection.value)}
              </text>
            )}
          </>
        )}

        {points.filter((point) => point.partial).map((point) => (
          <rect
            key={point.label}
            className="home-chart-partial-dot"
            x={x(pointIndex(point)) - 4}
            y={y(point.value) - 4}
            width={8}
            height={8}
            fill="var(--surface)"
            stroke="currentColor"
            strokeWidth={1.5}
          />
        ))}
        {activeActual && !activeActual.partial && active !== last && (
          <rect
            className="home-chart-dot"
            x={x(active!) - 4}
            y={y(activeActual.value) - 4}
            width={8}
            height={8}
          />
        )}
        {lastPoint && (
          <rect
            className="home-chart-dot home-chart-dot-last"
            x={x(last) - 4}
            y={y(lastPoint.value) - 4}
            width={8}
            height={8}
          />
        )}
      </svg>

      {lastPoint && active === null && (
        <div
          className="home-chart-end"
          data-align={edgeAlign(last)}
          style={{
            left: `${(x(last) / width) * 100}%`,
            top: `${(y(lastPoint.value) / height) * 100}%`,
          }}
        >
          {NUMBER.format(lastPoint.value)}
        </div>
      )}

      {activePoint && (
        <div
          role="tooltip"
          className="home-chart-tip"
          data-align={edgeAlign(active!)}
          style={{
            left: `${(x(active!) / width) * 100}%`,
            top: `${(y(activePoint.value) / height) * 100}%`,
          }}
        >
          {activePoint.label}
          {activeActual?.partial ? " (berjalan)" : !activeActual ? " (proyeksi)" : ""},{" "}
          {NUMBER.format(activePoint.value)} temuan
          {activeActual && activeProjection && (
            <span className="block">Proyeksi, {NUMBER.format(activeProjection.value)} temuan</span>
          )}
        </div>
      )}
      <table className="sr-only">
        <caption>Temuan per bulan</caption>
        <tbody>
          {points.map((p, i) => (
            <tr key={`${p.label}-${i}`}>
              <th scope="row">{p.label}{p.partial ? " (berjalan)" : ""}</th>
              <td>{p.value}</td>
            </tr>
          ))}
          {projection && (
            <tr data-projection="">
              <th scope="row">{projection.label} (proyeksi)</th>
              <td>{projection.value}</td>
            </tr>
          )}
        </tbody>
      </table>
    </figure>
  );
}
