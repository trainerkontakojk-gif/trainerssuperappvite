import { cn } from "@/lib/utils";
import { useCallback, useEffect, useRef, useState } from "react";
import { getErrorMessage } from "../../lib/api";
import { SERVICE_LABELS } from "../../lib/scoring";
import { fetchSidakHeatmap } from "../../lib/sidak-heatmap-client";
import SidakHeatmapCalendar, {
  type HeatmapDay,
} from "../../components/sidak/SidakHeatmapCalendar";
import { SidakHeatmapStats } from "../../components/sidak/SidakHeatmapStats";
import { InfoTip } from "../../components/sidak/InfoTip";
import { formatInsightDateWithWeekday } from "../../components/sidak/heatmap-insights";
import { SidakHeatmapTimeProfile } from "../../components/sidak/SidakHeatmapTimeProfile";
import { SidakWeekdayPattern } from "../../components/sidak/SidakWeekdayBars";
import StatePanel from "@/components/ui/state-panel";
import { FilterSelect } from "../../components/sidak/FilterSelect";
import { FilterSheet } from "../../components/ui/filter-sheet";
import { SidakPageHeader } from "../../components/sidak/SidakPageHeader";
import { useSidakScope } from "../../hooks/useSidakScope";
import { Button } from "@/components/ui/button";
import {
  getSidakCalendarMonth,
  VALID_SERVICE_TYPES,
  type SidakHeatmapCountBy,
  type SidakHeatmapMode,
  type SidakHeatmapResponse,
  type ServiceType,
} from "@trainers/types";

/** Tahun pilihan: tiga tahun terakhir sampai tahun berjalan. */
function yearItems(selected: number) {
  const current = new Date().getFullYear();
  const years = new Set([current - 2, current - 1, current, selected]);
  return [...years]
    .sort((a, b) => a - b)
    .map((y) => ({ value: String(y), label: String(y) }));
}

/** Base UI Select memegang nilai string; "" (semua layanan) dipetakan ke sentinel. */
const ALL_SERVICES = "__all__";
const SERVICE_ITEMS = [
  { value: ALL_SERVICES, label: "Semua layanan" },
  ...VALID_SERVICE_TYPES.map((s) => ({
    value: s,
    label: SERVICE_LABELS[s] ?? s,
  })),
];

export default function SidakHeatmap() {
  const [mode, setMode] = useState<SidakHeatmapMode>("agent");
  const [countBy, setCountBy] = useState<SidakHeatmapCountBy>("parameter");
  // Tahun dan layanan mengikuti cakupan bersama SIDAK. Layanan hanya diambil
  // bila cakupan memilihnya; tanpa itu Heatmap tetap "Semua layanan".
  const { scope, explicit, setScope } = useSidakScope();
  // Heatmap memakai tanggal layanan, jadi tanpa tahun yang dipilih ia tetap
  // di tahun kalender: temuan periode Januari bertanggal 16-31 Desember.
  const year = explicit.tahun ?? getSidakCalendarMonth().year;
  const [serviceType, setServiceTypeState] = useState<ServiceType | "">(
    explicit.layanan ?? "",
  );
  useEffect(() => {
    if (explicit.layanan) setServiceTypeState(explicit.layanan);
  }, [explicit.layanan]);
  const setYear = (next: number) => setScope({ tahun: next });
  const setServiceType = (next: ServiceType | "") => {
    setServiceTypeState(next);
    if (next) setScope({ layanan: next });
  };
  const [selected, setSelected] = useState<HeatmapDay | null>(null);

  const [heatmap, setHeatmap] = useState<SidakHeatmapResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * Generation guard: respons request LAMA tidak boleh mengganti filter yang
   * sedang aktif (mode/tahun/layanan). Setiap `load` baru menaikkan generasi,
   * dan cleanup membatalkan yang tertinggal.
   */
  const generationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++generationRef.current;
    setLoading(true);
    setError(null);
    try {
      // `fetchSidakHeatmap` membuka envelope `{ success, data }` dan melempar
      // `ApiError` untuk `{ success: false }`, jadi halaman tidak pernah
      // menampilkan heatmap kosong saat query gagal.
      const data = await fetchSidakHeatmap({
        mode,
        year,
        countBy,
        serviceType: serviceType || undefined,
      });
      if (generation === generationRef.current) setHeatmap(data);
    } catch (e) {
      if (generation === generationRef.current) {
        setError(getErrorMessage(e, "Gagal memuat heatmap."));
      }
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [mode, year, serviceType, countBy]);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current += 1;
    };
  }, [load]);

  /**
   * Guard tambahan memastikan state "hari terpilih" juga dibuang saat filter
   * berubah — kalau tidak, ringkasan bisa menampilkan tanggal dari tahun yang
   * sudah tidak aktif.
   */
  useEffect(() => {
    setSelected(null);
  }, [mode, year, serviceType, countBy]);

  const retry = useCallback(() => {
    void load();
  }, [load]);

  const basis = mode === "agent" ? "tanggal layanan" : "tanggal sampel";
  /**
   * Cakupan bersama SIDAK bisa membawa rentang bulan atau tim dari halaman
   * lain; Heatmap mengabaikan keduanya. Katakan itu terang-terangan hanya saat
   * memang ada yang diabaikan.
   */
  const ignoresScope =
    explicit.dari !== undefined ||
    (explicit.tim !== undefined && explicit.tim !== "ALL");

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 pb-28 pt-6 sm:px-6">
      <SidakPageHeader
        title="Heatmap"
        description={
          <>
            Dihitung per {basis}. Ini volume temuan, bukan tingkat kesalahan.{" "}
            <InfoTip
              label="Tentang angka heatmap"
              className="-my-1 align-middle"
            >
              Angka belum dibandingkan dengan jumlah layanan atau audit, jadi
              hari atau bulan dengan audit lebih banyak wajar mencatat temuan
              lebih banyak.
            </InfoTip>
          </>
        }
      />

      {ignoresScope && (
        <p
          data-testid="heatmap-scope-note"
          className="mt-2 text-label text-fg2"
        >
          Heatmap memakai tahun dan layanan saja; rentang bulan dan tim tidak
          dipakai.
        </p>
      )}

      <div className="mt-5">
        <FilterSheet
          summary={[
            SERVICE_ITEMS.find(
              (item) =>
                item.value ===
                (serviceType === "" ? ALL_SERVICES : serviceType),
            )?.label ?? "Semua layanan",
            String(year),
            mode === "agent" ? "Tanggal layanan" : "Tanggal sampel",
            countBy === "parameter" ? "per parameter" : "per tiket",
          ].join(" · ")}
        >
          <section
            className="flex flex-wrap items-end gap-3"
            aria-label="Filter heatmap"
          >
            <SegmentField
              legend="Dasar tanggal"
              value={mode}
              onChange={setMode}
              options={[
                ["agent", "Tanggal layanan"],
                ["qa", "Tanggal sampel"],
              ]}
            />
            <FilterSelect
              id="heatmap-service"
              label="Layanan"
              className="flex min-w-0 flex-col gap-1.5 sm:w-40"
              value={serviceType === "" ? ALL_SERVICES : serviceType}
              onValueChange={(v) =>
                setServiceType(v === ALL_SERVICES ? "" : (v as ServiceType))
              }
              items={SERVICE_ITEMS}
            />
            <FilterSelect
              id="heatmap-year"
              label="Tahun"
              className="flex min-w-0 flex-col gap-1.5 sm:w-28"
              value={String(year)}
              onValueChange={(y) => setYear(Number(y))}
              items={yearItems(year)}
            />
            <SegmentField
              legend="Hitung per"
              value={countBy}
              onChange={setCountBy}
              options={[
                ["parameter", "Parameter"],
                ["tiket", "Tiket"],
              ]}
            />
          </section>
        </FilterSheet>
      </div>

      {error && (
        <StatePanel
          type="error"
          title="Gagal memuat heatmap"
          description={error}
          className="mt-6"
          action={
            <Button
              type="button"
              variant="outline"
              onClick={retry}
              className="h-[44px] px-4"
            >
              Coba lagi
            </Button>
          }
        />
      )}

      {loading && (
        <div
          className="mt-6 space-y-2"
          aria-busy="true"
          aria-live="polite"
          data-testid="heatmap-loading"
        >
          <p className="text-label text-muted-foreground">Memuat heatmap…</p>
          <div className="h-40 animate-pulse rounded-xl bg-muted/40 motion-reduce:animate-none" />
        </div>
      )}

      {!loading && !error && heatmap && (
        <div className="mt-6 flex flex-col gap-6">
          <SidakHeatmapStats
            year={heatmap.year}
            days={heatmap.days}
            missingDateFindings={heatmap.missingDateFindingsAllPeriods}
            onSelectDay={setSelected}
          />
          <div className="flex flex-col gap-3">
            <SidakHeatmapCalendar
              year={heatmap.year}
              days={heatmap.days}
              selectedDate={selected?.date ?? null}
              onSelectDay={setSelected}
            />
            <div role="status" aria-atomic="true">
              {selected && (
                <p
                  key={selected.date}
                  data-testid="heatmap-selected-day"
                  className="heatmap-selected-day flex min-h-[44px] flex-wrap items-baseline justify-between gap-x-4 rounded-lg bg-surface px-4 py-2.5 text-label"
                >
                  <span className="font-semibold text-foreground">
                    {formatInsightDateWithWeekday(selected.date)}
                  </span>
                  <span className="text-fg2">
                    <span className="font-mono text-body font-semibold text-foreground tabular-nums">
                      {selected.count}
                    </span>{" "}
                    temuan
                  </span>
                </p>
              )}
            </div>
          </div>
          <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <SidakWeekdayPattern days={heatmap.days} year={heatmap.year} />
            {mode === "agent" ? (
              <SidakHeatmapTimeProfile
                year={year}
                countBy={countBy}
                serviceType={serviceType || undefined}
                onSelectService={setServiceType}
              />
            ) : (
              <p className="rounded-xl border border-border p-4 text-label text-muted-foreground sm:p-5">
                Jam hanya tersedia untuk tanggal layanan.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
/** Kontrol segmen berlabel (tombol `aria-pressed`) setinggi select 44px. */
function SegmentField<T extends string>({
  legend,
  value,
  onChange,
  options,
}: {
  legend: string;
  value: T;
  onChange: (value: T) => void;
  options: readonly (readonly [T, string])[];
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-1.5">
      <legend className="mb-1.5 text-caption font-medium text-fg2">
        {legend}
      </legend>
      <div className="inline-flex self-start rounded-lg border border-border p-0.5">
        {options.map(([option, label]) => (
          <Button
            key={option}
            type="button"
            variant={value === option ? "default" : "ghost"}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={cn(
              "h-[44px] px-3 whitespace-nowrap",
              value !== option && "text-fg2",
            )}
          >
            {label}
          </Button>
        ))}
      </div>
    </fieldset>
  );
}
