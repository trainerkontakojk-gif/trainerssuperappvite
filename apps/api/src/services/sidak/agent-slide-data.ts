import {
  SIDAK_QA_NEAR_TARGET,
  SIDAK_QA_TARGET,
  type AgentDetailData,
  type AgentSlideTone,
  type ServiceType,
} from "@trainers/types";
import { isCountableFinding } from "./shared-constants";

export const MONTH = [
  "",
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];
export const MONTH_SHORT = [
  "",
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];
export const WEEKDAY = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
];
export const SERVICE_LABEL: Record<ServiceType, string> = {
  call: "Call",
  chat: "Chat",
  email: "Email",
  cso: "CSO",
  bko: "BKO",
  slik: "SLIK",
  pencatatan: "Pencatatan",
};

const PARAMETER_NAMES = {
  "Kemampuan Pencatatan - Kesesuaian Kategori Layanan": [
    "Pencatatan: kategori layanan",
    "kategori layanan",
  ],
  "Kemampuan Pencatatan - Kesesuaian Informasi Kontak": [
    "Pencatatan: informasi kontak",
    "info kontak",
  ],
  "Keakuratan Solusi / Informasi": [
    "Keakuratan solusi/informasi",
    "keakuratan solusi",
  ],
  "Verifikasi Data": ["Verifikasi data", "verifikasi data"],
  "Kemampuan Menjelaskan": ["Kemampuan menjelaskan", "menjelaskan"],
  "Etika Bertelepon": ["Etika bertelepon", "etika bertelepon"],
  "Kemampuan Bertanya dan Menganalisa": [
    "Bertanya & menganalisa",
    "bertanya & analisa",
  ],
  "Kemampuan Menyimak": ["Kemampuan menyimak", "menyimak"],
  "Kualitas Suara, Artikulasi dan Kecepatan Berbicara": [
    "Kualitas suara & artikulasi",
    "kualitas suara",
  ],
  "Pilihan Kata & Tata Bahasa": ["Pilihan kata & tata bahasa", "pilihan kata"],
  "Kejelasan Informasi, Salam Penutup & Magic Word": [
    "Salam penutup & magic word",
    "salam penutup",
  ],
  "Salam Pembuka": ["Salam pembuka", "salam pembuka"],
  "Patience, Empathy dan TTM": ["Patience, empati & TTM", "patience & empati"],
  "Menyapa Konsumen": ["Menyapa konsumen", "menyapa konsumen"],
} as Record<string, [string, string]>;

const parameterOrder = new Map(
  Object.keys(PARAMETER_NAMES).map((name, index) => [name, index]),
);
export const nameOrder = (name: string) =>
  parameterOrder.get(name) ?? parameterOrder.size;
export const longName = (name: string) => PARAMETER_NAMES[name]?.[0] ?? name;
export const shortName = (name: string) =>
  PARAMETER_NAMES[name]?.[1] ?? name.toLowerCase();

const numberFormats = [
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }),
  new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }),
  new Intl.NumberFormat("id-ID", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }),
];

export function num(value: number | null, decimals: 1 | 2 = 2): string {
  return value === null
    ? "–"
    : numberFormats[decimals === 1 ? 1 : 0].format(value);
}

export const num1 = (value: number) => numberFormats[2].format(value);

export function pct(value: number | null): string {
  if (value === null) return "n/a";
  if (Math.round(Math.abs(value) * 10) === 0) return "0%";
  return `${value > 0 ? "+" : "-"}${num1(Math.abs(value))}%`;
}

export function mmss(seconds: number | null): string {
  if (seconds === null) return "–";
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
export const countWord = (count: number) =>
  [
    "nol",
    "satu",
    "dua",
    "tiga",
    "empat",
    "lima",
    "enam",
    "tujuh",
    "delapan",
    "sembilan",
    "sepuluh",
  ][count] ?? String(count);
export const agentFirstName = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .find(
      (word) => !/^(?:mas|mbak|mba|bang|kak|ibu|bu|pak|bapak)\.?$/i.test(word),
    ) || name;

export function scoreTone(score: number | null, open: boolean): AgentSlideTone {
  if (score === null) return "muted";
  if (open) return "open";
  if (score >= SIDAK_QA_TARGET) return "good";
  return score >= SIDAK_QA_NEAR_TARGET ? "warning" : "bad";
}

export function dateLabel(date: string | null, full = false): string {
  if (!date) return "–";
  const [year, month, day] = date.split("-").map(Number);
  return full
    ? `${day} ${MONTH[month]} ${year}`
    : `${day} ${MONTH_SHORT[month]}`;
}

export function jakartaDate(now: Date): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Jakarta",
    dateStyle: "short",
  }).format(now);
}

export const monthOfDate = (date: string) => Number(date.slice(5, 7));
export const weekdayOfDate = (date: string) =>
  (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
export const monthRange = (first: number, last: number) =>
  Array.from(
    { length: Math.max(0, last - first + 1) },
    (_, index) => first + index,
  );

interface Finding {
  month: number;
  date: string | null;
  time: string | null;
  seconds: number | null;
  parameter: string;
  critical: boolean;
}

export interface SlideTicket {
  number: string;
  month: number;
  date: string | null;
  time: string | null;
  seconds: number | null;
  findings: Finding[];
}

export function collectSlideData(
  detail: AgentDetailData,
  year: number,
  service: ServiceType,
  months: number[],
  openMonth: number | null,
) {
  const periodMonths = new Map(
    detail.periodSummaries
      .filter(
        (period) => period.year === year && period.serviceType === service,
      )
      .map((period) => [period.id, period.month]),
  );
  const indicators = new Map(
    detail.indicators.map((indicator) => [indicator.id, indicator]),
  );
  const countsByParameter = new Map<
    string,
    { critical: boolean; months: Map<number, number>; total: number }
  >();
  const findingsByMonth = new Map<number, Finding[]>();
  const ticketIdsByMonth = new Map<number, Set<string>>();
  const byTicket = new Map<string, SlideTicket>();
  const rows = detail.temuan
    .flatMap((row) => {
      const month = periodMonths.get(row.period_id);
      if (
        !month ||
        !months.includes(month) ||
        row.service_type !== service ||
        !isCountableFinding(row)
      )
        return [];
      const indicator = indicators.get(row.indicator_id);
      const parameter = indicator?.name ?? "Parameter tidak terpetakan";
      const duration = row.durasi_detik;
      const finding: Finding = {
        month,
        date: row.tanggal_layanan ?? null,
        time: row.jam_layanan ?? null,
        seconds: duration && duration > 0 ? duration : null,
        parameter,
        critical: indicator?.category === "critical",
      };
      return [
        {
          finding,
          number: row.no_tiket?.trim() || "–",
          key: row.no_tiket?.trim() || row.id,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.finding.month - b.finding.month ||
        (a.finding.date ?? "").localeCompare(b.finding.date ?? "") ||
        a.number.localeCompare(b.number),
    );

  for (const { finding, key, number } of rows) {
    const ticket = byTicket.get(key) ?? {
      number,
      month: finding.month,
      date: finding.date,
      time: finding.time,
      seconds: null,
      findings: [],
    };
    const counts = countsByParameter.get(finding.parameter) ?? {
      critical: finding.critical,
      months: new Map(),
      total: 0,
    };
    const monthlyFindings = findingsByMonth.get(finding.month) ?? [];
    const monthlyTicketIds =
      ticketIdsByMonth.get(finding.month) ?? new Set<string>();
    counts.months.set(
      finding.month,
      (counts.months.get(finding.month) ?? 0) + 1,
    );
    counts.total++;
    ticket.findings.push(finding);
    ticket.time ??= finding.time;
    if (finding.seconds !== null)
      ticket.seconds = Math.max(ticket.seconds ?? 0, finding.seconds);
    monthlyFindings.push(finding);
    monthlyTicketIds.add(key);
    byTicket.set(key, ticket);
    countsByParameter.set(finding.parameter, counts);
    findingsByMonth.set(finding.month, monthlyFindings);
    ticketIdsByMonth.set(finding.month, monthlyTicketIds);
  }

  const history = new Map(
    detail.scoreHistory
      .filter(
        (score) =>
          score.year === year &&
          score.service_type === service &&
          score.sessionCount > 0,
      )
      .map((score) => [score.month, score]),
  );
  const scores = months.map((month) => {
    const score = history.get(month);
    const findings = findingsByMonth.get(month) ?? [];
    return {
      month,
      open: month === openMonth,
      score: score?.finalScore ?? null,
      criticalScore: score?.criticalScore ?? null,
      nonCriticalScore: score?.nonCriticalScore ?? null,
      sessions: score?.sessionCount ?? 0,
      findings: findings.length,
      critical: findings.filter((row) => row.critical).length,
      tickets: ticketIdsByMonth.get(month)?.size ?? 0,
    };
  });
  const parameters = [...countsByParameter]
    .map(([name, counts]) => ({ name, ...counts }))
    .sort(
      (a, b) =>
        Number(b.critical) - Number(a.critical) ||
        nameOrder(a.name) - nameOrder(b.name) ||
        a.name.localeCompare(b.name, "id"),
    );

  return {
    tickets: [...byTicket.values()],
    findings: rows.map((row) => row.finding),
    scores,
    parameters,
  };
}

export type SlideData = ReturnType<typeof collectSlideData>;
