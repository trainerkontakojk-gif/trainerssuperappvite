import { z } from "zod";
import { serviceTypeSchema } from "./sidak";
import type { IntensityBucket } from "./sidak-heatmap-intensity";

const month = z.coerce.number<string>().int().min(1).max(12).optional();

export const sidakAgentSlideReportQuerySchema = z.object({
  year: z.coerce.number<string>().int().min(2000).max(2100).optional(),
  service: serviceTypeSchema.optional(),
  startMonth: month,
  endMonth: month,
  teamLabel: z.string().trim().max(48).optional(),
});

export type SidakAgentSlideReportQuery = z.output<
  typeof sidakAgentSlideReportQuerySchema
>;

export type AgentSlideTone = "good" | "warning" | "bad" | "open" | "muted";
export type AgentSlideCell = string | { text: string; tone: AgentSlideTone };

export interface AgentSlideTable {
  headers: string[];
  rows: AgentSlideCell[][];
  highlightRow?: number;
}

type SlideFrame = {
  title: string;
  lede?: string;
  footer?: string;
  notes: string;
};

type SlideContent =
  | { kind: "cover"; subtitle: string; facts: [string, string][] }
  | {
      kind: "score";
      team: string;
      batch: string;
      headline: {
        label: string;
        value: string;
        status: string;
        tone: AgentSlideTone;
        change: string;
      };
      ranks: { label: string; value: string }[];
      rankNote: string;
      minimum: number;
      target: number;
      bars: {
        label: string;
        score: number | null;
        value: string;
        status: string;
        tone: AgentSlideTone;
        detail: string;
      }[];
    }
  | {
      kind: "trend";
      bars: {
        label: string;
        critical: number;
        nonCritical: number;
        tickets: string;
        perTicket: string;
      }[];
      /** `null` bila periode lebih dari 4 bulan: tabel pindah ke `parameterTrend`. */
      table: AgentSlideTable | null;
    }
  | { kind: "parameterTrend"; table: AgentSlideTable }
  | { kind: "serviceHours"; table: AgentSlideTable }
  | { kind: "comparison"; table: AgentSlideTable }
  | {
      /** Kisi gaya kontribusi: kolom = minggu Senin–Minggu tanpa jeda bulan. */
      kind: "calendar";
      weeks: number;
      /** Label bulan dimulai di kolom minggu penuh pertama bulan itu. */
      months: { label: string; column: number }[];
      days: {
        column: number;
        weekday: number;
        level: IntensityBucket["level"];
        future: boolean;
      }[];
      legend: { label: string; level: IntensityBucket["level"] }[];
      weekdays: {
        label: string;
        parameters: number;
        tickets: number;
        highest: boolean;
      }[];
    }
  | {
      kind: "duration";
      bars: {
        label: string;
        detail: string;
        seconds: number;
        value: string;
        benchmark: boolean;
      }[];
      table: AgentSlideTable;
      annotations: string[];
    }
  | {
      /** Durasi per bulan untuk periode lebih dari 4 bulan. */
      kind: "durationTrend";
      bars: {
        label: string;
        detail: string;
        /** `null` bila tiket bulan itu kurang dari 3: tanpa bar. */
        seconds: number | null;
        value: string;
      }[];
      references: { label: string; seconds: number; value: string }[];
    }
  | {
      kind: "matrix";
      months: { label: string; columns: number }[];
      days: string[];
      rows: { label: string; critical: boolean; columns: number[] }[];
    }
  | { kind: "tickets"; table: AgentSlideTable }
  | {
      /**
       * Posisi agen di matriks kuadran timnya (skor QA × jumlah temuan).
       * Dibuat di browser dari Ranking tim, hanya untuk staf; API tidak
       * pernah mengirim slide ini. Agen lain tanpa nama.
       */
      kind: "quadrant";
      agentId: string;
      team: string;
      agents: { agentId: string; score: number; defects: number }[];
    };

export type AgentReportSlide = SlideFrame & SlideContent;

export interface SidakAgentSlideReport {
  photoUrl: string | null;
  /** Jendela audit yang dipakai semua slide (bulan 1–12, inklusif). */
  period: { year: number; startMonth: number; endMonth: number };
  slides: AgentReportSlide[];
}

export const SIDAK_QA_TARGET = 95;
export const SIDAK_QA_NEAR_TARGET = 85;
