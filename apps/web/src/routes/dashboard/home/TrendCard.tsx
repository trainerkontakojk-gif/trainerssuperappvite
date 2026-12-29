import {
  getSidakLatestSelectableMonth,
  getSidakOpenPeriod,
  getSidakSelectableYears,
  WAITING_FINISHED_PERIODS_TEXT,
  type SidakForecastLookupResult,
} from "@trainers/types";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CountUp } from "@/components/motion/CountUp";
import { FilterSelect } from "@/components/sidak/FilterSelect";
import { FilterSheet } from "@/components/ui/filter-sheet";
import { Label } from "@/components/ui/label";
import { MonthRangePicker } from "@/components/ui/MonthRangePicker";
import { sidakClient, unwrapResponse } from "../../../lib/api";
import {
  homeTrendSentence,
  isRunningPeriod,
  type TrendPeriod,
} from "./homeTrendSentence";
import { TrendChart, type ChartPoint } from "./TrendChart";
import {
  serviceLabel,
  type TrendData,
  type TrendScope,
} from "./useDashboardTrend";

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
const NUMBER = new Intl.NumberFormat("id-ID");

/**
 * Proyeksi bulan berikutnya dari prediksi yang sudah tersimpan. Beranda hanya
 * membaca cache (`cacheOnly`); membuat/memperbarui prediksi ada di
 * `/sidak/forecast`. Filter sama dengan default halaman SIDAK supaya cache-nya
 * terpakai bersama.
 */
function useCachedProjection(service: string, enabled: boolean) {
  const [result, setResult] = useState<{
    key: string;
    point: ChartPoint | null;
  } | null>(null);
  const key = `${service}:${enabled}`;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = (await unwrapResponse(
          await sidakClient.dashboard.forecast.$post({
            json: {
              filters: {
                year: getSidakOpenPeriod().year,
                serviceType: service === "all" ? undefined : service,
              },
              horizonMonths: 3,
              forceRefresh: false,
              cacheOnly: true,
            },
          }),
        )) as SidakForecastLookupResult;
        const next = data.snapshot?.series.total.forecast[0];
        if (!cancelled)
          setResult({
            key,
            point: next
              ? { label: next.label, value: Math.round(next.value) }
              : null,
          });
      } catch {
        // Proyeksi hanya pelengkap; grafik aktual tetap tampil tanpanya.
        if (!cancelled) setResult({ key, point: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [key, service, enabled]);

  return enabled && result?.key === key ? result.point : null;
}

function Delta({ last, prev }: { last: number; prev: number }) {
  const pct = Math.round(((last - prev) / prev) * 100);
  if (pct === 0) return <>Tetap</>;
  // Perubahan volume saja bukan penilaian kualitas; kalimat di
  // bawah grafik menjelaskan arah yang sudah dinormalisasi per agen.
  return (
    <>
      {pct < 0 ? "Turun" : "Naik"} {Math.abs(pct)}%
    </>
  );
}

/**
 * Kartu "Tren temuan": filter layanan, tahun, dan rentang bulan (bawaan:
 * periode berjalan, YTD) dengan kontrol yang sama seperti Forecast, lalu
 * ringkasan dan grafik. Di HP filternya satu tombol yang membuka lembar.
 */
export function TrendCard({
  trend,
  trendYear,
  scope,
  onYearChange,
  onMonthsChange,
  pending,
}: {
  trend: TrendData;
  /** Tahun milik `trend`; beda dari `scope.year` selama tahun baru dimuat. */
  trendYear: number;
  scope: TrendScope;
  onYearChange: (year: number) => void;
  onMonthsChange: (start: number | null, end: number | null) => void;
  pending: boolean;
}) {
  const [service, setService] = useState("all");
  const services =
    service === "all" || trend.activeServices.includes(service)
      ? trend.activeServices
      : [...trend.activeServices, service];

  const values =
    service === "all"
      ? trend.totalData
      : (trend.serviceData[service] ?? trend.labels.map(() => 0));
  const points = trend.labels.map((label, i) => ({
    label,
    value: values[i] ?? 0,
    partial: isRunningPeriod(label),
  }));
  const current = getSidakOpenPeriod();
  const years = getSidakSelectableYears(trend.availableYears ?? [], scope.year);
  const scopeText = `${MONTHS[scope.start - 1]}${
    scope.end !== scope.start ? `–${MONTHS[scope.end - 1]}` : ""
  } ${scope.year}`;
  const serviceItems = [
    { value: "all", label: "Semua layanan" },
    ...services.map((key) => ({ value: key, label: serviceLabel(key) })),
  ];
  // Proyeksi hanya relevan bila rentang mencakup periode QA berjalan.
  // Kartu ringkasan tetap memakai angka aktual sesuai rentang yang dipilih.
  const projection = useCachedProjection(
    service,
    trendYear === current.year &&
      scope.year === current.year &&
      scope.end === current.month &&
      points.length >= 2,
  );
  const total = values.reduce((sum, v) => sum + v, 0);
  // Periode berjalan belum penuh, jadi perbandingan memakai periode selesai.
  const finished = points.filter((point) => !point.partial);
  const last = finished.at(-1);
  const prev = finished.at(-2);
  const running = points.find((point) => point.partial);
  // Angka dan kalimat memakai seri yang sama dengan grafik; jumlah agen
  // diaudit per periode diambil dari `periodStats` (per layanan bila dipilih).
  const periodStats = trend.periodStats ?? [];
  const periods: TrendPeriod[] = trend.labels.map((label, i) => ({
    label,
    total: values[i] ?? 0,
    audited:
      service === "all"
        ? (periodStats[i]?.auditedAgents ?? 0)
        : (periodStats[i]?.serviceStats?.[service]?.auditedAgents ?? 0),
  }));
  const judged = periods.filter((_, i) => !points[i]?.partial);
  const sentence =
    running && judged.length < 2
      ? WAITING_FINISHED_PERIODS_TEXT
      : homeTrendSentence(judged.at(-1), judged.at(-2))?.text;
  // API tren memberi label bulan, bukan metadata month. Terima kedua ejaan
  // Agustus yang dipakai produk; jangan menebak bulan bila label tak dikenal.
  const latestMonthIndex = MONTHS.indexOf(
    (last ?? running)?.label.split(" ")[0]?.replace(/^Agt$/, "Agu") ?? "",
  );
  const latestMonth = latestMonthIndex >= 0 ? latestMonthIndex + 1 : null;
  // Buka bulan periode yang dinilai di kartu ini, bukan seluruh rentang atau
  // bulan kalender berjalan yang belum tentu sudah memiliki audit.
  const causeSearch = {
    ...(service === "all" ? {} : { layanan: service }),
    tahun: trendYear,
    dari: latestMonth,
    sampai: latestMonth,
  };

  return (
    <section
      aria-labelledby="home-trend-title"
      className="home-panel home-trend"
      aria-busy={pending || undefined}
    >
      <h2 id="home-trend-title" className="home-section-title">
        Tren temuan
      </h2>
      <p className="home-section-sub">
        Jumlah temuan per bulan<span className="hidden lg:inline">, {scopeText}</span>
      </p>

      <div className="mt-3">
        <FilterSheet
          summary={`${service === "all" ? "Semua layanan" : serviceLabel(service)}, ${scopeText}`}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
            <FilterSelect
              id="home-trend-service"
              label="Layanan"
              value={service}
              onValueChange={setService}
              items={serviceItems}
              className="flex min-w-0 flex-col gap-1.5 lg:w-[10rem]"
            />
            <FilterSelect
              id="home-trend-year"
              label="Tahun"
              value={String(scope.year)}
              onValueChange={(value) => onYearChange(Number(value))}
              items={years.map((year) => ({
                value: String(year),
                label: String(year),
              }))}
              className="flex min-w-0 flex-col gap-1.5 lg:w-[7rem]"
            />
            <div className="flex min-w-0 flex-col gap-1.5 lg:w-[13rem]">
              <Label
                htmlFor="home-trend-months"
                className="text-caption font-medium text-fg2"
              >
                Bulan
              </Label>
              <MonthRangePicker
                id="home-trend-months"
                selectedYear={scope.year}
                startMonth={scope.start}
                endMonth={scope.end}
                maxMonth={getSidakLatestSelectableMonth(scope.year)}
                onRangeChange={onMonthsChange}
              />
            </div>
          </div>
        </FilterSheet>
      </div>

      <dl className="home-stats">
        <div>
          <dt>Temuan {points.length} bulan</dt>
          <dd>
            <CountUp value={total} format={NUMBER.format} />
          </dd>
        </div>
        {last && prev && prev.value > 0 && (
          <div>
            <dt>
              {last.label} dibanding {prev.label}
            </dt>
            <dd>
              <Delta last={last.value} prev={prev.value} />
            </dd>
          </div>
        )}
      </dl>

      {points.length === 0 ? (
        <p className="py-10 text-center text-label text-fg2">
          Belum ada periode QA dengan temuan.
        </p>
      ) : (
        <>
          <TrendChart points={points} projection={projection} />
          <div className="home-legend" aria-hidden="true">
            <span>
              <i />
              Aktual
            </span>
            {running && (
              <span>
                <b className="size-2 border border-foreground" />
                Periode berjalan
              </span>
            )}
            {projection && (
              <span>
                <i className="dash" />
                Proyeksi
              </span>
            )}
          </div>
        </>
      )}

      {sentence && (
        <p className="home-trend-note">
          {sentence}
          {running &&
            ` ${running.label} masih berjalan, ${NUMBER.format(running.value)} temuan sejauh ini.`}
        </p>
      )}

      {latestMonth !== null && (
        <Link
          to={"/sidak" as any}
          search={causeSearch as any}
          className="home-link home-trend-link"
        >
          Lihat penyebab di SIDAK
        </Link>
      )}
    </section>
  );
}
