import { Link } from "@tanstack/react-router";
import { isRunningPeriod } from "./homeTrendSentence";
import { serviceLabel, type TrendData } from "./useDashboardTrend";

const NUMBER = new Intl.NumberFormat("id-ID");

interface Row {
  service: string;
  /** Temuan layanan ini pada periode terakhir di rentang. */
  value: number;
  /** Perubahan persen vs periode sebelumnya; null bila tidak bisa dibanding. */
  change: number | null;
}

function changeLabel(change: number | null) {
  if (change === null) return "—";
  const rounded = Math.round(change);
  if (rounded === 0) return "tetap";
  return `${rounded > 0 ? "+" : "−"}${Math.abs(rounded)}%`;
}

function changeTone(change: number | null) {
  if (change === null) return undefined;
  const rounded = Math.round(change);
  if (rounded > 0) return "home-bad";
  if (rounded < 0) return "home-good";
  return undefined;
}

/**
 * Temuan per layanan pada **periode selesai terakhir** di rentang yang sama dengan
 * kartu tren, dan perubahannya vs periode sebelumnya. Layanan
 * yang naik paling tajam (≥5%) memimpin kalimat dan tautan SIDAK.
 */
export function ServiceBreakdown({ trend }: { trend: TrendData }) {
  const labels = trend.labels;
  // Periode berjalan belum penuh, jadi tidak dibandingkan (sama dengan SIDAK).
  const skipRunning = labels.length > 1 && isRunningPeriod(labels.at(-1)!);
  const latestIndex = labels.length - (skipRunning ? 2 : 1);
  const previousIndex = latestIndex - 1;
  const latestLabel = labels[latestIndex];
  const previousLabel = labels[previousIndex];
  const activeServices = trend.activeServices.filter(
    (service) => trend.serviceData[service] !== undefined,
  );
  const valueAt = (service: string, index: number) =>
    index >= 0 ? (trend.serviceData[service]?.[index] ?? 0) : 0;

  const total = activeServices.reduce(
    (sum, service) => sum + valueAt(service, latestIndex),
    0,
  );
  const rows: Row[] = activeServices
    .map((service) => {
      const value = valueAt(service, latestIndex);
      const previous = valueAt(service, previousIndex);
      // Perubahan hanya dihitung bila periode pembanding punya temuan.
      const change =
        previousIndex >= 0 && previous > 0
          ? ((value - previous) / previous) * 100
          : null;
      return {
        service,
        value,
        change,
      };
    })
    .filter((row) => row.value > 0 || valueAt(row.service, previousIndex) > 0)
    .sort((a, b) => b.value - a.value);
  const riser = rows
    .filter((row) => row.change !== null && row.change >= 5)
    .sort(
      (a, b) =>
        b.change! - a.change! ||
        serviceLabel(a.service).localeCompare(serviceLabel(b.service), "id"),
    )[0];

  return (
    <section
      aria-labelledby="home-services-title"
      className="home-panel home-bars"
    >
      <h2 id="home-services-title" className="home-section-title">
        Temuan per layanan
      </h2>
      <p className="home-section-sub">
        {latestLabel
          ? `${NUMBER.format(total)} temuan pada ${latestLabel}${previousLabel ? `, dibanding ${previousLabel}` : ""}`
          : "Belum ada periode QA"}
      </p>
      {rows.length > 0 ? (
        <ul className="home-bar-list">
          {rows.map((row) => {
            const label = serviceLabel(row.service);
            const change = changeLabel(row.change);
            return (
              <li key={row.service} className="home-bar-row">
                <span className="home-bar-name">{label}</span>
                <span className="home-bar-value">
                  {NUMBER.format(row.value)}
                </span>
                <span
                  className={`home-bar-change ${changeTone(row.change) ?? ""}`.trim()}
                  title={
                    row.change === null
                      ? "Belum ada periode pembanding"
                      : `Dibanding ${previousLabel ?? "periode sebelumnya"}`
                  }
                >
                  {change}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-4 text-label text-fg2">
          Belum ada temuan pada periode ini.
        </p>
      )}
      {riser && (
        <p className="home-bars-note">
          {serviceLabel(riser.service)} naik paling tajam.
        </p>
      )}
      <Link
        to={"/sidak" as any}
        search={(riser ? { layanan: riser.service } : {}) as any}
        className="home-link home-bars-link"
      >
        {riser
          ? `Buka SIDAK untuk ${serviceLabel(riser.service)}`
          : "Buka Dashboard SIDAK"}
      </Link>
    </section>
  );
}
