import { useEffect, useReducer, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  SIDAK_DURASI_BUCKETS,
  SIDAK_DURASI_REVIEW_BELOW_SECONDS,
  SIDAK_JAM_BUCKETS,
  SIDAK_TIME_SOURCE,
  type ServiceType,
  type SidakHeatmapTimeProfileResponse,
} from "@trainers/types";
import {
  fetchSidakHeatmapTimeProfile,
  type HeatmapFilters,
} from "../../lib/sidak-heatmap-client";
import { SERVICE_LABELS } from "../../lib/scoring";
import { buildIntensityBuckets } from "@trainers/types";
import { heatmapIntensityClasses } from "./SidakHeatmapCalendar";
import { WEEKDAY_FULL } from "./heatmap-insights";
import { InfoTip } from "./InfoTip";

const jamKeys = ["pagi", "siang", "sore", "luar"] as const;
const durationKeys = [
  "singkat",
  "sedang",
  "panjang",
  "sangat_panjang",
] as const;
const hours = [
  "<07",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "≥17",
] as const;
const number = new Intl.NumberFormat("id-ID");
const percent = new Intl.NumberFormat("id-ID", {
  style: "percent",
  maximumFractionDigits: 1,
});
const volumeNote =
  "Angka menunjukkan kapan temuan menumpuk, bukan tingkat kesalahan per jam. Tidak ada data jumlah layanan per jam sebagai pembanding.";
/** Warna segmen bar bertumpuk: netral bertingkat, karena kategori bukan intensitas. */
const SEGMENT_CLASS = [
  "bg-foreground",
  "bg-foreground/60",
  "bg-foreground/35",
  "bg-foreground/15",
] as const;

type Profile = SidakHeatmapTimeProfileResponse;
type State =
  | { status: "loading" }
  | { status: "ready"; data: Profile }
  | { status: "failed" };
type Action =
  { type: "retry" } | { type: "loaded"; data: Profile } | { type: "failed" };
function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "retry":
      return state.status === "failed" ? { status: "loading" } : state;
    case "loaded":
      return { status: "ready", data: action.data };
    case "failed":
      return { status: "failed" };
  }
}

// A context change starts a fresh request; a response for earlier filters can
// never render as the new service (including a rapidly changed count unit).
export function SidakHeatmapTimeProfile({
  onSelectService,
  ...filters
}: HeatmapFilters & {
  /** Bila ada, baris "Semua layanan" menjadi tombol yang memilih layanannya. */
  onSelectService?: (service: ServiceType) => void;
}) {
  const key = JSON.stringify([
    filters.year,
    filters.countBy,
    filters.serviceType,
    filters.agentId,
    filters.folderIds,
    filters.startMonth,
    filters.endMonth,
  ]);
  return (
    <TimeProfileRequest
      key={key}
      {...filters}
      onSelectService={onSelectService}
    />
  );
}

function TimeProfileRequest({
  year,
  countBy,
  serviceType,
  agentId,
  folderIds,
  startMonth,
  endMonth,
  onSelectService,
}: HeatmapFilters & { onSelectService?: (service: ServiceType) => void }) {
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const folderKeys = folderIds?.join(",");
  useEffect(() => {
    if (state.status !== "loading") return;
    const controller = new AbortController();
    fetchSidakHeatmapTimeProfile({
      year,
      countBy,
      serviceType,
      agentId,
      startMonth,
      endMonth,
      folderIds: folderKeys?.split(","),
      signal: controller.signal,
    }).then(
      (data) => {
        if (!controller.signal.aborted) dispatch({ type: "loaded", data });
      },
      () => {
        if (!controller.signal.aborted) dispatch({ type: "failed" });
      },
    );
    return () => controller.abort();
  }, [
    year,
    countBy,
    serviceType,
    agentId,
    folderKeys,
    startMonth,
    endMonth,
    state.status,
  ]);

  return (
    <section
      aria-label="Profil waktu temuan"
      className="min-w-0 space-y-6 rounded-xl border border-border bg-surface p-4 sm:p-5"
    >
      {state.status === "loading" && (
        <p role="status" className="text-sm text-muted-foreground">
          Memuat profil waktu temuan…
        </p>
      )}
      {state.status === "failed" && (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-foreground">
            Gagal memuat jam dan durasi temuan.
          </p>
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => dispatch({ type: "retry" })}
          >
            Coba lagi
          </Button>
        </div>
      )}
      {state.status === "ready" && (
        <TimeProfileContent
          data={state.data}
          onSelectService={onSelectService}
        />
      )}
    </section>
  );
}

function TimeProfileContent({
  data,
  onSelectService,
}: {
  data: Profile;
  onSelectService?: (service: ServiceType) => void;
}) {
  const service = data.serviceType;
  const source = service ? SIDAK_TIME_SOURCE[service] : null;
  if (source?.kind === "none") {
    return (
      <div className="space-y-1">
        <h3 className="font-display text-base font-bold tracking-tight">
          Analisa jam tidak dipakai untuk layanan ini
        </h3>
        <p className="text-sm text-muted-foreground">{source.reason}.</p>
      </div>
    );
  }
  const hours = data.hours;
  return (
    <>
      {hours && source?.kind === "jam" && (
        <div className="min-w-0 space-y-4">
          <div className="space-y-1">
            <SectionTitle info={volumeNote}>{hours.label}</SectionTitle>
            <p className="text-sm text-fg2">
              Jam WIB {source.meaning}.
              {service === "pencatatan" &&
                " Jam tiket dibuat mendekati waktu pencatatan, bukan saat layanan diterima."}
            </p>
          </div>
          <HourMatrix cells={hours.cells} />
          <StackedShare
            entries={jamKeys.map((key) => ({
              ...SIDAK_JAM_BUCKETS[key],
              count: hours.buckets[key],
            }))}
            total={hours.total}
          />
          <MissingLine
            empty={hours.total === 0}
            emptyText="Belum ada temuan dengan jam pada pilihan ini."
            missing={hours.missingTime}
          />
        </div>
      )}
      {data.hoursByService && (
        <HoursByService
          rows={data.hoursByService}
          onSelectService={onSelectService}
        />
      )}
      {data.durations && (
        <CallDurations
          durations={data.durations}
          collapsed={source?.kind !== "durasi"}
        />
      )}
    </>
  );
}

function SectionTitle({
  info,
  infoLabel = "Tentang angka jam",
  children,
}: {
  info: string;
  infoLabel?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <h3 className="font-display text-base font-bold tracking-tight">
        {children}
      </h3>
      <InfoTip label={infoLabel}>{info}</InfoTip>
    </div>
  );
}

function MissingLine({
  empty,
  emptyText,
  missing,
}: {
  empty: boolean;
  emptyText: string;
  missing: number;
}) {
  return (
    <p className="text-sm text-muted-foreground">
      {empty && `${emptyText} `}
      Belum diisi:{" "}
      <strong className="font-mono font-semibold text-foreground tabular-nums">
        {number.format(missing)}
      </strong>
    </p>
  );
}

/**
 * "Semua layanan": arti jam berbeda per layanan, jadi tiap layanan punya bar
 * sendiri dan hitungannya tidak digabung. Legenda kategori ditulis sekali.
 */
function HoursByService({
  rows,
  onSelectService,
}: {
  rows: NonNullable<Profile["hoursByService"]>;
  onSelectService?: (service: ServiceType) => void;
}) {
  return (
    <div className="min-w-0 space-y-4">
      <SectionTitle
        info={`${volumeNote} Arti jam berbeda antar layanan, jadi hitungannya tidak digabung.`}
      >
        Per jam
      </SectionTitle>
      <ShareLegend entries={jamKeys.map((key) => SIDAK_JAM_BUCKETS[key])} />
      <ul aria-label="Jam per layanan" className="-mx-2 flex flex-col">
        {rows.map((row) => {
          const content = (
            <>
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-semibold text-foreground">
                  {SERVICE_LABELS[row.serviceType]}
                </span>
                <span className="truncate text-xs text-muted-foreground">
                  {row.label}
                </span>
              </span>
              <ShareBar
                entries={jamKeys.map((key) => ({
                  label: SIDAK_JAM_BUCKETS[key].label,
                  count: row.buckets[key],
                }))}
                total={row.total}
              />
              <span className="text-right text-xs text-muted-foreground tabular-nums">
                {row.missingTime > 0
                  ? `${number.format(row.missingTime)} belum diisi`
                  : ""}
              </span>
            </>
          );
          const rowClass =
            "grid w-full grid-cols-[minmax(6rem,9rem)_minmax(0,1fr)_6.5rem] items-center gap-3 rounded-lg px-2 py-2 text-left";
          return (
            <li key={row.serviceType}>
              {onSelectService ? (
                <button
                  type="button"
                  onClick={() => onSelectService(row.serviceType)}
                  className={`${rowClass} min-h-[44px] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring active:scale-[0.99] motion-reduce:transition-none`}
                >
                  {content}
                </button>
              ) : (
                <div className={rowClass}>{content}</div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-muted-foreground">
        Call memakai durasi; Email, CSO, dan BKO tanpa analisa jam.
      </p>
    </div>
  );
}

/**
 * Durasi hanya ada untuk Call. Saat Call dipilih, durasi adalah isi utama dan
 * langsung terbuka; di "Semua layanan" ia dilipat di bawah bar jam, dengan
 * jumlah yang perlu dicek tetap terlihat di ringkasannya.
 */
function CallDurations({
  durations,
  collapsed,
}: {
  durations: NonNullable<Profile["durations"]>;
  collapsed: boolean;
}) {
  const call = SIDAK_TIME_SOURCE.call;
  const title = call.kind === "durasi" ? call.label : "Durasi panggilan";
  const review = (
    <>
      &lt; {SIDAK_DURASI_REVIEW_BELOW_SECONDS / 60} menit perlu dicek:{" "}
      <strong className="font-mono font-semibold text-foreground tabular-nums">
        {number.format(durations.reviewBelowOneMinute)}
      </strong>
    </>
  );
  const share = (
    <StackedShare
      entries={durationKeys.map((key) => ({
        ...SIDAK_DURASI_BUCKETS[key],
        count: durations.buckets[key],
      }))}
      total={durations.total}
    />
  );
  const missing = (
    <MissingLine
      empty={durations.total === 0}
      emptyText="Belum ada temuan dengan durasi pada pilihan ini."
      missing={durations.missingDuration}
    />
  );
  if (!collapsed) {
    return (
      <div className="space-y-4">
        <div className="space-y-1">
          <SectionTitle
            info="Hanya panggilan yang punya temuan, bukan seluruh panggilan."
            infoLabel="Tentang angka durasi"
          >
            {title}
          </SectionTitle>
          <p className="text-sm text-fg2">{review} (termasuk Singkat).</p>
        </div>
        <div className="space-y-4">
          {share}
          {missing}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h3 className="font-display text-base font-bold tracking-tight">
          {title}
        </h3>
        <span className="text-sm text-muted-foreground">Call</span>
        <span className="text-sm text-muted-foreground sm:ml-auto">
          {review}
        </span>
      </div>
      {missing}
      <details className="group">
        <summary className="-mx-2 inline-flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-lg px-2 text-sm font-medium text-fg2 hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <span
            aria-hidden="true"
            className="size-1.5 -rotate-45 border-r-[1.5px] border-b-[1.5px] border-current transition-transform group-open:rotate-45 motion-reduce:transition-none"
          />
          Lihat rincian durasi
        </summary>
        <div className="pt-2">{share}</div>
      </details>
    </div>
  );
}

/** Bar bertumpuk tanpa teks; pembaca layar mendapat rinciannya. */
function ShareBar({
  entries,
  total,
  srSummary = true,
}: {
  entries: { label: string; count: number }[];
  total: number;
  /** Matikan bila rincian yang sama sudah tertulis di sebelahnya. */
  srSummary?: boolean;
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <span
        aria-hidden="true"
        className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-muted forced-color-adjust-none"
      >
        {total > 0 &&
          entries.map(({ label, count }, index) =>
            count > 0 ? (
              <span
                key={label}
                className={SEGMENT_CLASS[index]}
                style={{ flexGrow: count }}
              />
            ) : null,
          )}
      </span>
      {srSummary && (
        <span className="sr-only">
          {total > 0
            ? entries
                .map(({ label, count }) => `${label} ${number.format(count)}`)
                .join(", ")
            : "Belum ada temuan"}
        </span>
      )}
    </span>
  );
}

function ShareLegend({
  entries,
}: {
  entries: { label: string; range: string }[];
}) {
  return (
    <ul
      aria-label="Kategori jam"
      className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg2"
    >
      {entries.map(({ label, range }, index) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`size-2 rounded-[2px] forced-color-adjust-none ${SEGMENT_CLASS[index]}`}
          />
          <span className="font-medium text-foreground">{label}</span>
          <span className="text-muted-foreground">{range}</span>
        </li>
      ))}
    </ul>
  );
}

/** Bar bertumpuk dengan legenda lengkap: kategori, rentang, jumlah, porsi. */
function StackedShare({
  entries,
  total,
}: {
  entries: { label: string; range: string; count: number }[];
  total: number;
}) {
  return (
    <div className="space-y-3">
      <ShareBar entries={entries} total={total} srSummary={false} />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {entries.map(({ label, range, count }, index) => (
          <div key={label} className="flex min-w-0 flex-col gap-0.5">
            <dt className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <span
                aria-hidden="true"
                className={`size-2 shrink-0 rounded-[2px] forced-color-adjust-none ${SEGMENT_CLASS[index]}`}
              />
              <span>{label}</span>
            </dt>
            <dd className="text-xs text-muted-foreground">{range}</dd>
            <dd className="text-sm tabular-nums">
              <span className="font-mono font-semibold text-foreground">
                {number.format(count)}
              </span>{" "}
              <span className="text-muted-foreground">
                ({percent.format(total ? count / total : 0)})
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function ScrollableTable({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <>
      <p className="mb-1 text-xs text-muted-foreground sm:hidden">
        Geser tabel untuk melihat kolom lainnya.
      </p>
      <div
        role="region"
        aria-label={`Area gulir: ${label}`}
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-md focus-visible:outline-2 focus-visible:outline-ring"
      >
        <table aria-label={label} className="w-full min-w-max text-sm">
          {children}
        </table>
      </div>
    </>
  );
}

function HourMatrix({
  cells,
}: {
  cells: NonNullable<Profile["hours"]>["cells"];
}) {
  const matrix = WEEKDAY_FULL.map(() => hours.map(() => 0));
  for (const { weekday, hour, count } of cells) {
    const column = hour < 7 ? 0 : hour >= 17 ? 11 : hour - 6;
    matrix[weekday - 1]![column]! += count;
  }
  const intensity = buildIntensityBuckets(matrix.flat());
  return (
    <ScrollableTable label="Temuan per hari dan jam">
      <thead className="text-muted-foreground">
        <tr>
          <th
            scope="col"
            className="sticky left-0 bg-surface px-2 py-2 text-left"
          >
            Hari / WIB
          </th>
          {hours.map((hour) => (
            <th
              key={hour}
              scope="col"
              className="min-w-9 px-1 py-2 text-center font-medium tabular-nums"
            >
              {hour}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {WEEKDAY_FULL.map((day, index) => (
          <tr key={day}>
            <th
              scope="row"
              className="sticky left-0 bg-surface px-2 py-1 text-left font-medium"
            >
              {day}
            </th>
            {matrix[index]!.map((count, column) => (
              <td key={hours[column]} className="px-0.5 py-0.5 text-center">
                <span
                  className={`block rounded px-1 py-1 font-medium tabular-nums ${heatmapIntensityClasses(count, intensity)}`}
                >
                  {number.format(count)}
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </ScrollableTable>
  );
}
