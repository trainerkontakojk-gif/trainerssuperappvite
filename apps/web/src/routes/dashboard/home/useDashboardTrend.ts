import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSidakLatestSelectableMonth,
  getSidakOpenPeriod,
} from "@trainers/types";
import { sidakClient, unwrapResponse } from "../../../lib/api";
import { SERVICE_LABELS } from "../../../lib/scoring";

/** Temuan dan agen diaudit pada satu periode (per layanan dan total). */
export interface TrendServiceStat {
  totalDefects: number;
  auditedAgents: number;
}

export interface TrendPeriodStat {
  id: string;
  label: string;
  totalDefects: number;
  auditedAgents: number;
  serviceStats: Record<string, TrendServiceStat>;
}

export interface TrendData {
  /** Label periode dari API, mis. "Sep 26" (urut lama → baru). */
  labels: string[];
  totalData: number[];
  serviceData: Record<string, number[]>;
  activeServices: string[];
  /** Per layanan, dihitung atas seluruh rentang. */
  serviceSummary: Record<
    string,
    { totalDefects: number; auditedAgents: number }
  >;
  /** Ringkasan atas seluruh rentang. */
  totalSummary: {
    totalDefects: number;
    auditedAgents: number;
    activeServiceCount: number;
  };
  /** Per periode (selaras `labels`): temuan dan agen diaudit. */
  periodStats: TrendPeriodStat[];
  /** Tahun yang punya periode QA, terbaru di atas. */
  availableYears?: number[];
}

/** Rentang bulan (1–12) dalam `year`. */
export interface TrendScope {
  year: number;
  start: number;
  end: number;
}

/** Seluruh bulan yang sudah berjalan di `year`. */
function fullYearScope(year: number): TrendScope {
  return { year, start: 1, end: getSidakLatestSelectableMonth(year) };
}

/** Nama tampilan layanan, mis. `call` → "Call". */
export function serviceLabel(service: string) {
  return SERVICE_LABELS[service as keyof typeof SERVICE_LABELS] ?? service;
}

type State =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "ready";
      trend: TrendData;
      /** Tahun milik `trend`; tertinggal dari pilihan selama data dimuat. */
      trendYear: number;
    };

/**
 * Tren temuan untuk Beranda staff. Bawaan: tahun periode QA berjalan, Januari
 * s.d. bulan periode berjalan (YTD; sejak 16 Desember: Januari tahun depan),
 * sama dengan bawaan halaman SIDAK. Data lama tetap tampil selama cakupan baru
 * dimuat; respons yang sudah tidak sesuai cakupan terakhir diabaikan.
 */
export function useDashboardTrend() {
  const { year: openYear, month: openMonth } = getSidakOpenPeriod();
  const [scope, setScope] = useState<TrendScope>(() => fullYearScope(openYear));
  const [state, setState] = useState<State>({ status: "loading" });
  const [pending, setPending] = useState(false);
  /** Periode QA terakhir; hanya diperbarui oleh cakupan s.d. periode berjalan. */
  const [latestLabel, setLatestLabel] = useState<string | undefined>();
  const requestId = useRef(0);

  const load = useCallback(
    async (next: TrendScope) => {
      const id = ++requestId.current;
      setPending(true);
      try {
        const trend = (await unwrapResponse(
          await sidakClient.dashboard.trend.$get({
            query: {
              year: String(next.year),
              startMonth: String(next.start),
              endMonth: String(next.end),
            },
          }),
        )) as TrendData;
        if (next.year === openYear && next.end === openMonth)
          setLatestLabel(trend.labels.at(-1));
        if (id === requestId.current)
          setState({ status: "ready", trend, trendYear: next.year });
      } catch {
        if (id === requestId.current) setState({ status: "error" });
      } finally {
        if (id === requestId.current) setPending(false);
      }
    },
    [openYear, openMonth],
  );

  useEffect(() => {
    void load(scope);
  }, [load, scope]);

  const reload = useCallback(() => {
    setState({ status: "loading" });
    void load(scope);
  }, [load, scope]);

  /** Ganti tahun: rentang kembali ke seluruh bulan yang sudah berjalan. */
  const setYear = useCallback(
    (year: number) => setScope(fullYearScope(year)),
    [],
  );
  /** `null` berarti tanpa batas ("Semua bulan" di pemilih rentang). */
  const setMonths = useCallback(
    (start: number | null, end: number | null) =>
      setScope(({ year }) => {
        const full = fullYearScope(year);
        return { year, start: start ?? full.start, end: end ?? full.end };
      }),
    [],
  );

  return {
    ...state,
    scope,
    setYear,
    setMonths,
    pending,
    latestLabel,
    reload,
  };
}
