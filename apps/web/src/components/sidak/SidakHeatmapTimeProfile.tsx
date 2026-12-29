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
  "Jumlah temuan, bukan tingkat kesalahan per jam, karena jumlah layanan per jam tidak tercatat.";
/** Warna segmen bar bertumpuk: netral bertingkat, karena kategori bukan intensitas. */
const SEGMENT_CLASS = [
  "bg-foreground",
  "bg-foreground/65",
  "bg-foreground/40",
  "bg-foreground/20",
] as const;
/**
 * Batas tipis di tiap segmen/swatch agar segmen paling terang tetap terlihat di
 * atas trek, dan garis sistem di forced colors (segmen adalah data).
 */
const SEGMENT_EDGE =
  "ring-1 ring-inset ring-foreground/30 forced-color-adjust-none forced-colors:border forced-colors:border-[CanvasText]";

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
/**
 * `view` membatasi isi ke satu bagian (jam atau durasi) untuk tab dashboard;
 * tanpa `view` keduanya tampil. `bare` melepas bingkai kartu saat komponen
 * sudah berada di dalam panel.
 */
type TimeProfileDisplay = {
  /** Bila ada, baris "Semua layanan" menjadi tombol yang memilih layanannya. */
  onSelectService?: (service: ServiceType) => void;
  view?: "jam" | "durasi";
  bare?: boolean;
};

export function SidakHeatmapTimeProfile({
  onSelectService,
  view,
  bare,
  ...filters
}: HeatmapFilters & TimeProfileDisplay) {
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
      view={view}
      bare={bare}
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
  view,
  bare,
}: HeatmapFilters & TimeProfileDisplay) {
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
    <div
      role="group"
      aria-label="Profil waktu temuan"
      className={
        bare
          ? "min-w-0 space-y-6"
          : "min-w-0 space-y-6 rounded-xl border border-border bg-surface p-4 sm:p-5"
      }
    >
      {state.status === "loading" && (
        <p className="text-label text-muted-foreground">
          Memuat profil waktu temuan…
        </p>
      )}
      {state.status === "failed" && (
        <div role="alert" className="space-y-2">
          <p className="text-label text-foreground">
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
          view={view}
        />
      )}
    </div>
  );
}

function TimeProfileContent({
  data,
  onSelectService,
  view,
}: {
  data: Profile;
  onSelectService?: (service: ServiceType) => void;
  view?: "jam" | "durasi";
}) {
  const showJam = view !== "durasi";
  const showDurasi = view !== "jam";
  const service = data.serviceType;
  const source = service ? SIDAK_TIME_SOURCE[service] : null;
  if (source?.kind === "none") {
    return (
      <div className="space-y-1">
        <h3 className="font-display text-body font-bold tracking-tight">
          Analisa jam tidak dipakai untuk layanan ini
        </h3>
        <p className="text-label text-muted-foreground">{source.reason}.</p>
      </div>
    );
  }
  const hours = data.hours;
  return (
    <>
      {showJam && hours && source?.kind === "jam" && (
        <div className="min-w-0 space-y-4">
          <div className="space-y-1">
            <SectionTitle info={volumeNote}>{hours.label}</SectionTitle>
            <p className="text-label text-fg2">
              Jam WIB {source.meaning}.
              {service === "pencatatan" &&
                " Jam tiket dibuat mendekati waktu pencatatan, bukan saat layanan diterima."}
            </p>
          </div>
          <HourMatrix cells={hours.cells} />
          <BucketBars
            label="Temuan per kategori jam"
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
      {showJam && data.hoursByService && (
        <HoursByService
          rows={data.hoursByService}
          onSelectService={onSelectService}
        />
      )}
      {showDurasi && data.durations && (
        <CallDurations
          durations={data.durations}
          alongsideHours={showJam && source?.kind !== "durasi"}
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
      <h3 className="font-display text-body font-bold tracking-tight">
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
    <p className="text-label text-muted-foreground">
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
 * sendiri dan hitungannya tidak digabung. Legenda kategori ditulis sekali;
 * angka tiap kategori tertulis di bawah bar.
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
      <ul
        role="list"
        aria-label="Jam per layanan"
        className="-mx-2 flex flex-col"
      >
        {rows.map((row) => {
          const content = (
            <>
              <span className="flex min-w-0 flex-col">
                <span className="text-label font-semibold text-foreground">
                  {SERVICE_LABELS[row.serviceType]}
                </span>
                <span className="truncate text-caption text-muted-foreground">
                  {row.label}
                </span>
              </span>
              <span className="flex min-w-0 flex-col gap-1.5">
                <ShareBar
                  counts={jamKeys.map((key) => row.buckets[key])}
                  total={row.total}
                />
                <span className="flex flex-wrap gap-x-3 text-caption text-fg2 tabular-nums">
                  {row.total > 0 ? (
                    jamKeys.map((key, index) => (
                      <span
                        key={key}
                        className="inline-flex items-center gap-1"
                      >
                        <span
                          aria-hidden="true"
                          className={`size-2 rounded-[2px] ${SEGMENT_CLASS[index]} ${SEGMENT_EDGE}`}
                        />
                        <span className="sr-only">
                          {SIDAK_JAM_BUCKETS[key].label}
                        </span>
                        {number.format(row.buckets[key])}
                      </span>
                    ))
                  ) : (
                    <span className="text-muted-foreground">
                      Belum ada temuan berjam
                    </span>
                  )}
                </span>
              </span>
              <span className="text-right text-caption text-muted-foreground tabular-nums">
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
                  className={`${rowClass} min-h-[44px] transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-[0.99] motion-reduce:transition-none`}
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
      <p className="text-caption text-muted-foreground">
        Call memakai durasi; Email, CSO, dan BKO tanpa analisa jam.
      </p>
    </div>
  );
}

/**
 * Durasi hanya ada untuk Call (layanan lain tidak mencatat durasi). Selalu
 * terbuka sebagai empat bar kategori bila ada durasi yang terisi; di "Semua layanan" ia berdiri sebagai
 * bagian sendiri di bawah bar jam.
 */
function CallDurations({
  durations,
  alongsideHours,
}: {
  durations: NonNullable<Profile["durations"]>;
  alongsideHours: boolean;
}) {
  const call = SIDAK_TIME_SOURCE.call;
  const title = call.kind === "durasi" ? call.label : "Durasi panggilan";
  const hasDurations = durations.total > 0;
  return (
    <div
      className={`space-y-4 ${alongsideHours ? "border-t border-border pt-5" : ""}`}
    >
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-x-2">
          <SectionTitle
            info="Hanya panggilan yang punya temuan, bukan seluruh panggilan."
            infoLabel="Tentang angka durasi"
          >
            {title}
          </SectionTitle>
          {alongsideHours && (
            <span className="text-label text-muted-foreground">Call</span>
          )}
        </div>
        {hasDurations ? (
          <p className="text-label text-fg2">
            &lt; {SIDAK_DURASI_REVIEW_BELOW_SECONDS / 60} menit perlu dicek:{" "}
            <strong className="font-mono font-semibold text-foreground tabular-nums">
              {number.format(durations.reviewBelowOneMinute)}
            </strong>{" "}
            (termasuk Singkat).
          </p>
        ) : null}
      </div>
      {hasDurations ? (
        <BucketBars
          label="Temuan per kategori durasi"
          entries={durationKeys.map((key) => ({
            ...SIDAK_DURASI_BUCKETS[key],
            count: durations.buckets[key],
          }))}
          total={durations.total}
        />
      ) : null}
      <MissingLine
        empty={!hasDurations}
        emptyText="Belum ada temuan dengan durasi pada pilihan ini."
        missing={durations.missingDuration}
      />
    </div>
  );
}

/**
 * Kategori berurutan (jam atau durasi) sebagai bar horizontal, satu baris per
 * kategori dengan rentang, jumlah, dan porsi tertulis. Daftar biasa, jadi
 * pembaca layar membaca angka per baris; bar-nya hanya visual.
 */
function BucketBars({
  label,
  entries,
  total,
}: {
  label: string;
  entries: { label: string; range: string; count: number }[];
  total: number;
}) {
  const max = Math.max(0, ...entries.map((entry) => entry.count));
  return (
    <ul role="list" aria-label={label} className="flex flex-col gap-2">
      {entries.map(({ label: name, range, count }) => {
        const isPeak = count > 0 && count === max;
        return (
          <li
            key={name}
            data-peak={isPeak || undefined}
            className="grid grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)_5.5rem] items-center gap-3 text-label"
          >
            <span className="flex min-w-0 flex-col leading-tight">
              <span
                className={
                  isPeak ? "font-semibold text-foreground" : "text-foreground"
                }
              >
                {name}
              </span>
              <span className="text-caption text-muted-foreground">{range}</span>
            </span>
            <span
              aria-hidden="true"
              className="h-5 overflow-hidden rounded-[5px] bg-muted"
            >
              <span
                className={`block h-full rounded-[5px] forced-color-adjust-none forced-colors:bg-[CanvasText] ${isPeak ? "bg-foreground" : "bg-foreground/40"}`}
                style={{
                  width: count > 0 ? `${Math.max(2, (count / max) * 100)}%` : 0,
                }}
              />
            </span>
            <span className="flex items-baseline justify-end gap-1.5 tabular-nums">
              <span
                className={`font-mono ${isPeak ? "font-semibold text-foreground" : "font-medium text-fg2"}`}
              >
                {number.format(count)}
              </span>
              <span className="text-caption text-muted-foreground">
                {percent.format(total ? count / total : 0)}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Bar bertumpuk visual; angkanya tertulis di sebelahnya oleh pemanggil. */
function ShareBar({ counts, total }: { counts: number[]; total: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted forced-color-adjust-none"
    >
      {total > 0 &&
        counts.map((count, index) =>
          count > 0 ? (
            <span
              key={index}
              className={`${SEGMENT_CLASS[index]} ${SEGMENT_EDGE}`}
              style={{ flexGrow: count }}
            />
          ) : null,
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
      role="list"
      aria-label="Kategori jam"
      className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-fg2"
    >
      {entries.map(({ label, range }, index) => (
        <li key={label} className="flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`size-2 rounded-[2px] ${SEGMENT_CLASS[index]} ${SEGMENT_EDGE}`}
          />
          <span className="font-medium text-foreground">{label}</span>
          <span className="text-muted-foreground">{range}</span>
        </li>
      ))}
    </ul>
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
      <p className="mb-1 text-caption text-muted-foreground sm:hidden">
        Geser tabel untuk melihat kolom lainnya.
      </p>
      <div
        role="region"
        aria-label={`Area gulir: ${label}`}
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <table className="w-full min-w-max text-label">
          <caption className="sr-only">{label}</caption>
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
