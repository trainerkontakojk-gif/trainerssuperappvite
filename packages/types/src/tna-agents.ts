import type { PhotoFrameValue } from "./profiler";
import type { RootCauseClusterId, ServiceType } from "./sidak";

/**
 * TNA "Prioritas agen" (plans/markdown/tna-prioritas-agen.md): which agents
 * need coaching, from the last three closed SIDAK periods.
 */
export type TnaAgentCategory =
  | "coaching"
  | "pantau"
  | "perbaiki"
  | "pertahankan"
  | "data_kurang";

/** Coaching only: how the 12 periods before the last three looked. */
export type TnaCoachingPattern = "berulang" | "baru_turun" | "riwayat_pendek";

export interface TnaMonth {
  year: number;
  month: number;
}

export interface TnaAgentPriority {
  peserta_id: string;
  nama: string;
  tim: string | null;
  foto_url: string | null;
  photo_frame: PhotoFrameValue | null;
  service_type: ServiceType;
  category: TnaAgentCategory;
  /** The last three closed periods, oldest first; null when not audited. */
  months: (TnaMonth & { score: number | null })[];
  /** Mean of the three periods; null when one of them is missing. */
  mean: number | null;
  /** Mean of the 12 periods before them; null with fewer than three. */
  history_mean: number | null;
  history_months: number;
  history_low_months: number;
  pattern: TnaCoachingPattern | null;
  /** Coaching only because of Proper Input findings. */
  proper_input_driven: boolean;
  /** Left the coaching category within the last three periods. */
  recently_improved: boolean;
  /** Parameter to work on; Proper Input only when nothing else recurs. */
  focus: { name: string; months: number; findings: number } | null;
}

export interface TnaAgentPriorityList {
  /** Last closed period with audits; null before any period closes. */
  period: TnaMonth | null;
  target: number;
  /** Most urgent first. */
  agents: TnaAgentPriority[];
}

export interface TnaAgentParameter {
  name: string;
  /** Kept in the score, listed apart because it almost always recurs. */
  proper_input: boolean;
  /** Findings in each of the last three periods, oldest first. */
  findings: [number, number, number];
}

export interface TnaAgentPattern {
  cluster_id: RootCauseClusterId;
  label: string;
  recommendation: string;
  findings: number;
}

export interface TnaAgentTicket extends TnaMonth {
  id: string;
  no_tiket: string | null;
  tanggal_layanan: string | null;
  jam_layanan: string | null;
  parameter: string;
  cluster_id: RootCauseClusterId;
  ketidaksesuaian: string | null;
  sebaiknya: string | null;
}

export interface TnaAgentTraining {
  session_id: string;
  program_name: string;
  title: string;
  start_date: string;
  end_date: string;
  /** Mean score of up to three audited periods on each side of the session. */
  score_before: number | null;
  score_after: number | null;
}

export interface TnaAgentPriorityDetail {
  period: TnaMonth;
  target: number;
  agent: TnaAgentPriority;
  /** Up to 24 closed periods, oldest first. */
  history: (TnaMonth & { score: number | null })[];
  /** First period of the current unbroken coaching stretch. */
  coaching_since: TnaMonth | null;
  parameters: TnaAgentParameter[];
  patterns: TnaAgentPattern[];
  /** Findings of the last three periods, newest first. */
  tickets: TnaAgentTicket[];
  trainings: TnaAgentTraining[];
  /** Whether the agent's login is linked in Profiler. */
  account_linked: boolean;
}

export type TnaCoachingLeaveReason =
  | "membaik"
  | "pindah_layanan"
  | "tidak_diaudit"
  | "resign";

export interface TnaCoachingChange {
  peserta_id: string;
  nama: string;
  service_type: ServiceType;
  mean: number | null;
}

/** Who joined and left the coaching list since the previous closed period. */
export interface TnaCoachingChanges {
  period: TnaMonth;
  previous: TnaMonth;
  /** Coaching agents per period, oldest first; the last one is `period`. */
  history: (TnaMonth & { count: number })[];
  entered: (TnaCoachingChange & { low_months: number })[];
  left: (TnaCoachingChange & {
    reason: TnaCoachingLeaveReason;
    /** Category now; null when the agent is no longer listed. */
    category: TnaAgentCategory | null;
  })[];
}
