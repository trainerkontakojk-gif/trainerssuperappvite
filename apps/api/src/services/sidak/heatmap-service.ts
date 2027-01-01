import { applyPesertaScope, pesertaScopeFromIds } from "../access/scope";
/**
 * Hanya baris `is_countable` yang dihitung dan phantom padding SELALU dikeluarkan.
 * Tidak ada fallback diam dari RLS ke service-role; kegagalan query selalu menjadi
 * error, bukan daftar kosong.
 * Detail: docs/catatan-teknis/sidak.md#heatmap-aturan-hitung
 */

import {
  HEATMAP_DATE_COLUMN,
  SIDAK_TIME_SOURCE,
  SIDAK_DURASI_REVIEW_BELOW_SECONDS,
  classifyDurasi,
  classifyJam,
  type SidakHeatmapCountBy,
  type SidakHeatmapResponse,
  type SidakHeatmapTimeProfileResponse,
  type SidakHeatmapTicketRef,
  type SidakJamBuckets,
  type SidakDurasiBuckets,
} from "@trainers/types";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { countFindingTickets, hasTicketNumber } from "./shared-constants";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SidakHeatmapMode, ServiceType } from "@trainers/types";

/** Kolom yang benar-benar dibutuhkan agregasi — jangan `select("*")`. */
const SELECT_COLUMNS =
  "id, peserta_id, period_id, service_type, nilai, is_countable, no_tiket";

/**
 * Batas akses app-side untuk leader. `null` berarti tanpa batas (admin/trainer).
 * `agentIds: []` berarti tidak ada agent yang boleh dilihat → respons nol.
 */
export type HeatmapScope = {
  agentIds: string[] | null;
  serviceTypes: string[] | null;
  /** Filter tim: benar bila agen ada di tim terpilih pada periode temuan itu. */
  inTeam?: (pesertaId: string, periodId: string) => boolean;
};

type TeamRow = { peserta_id: string; period_id: string };

function filterTeam<T extends TeamRow>(rows: T[], scope?: HeatmapScope): T[] {
  const inTeam = scope?.inTeam;
  return inTeam
    ? rows.filter((row) => inTeam(row.peserta_id, row.period_id))
    : rows;
}

type TemuanRow = TeamRow & {
  id: string;
  service_type: string;
  nilai: number | null;
  is_countable: boolean;
  no_tiket: string | null;
  tanggal: string | null;
  /** Hanya diambil untuk heatmap satu agen. */
  period?: { month: number; year: number } | null;
};

/** Deret semua tanggal satu tahun, termasuk 29 Februari bila tahun itu leap. */
export function buildYearDays(year: number): string[] {
  const days: string[] = [];
  const daysInMonth = (month: number) =>
    new Date(Date.UTC(year, month, 0)).getUTCDate();
  for (let month = 1; month <= 12; month++) {
    const last = daysInMonth(month);
    for (let day = 1; day <= last; day++) {
      days.push(
        `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      );
    }
  }
  return days;
}

type CountableRow = {
  nilai: number | null;
  is_countable: boolean;
  no_tiket?: string | null;
  tanggal?: string | null;
};

function isCountable(row: CountableRow): boolean {
  return row.is_countable;
}

/** Terapkan batas agent + layanan secara konsisten ke setiap query. */
function applyScope<
  T extends {
    eq: (column: string, value: string) => T;
    in: (column: string, ids: readonly string[]) => T;
  },
>(query: T, agentId: string | undefined, scope: HeatmapScope | undefined): T {
  let q = query;
  if (agentId) q = q.eq("peserta_id", agentId) as T;
  q = applyPesertaScope(q, pesertaScopeFromIds(scope?.agentIds));
  if (scope?.serviceTypes && scope.serviceTypes.length > 0) {
    q = q.in("service_type", scope.serviceTypes) as T;
  }
  return q;
}

function dateRange(year: number, startMonth = 1, endMonth = 12) {
  const month = (value: number) => String(value).padStart(2, "0");
  return {
    first: `${year}-${month(startMonth)}-01`,
    last: `${year}-${month(endMonth)}-${new Date(Date.UTC(year, endMonth, 0)).getUTCDate()}`,
  };
}

/**
 * Ambil seluruh baris countable untuk mode + tahun terpilih.
 *
 * `order("id")` dipakai bertingkat supaya paging `fetchAllPages` deterministik;
 * tanpa order stabil, baris bisa terlewat atau terduplikasi antar halaman.
 */
async function fetchCountableRows(args: {
  supabase: SupabaseClient;
  mode: SidakHeatmapMode;
  year: number;
  startMonth?: number;
  endMonth?: number;
  serviceType?: ServiceType;
  agentId?: string;
  scope?: HeatmapScope;
}): Promise<TemuanRow[]> {
  const {
    supabase,
    mode,
    year,
    serviceType,
    agentId,
    scope,
    startMonth = 1,
    endMonth = 12,
  } = args;
  const column = HEATMAP_DATE_COLUMN[mode];
  const { first, last } = dateRange(year, startMonth, endMonth);
  // Heatmap satu agen ikut membaca bulan periode QA supaya tanggal bisa
  // membuka tiketnya di tab Temuan (dikelompokkan per periode).
  const periodJoin = agentId ? ", period:qa_periods(month, year)" : "";

  return fetchAllPages<TemuanRow>({
    build: ({ from, to }) => {
      let query = supabase
        .from("qa_temuan")
        // Alias kolom tanggal menjadi `tanggal` supaya pembacaan di bawah tidak
        // bergantung pada mode. PostgREST mengembalikan key sesuai nama kolom.
        .select(`${SELECT_COLUMNS}, tanggal:${column}${periodJoin}`)
        .eq("is_phantom_padding", false)
        .gte(column, first)
        .lte(column, last)
        .order("id", { ascending: true })
        .range(from, to);
      if (serviceType) query = query.eq("service_type", serviceType);
      query = applyScope(query, agentId, scope) as never;
      return query as never;
    },
  });
}

/**
 * Hitung temuan COUNTABLE tanpa tanggal mode terpilih pada SELURUH periode.
 * Sengaja tanpa filter tanggal: ruang lingkupnya adalah "sejak dulu".
 *
 * Memakai `fetchAllPages` + predikat `isCountable` yang SAMA dengan kalender,
 * BUKAN `count: "exact"` PostgREST. Paging lengkap + `order("id")` juga wajib
 * supaya hitungan tidak terpotong di plafon default 1.000 baris.
 */
async function fetchMissingDateRows(args: {
  supabase: SupabaseClient;
  mode: SidakHeatmapMode;
  serviceType?: ServiceType;
  agentId?: string;
  scope?: HeatmapScope;
}): Promise<Array<CountableRow & TeamRow>> {
  const { supabase, mode, serviceType, agentId, scope } = args;
  const column = HEATMAP_DATE_COLUMN[mode];

  return fetchAllPages<CountableRow & TeamRow>({
    build: ({ from, to }) => {
      let query = supabase
        .from("qa_temuan")
        .select("id, peserta_id, period_id, nilai, is_countable, no_tiket")
        .eq("is_phantom_padding", false)
        .is(column, null)
        .order("id", { ascending: true })
        .range(from, to);
      if (serviceType) query = query.eq("service_type", serviceType);
      query = applyScope(query, agentId, scope) as never;
      return query as never;
    },
  });
}

/** Kelompokkan baris kalender menjadi hitungan per tanggal sesuai satuan. */
function aggregateByDay(
  rows: TemuanRow[],
  countBy: SidakHeatmapCountBy,
): { counts: Map<string, number>; total: number } {
  const counts = new Map<string, number>();

  if (countBy === "parameter") {
    for (const row of rows) {
      if (!row.tanggal || !isCountable(row)) continue;
      counts.set(row.tanggal, (counts.get(row.tanggal) ?? 0) + 1);
    }
  } else {
    // `tiket`: distinct `no_tiket` per hari + baris tanpa nomor per baris.
    const ticketsByDay = new Map<string, Set<string>>();
    for (const row of rows) {
      if (!row.tanggal || !isCountable(row)) continue;
      if (hasTicketNumber(row.no_tiket)) {
        const set = ticketsByDay.get(row.tanggal) ?? new Set<string>();
        set.add(row.no_tiket);
        ticketsByDay.set(row.tanggal, set);
      } else {
        counts.set(row.tanggal, (counts.get(row.tanggal) ?? 0) + 1);
      }
    }
    for (const [date, set] of ticketsByDay) {
      counts.set(date, (counts.get(date) ?? 0) + set.size);
    }
  }

  const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
  return { counts, total };
}

/** Tiket bertemuan per tanggal (distinct nomor + periode), urut nomor tiket. */
function ticketsByDay(rows: TemuanRow[]): Map<string, SidakHeatmapTicketRef[]> {
  const byDay = new Map<string, Map<string, SidakHeatmapTicketRef>>();
  for (const row of rows) {
    if (!row.tanggal || !row.period || !isCountable(row)) continue;
    if (!hasTicketNumber(row.no_tiket)) continue;
    const noTiket = row.no_tiket.trim().toUpperCase();
    const key = `${noTiket}|${row.period.year}-${row.period.month}`;
    const day =
      byDay.get(row.tanggal) ?? new Map<string, SidakHeatmapTicketRef>();
    day.set(key, { noTiket, month: row.period.month, year: row.period.year });
    byDay.set(row.tanggal, day);
  }
  return new Map(
    [...byDay].map(([date, refs]) => [
      date,
      [...refs.values()].sort((a, b) => a.noTiket.localeCompare(b.noTiket)),
    ]),
  );
}

/** Hitung temuan tanpa tanggal pada seluruh periode sesuai satuan. */
function countMissingByUnit(
  rows: CountableRow[],
  countBy: SidakHeatmapCountBy,
): number {
  const countable = rows.filter((row) => isCountable(row));
  return countBy === "parameter"
    ? countable.length
    : countFindingTickets(countable);
}

function emptyResponse(args: {
  mode: SidakHeatmapMode;
  year: number;
  serviceType?: ServiceType;
  countBy: SidakHeatmapCountBy;
  agentId?: string;
}): SidakHeatmapResponse {
  return {
    mode: args.mode,
    year: args.year,
    serviceType: args.serviceType ?? null,
    dateBasis: HEATMAP_DATE_COLUMN[args.mode],
    countBy: args.countBy,
    agentId: args.agentId ?? null,
    days: buildYearDays(args.year).map((date) => ({ date, count: 0 })),
    totalFindings: 0,
    missingDateFindingsAllPeriods: 0,
  };
}

export async function getSidakHeatmap(args: {
  supabase: SupabaseClient;
  mode: SidakHeatmapMode;
  year: number;
  startMonth?: number;
  endMonth?: number;
  serviceType?: ServiceType;
  countBy?: SidakHeatmapCountBy;
  agentId?: string;
  scope?: HeatmapScope;
}): Promise<SidakHeatmapResponse> {
  const {
    supabase,
    mode,
    year,
    serviceType,
    countBy = "parameter",
    agentId,
    scope,
  } = args;

  // Scope kosong = tidak ada agent yang boleh dilihat. Respons nol yang sah,
  // bukan error, dan tidak perlu query.
  if (scope?.agentIds && scope.agentIds.length === 0) {
    return emptyResponse({ mode, year, serviceType, countBy, agentId });
  }

  const [allRows, allMissingRows] = await Promise.all([
    fetchCountableRows({
      supabase,
      mode,
      year,
      serviceType,
      agentId,
      scope,
      startMonth: args.startMonth,
      endMonth: args.endMonth,
    }),
    fetchMissingDateRows({ supabase, mode, serviceType, agentId, scope }),
  ]);

  const rows = filterTeam(allRows, scope);
  const missingRows = filterTeam(allMissingRows, scope);

  const { counts, total } = aggregateByDay(rows, countBy);
  const tickets = agentId ? ticketsByDay(rows) : null;

  return {
    mode,
    year,
    serviceType: serviceType ?? null,
    dateBasis: HEATMAP_DATE_COLUMN[mode],
    countBy,
    agentId: agentId ?? null,
    days: buildYearDays(year).map((date) => ({
      date,
      count: counts.get(date) ?? 0,
      ...(tickets ? { tickets: tickets.get(date) ?? [] } : {}),
    })),
    totalFindings: total,
    missingDateFindingsAllPeriods: countMissingByUnit(missingRows, countBy),
  };
}

type TimeRow = TeamRow & {
  service_type: ServiceType;
  tanggal_layanan: string;
  jam_layanan: string | null;
  durasi_detik: number | null;
  no_tiket: string | null;
};
type HourCell = NonNullable<SidakHeatmapTimeProfileResponse["hours"]>["cells"][number];
const weekdays = [7, 1, 2, 3, 4, 5, 6] as const;

// Tiket deduplicates within each group, never across different cells/services.
function countTimeRows(rows: TimeRow[], countBy: SidakHeatmapCountBy) {
  return countBy === "tiket" ? countFindingTickets(rows) : rows.length;
}

function groupTimeRows<Key>(rows: TimeRow[], keyFor: (row: TimeRow) => Key) {
  const groups = new Map<Key, TimeRow[]>();
  for (const row of rows) {
    const key = keyFor(row);
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return groups;
}

function summarizeHours(rows: TimeRow[], label: string, countBy: SidakHeatmapCountBy) {
  const buckets: SidakJamBuckets = { pagi: 0, siang: 0, sore: 0, luar: 0 };
  const cells: HourCell[] = [];
  let total = 0;
  let missingTime = 0;
  const groups = groupTimeRows(rows, ({ tanggal_layanan, jam_layanan }) => {
    if (jam_layanan === null) return -1;
    const weekday = weekdays[new Date(tanggal_layanan).getUTCDay()]!;
    return weekday * 24 + Number(jam_layanan.slice(0, 2));
  });
  for (const [key, group] of groups) {
    const count = countTimeRows(group, countBy);
    if (key === -1) {
      missingTime = count;
      continue;
    }
    const weekday = Math.floor(key / 24) as HourCell["weekday"];
    cells.push({ weekday, hour: key % 24, count });
    buckets[classifyJam(group[0]!.jam_layanan!)] += count;
    total += count;
  }
  cells.sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);
  return { label, cells, buckets, total, missingTime };
}

function summarizeDurations(rows: TimeRow[], countBy: SidakHeatmapCountBy) {
  const buckets: SidakDurasiBuckets = {
    singkat: 0,
    sedang: 0,
    panjang: 0,
    sangat_panjang: 0,
  };
  const groups = groupTimeRows(rows, ({ durasi_detik }) =>
    durasi_detik === null ? null : classifyDurasi(durasi_detik),
  );
  for (const [bucket, group] of groups) {
    if (bucket !== null) buckets[bucket] = countTimeRows(group, countBy);
  }
  const reviewRows = rows.filter(({ durasi_detik }) =>
    durasi_detik !== null && durasi_detik < SIDAK_DURASI_REVIEW_BELOW_SECONDS,
  );
  return {
    buckets,
    total:
      buckets.singkat +
      buckets.sedang +
      buckets.panjang +
      buckets.sangat_panjang,
    missingDuration: countTimeRows(groups.get(null) ?? [], countBy),
    reviewBelowOneMinute: countTimeRows(reviewRows, countBy),
  };
}

export async function getSidakHeatmapTimeProfile({
  supabase, year, startMonth, endMonth, serviceType, countBy = "parameter", agentId, scope,
}: Omit<Parameters<typeof getSidakHeatmap>[0], "mode">): Promise<SidakHeatmapTimeProfileResponse> {
  const { first, last } = dateRange(year, startMonth, endMonth);
  const allRows = scope?.agentIds?.length === 0 ? [] : await fetchAllPages<TimeRow>({
    build: ({ from, to }) => {
      let query = supabase.from("qa_temuan")
        .select("peserta_id, period_id, service_type, tanggal_layanan, jam_layanan, durasi_detik, no_tiket")
        .eq("is_phantom_padding", false)
        .eq("is_countable", true)
        .gte("tanggal_layanan", first)
        .lte("tanggal_layanan", last)
        .order("id", { ascending: true })
        .range(from, to);
      if (serviceType) query = query.eq("service_type", serviceType);
      return applyScope(query, agentId, scope);
    },
  });

  const rows = filterTeam(allRows, scope);
  const byService = groupTimeRows(rows, (row) => row.service_type);
  const source = serviceType ? SIDAK_TIME_SOURCE[serviceType] : null;
  const hours = source?.kind === "jam"
    ? summarizeHours(rows, source.label, countBy)
    : null;
  const hoursByService = serviceType ? null : Object.entries(SIDAK_TIME_SOURCE)
    .flatMap(([key, timeSource]) => {
      const service = key as ServiceType;
      if (timeSource.kind !== "jam") return [];
      const { label, buckets, total, missingTime } = summarizeHours(byService.get(service) ?? [], timeSource.label, countBy);
      return [{ serviceType: service, label, buckets, total, missingTime }];
    });
  const durations = !serviceType || source?.kind === "durasi"
    ? summarizeDurations(byService.get("call") ?? [], countBy)
    : null;
  let notApplicable = 0;
  for (const [service, group] of byService) {
    if (SIDAK_TIME_SOURCE[service].kind !== "jam") {
      notApplicable += countTimeRows(group, countBy);
    }
  }
  return { year, serviceType: serviceType ?? null, countBy, agentId: agentId ?? null,
    hours, hoursByService, durations, notApplicable };
}
