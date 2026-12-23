import {
  formatSidakForecastPeriod,
  getSidakLatestSelectableMonth,
  getSidakOpenForecastPeriod,
  getSidakOpenPeriod,
  getSidakSelectableYears,
  type SidakForecastLookupResult,
} from "@trainers/types";
import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { CountUp } from "@/components/motion/CountUp";
import { FilterSelect } from "@/components/sidak/FilterSelect";
import { FilterSheet } from "@/components/ui/filter-sheet";
import { Label } from "@/components/ui/label";
import { MonthRangePicker } from "@/components/ui/MonthRangePicker";
import { sidakClient, unwrapResponse } from "../../../lib/api";
import {
  formatTrendNumber,
  homeTrendSentence,
  perAudited,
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
  // Perubahan volume saja bukan penilaian kualitas; laju per agen dan
  // kalimat di bawah grafik menjelaskan arah yang sudah dinormalisasi.
  return (
    <>
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct)}% {pct < 0 ? "turun" : "naik"}
    </>
  );
}

/**
 * Kartu "Tren temuan QA": filter layanan, tahun, dan rentang bulan (bawaan:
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
  const openPeriod = formatSidakForecastPeriod(getSidakOpenForecastPeriod()).replace(/^Agt /, "Agu ");
  const points = trend.labels.map((label, i) => ({
    label,
    value: values[i] ?? 0,
    partial: label.replace(/^Agt /, "Agu ") === openPeriod,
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
  const last = points.at(-1);
  const prev = points.at(-2);
  const summary =
    service === "all"
      ? trend.totalSummary.auditedAgents
      : trend.serviceSummary[service]?.auditedAgents;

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
  const sentence = homeTrendSentence(periods.at(-1), periods.at(-2));
  const latestRate = periods.at(-1) ? perAudited(periods.at(-1)!) : null;
  const previousRate = periods.at(-2) ? perAudited(periods.at(-2)!) : null;
  const rateDirection =
    latestRate === null || previousRate === null
      ? null
      : latestRate > previousRate
        ? "naik"
        : latestRate < previousRate
          ? "turun"
          : "tetap";
  const rateTone =
    rateDirection === "naik"
      ? "home-bad"
      : rateDirection === "turun"
        ? "home-good"
        : undefined;
  // API tren memberi label bulan, bukan metadata month. Terima kedua ejaan
  // Agustus yang dipakai produk; jangan menebak bulan bila label tak dikenal.
  const latestMonthIndex = MONTHS.indexOf(
    last?.label.split(" ")[0]?.replace(/^Agt$/, "Agu") ?? "",
  );
  const latestMonth = latestMonthIndex >= 0 ? latestMonthIndex + 1 : null;
  // Buka bulan periode terakhir yang ditampilkan, bukan seluruh rentang atau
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
        Tren temuan QA
      </h2>
      <p className="home-section-sub">
        Jumlah temuan per bulan, {scopeText}
        {points.some((point) => point.partial) ? " · titik kosong = periode berjalan" : ""}
        {projection ? " · garis putus-putus = proyeksi" : ""}
      </p>

      <div className="mt-3">
        <FilterSheet
          summary={`${service === "all" ? "Semua layanan" : serviceLabel(service)} · ${scopeText}`}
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
              {last.label} vs {prev.label}
            </dt>
            <dd>
              <Delta last={last.value} prev={prev.value} />
            </dd>
          </div>
        )}
        {latestRate !== null && (
          <div>
            <dt>Per agen diaudit</dt>
            <dd>
              {formatTrendNumber(latestRate)}
              {rateDirection && (
                <span className={`home-stat-trend ${rateTone ?? ""}`.trim()}>
                  {" "}
                  {rateDirection}
                </span>
              )}
            </dd>
          </div>
        )}
        <div>
          <dt>Agen diaudit</dt>
          <dd>
            {typeof summary === "number" ? (
              <CountUp value={summary} format={NUMBER.format} />
            ) : (
              "—"
            )}
          </dd>
        </div>
        <div>
          <dt>Layanan aktif</dt>
          <dd>{NUMBER.format(trend.totalSummary.activeServiceCount)}</dd>
        </div>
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
        <div className="home-trend-note" data-tone={sentence.tone}>
          <p className="home-trend-headline">{sentence.headline}</p>
          <p>{sentence.text}</p>
        </div>
      )}

      {latestMonth !== null && (
        <Link
          to={"/sidak" as any}
          search={causeSearch as any}
          className="home-link home-trend-link"
        >
          Lihat penyebab di SIDAK
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
