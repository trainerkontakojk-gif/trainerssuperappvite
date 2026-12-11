import type { ChatMessage, KetikEducation } from "./ketik";
import type { SimulationSubjectSnapshot } from "./simulation-subject";
import type {
  EmailMessage,
  PdktEvaluationResult,
  PdktSessionConfig,
} from "./pdkt";
import type { VoiceQualityAssessment } from "./telefun-assessment";
import type { TelefunTranscriptEntry } from "./telefun-transcript";

export type MonitoringReviewStatus =
  | "not_started"
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface MonitoringConsumerMetadata {
  consumer_nik?: string | null;
  consumer_email?: string | null;
  consumer_name?: string | null;
  consumer_phone?: string | null;
  consumer_city?: string | null;
  consumer_gender?: string | null;
  consumer_type?: string | null;
  recipient?: string | null;
  contact?: string | null;
}

export interface MonitoringLegacyKetikMessage {
  role: "user" | "ai" | "agent" | "consumer" | "system";
  text: string;
  timestamp?: string;
  sender?: string;
  content?: string;
}

export type MonitoringKetikMessage = ChatMessage & {
  role?: "user" | "ai" | "agent" | "consumer" | "system";
  content?: string;
};

export type MonitoringEmailMessage = EmailMessage & {
  type?: "received" | "sent";
  content?: string;
  role?: string;
  sender?: string;
  text?: string;
};

export type MonitoringTelefunTranscriptEntry = TelefunTranscriptEntry & {
  role?: string;
  content?: string;
  sender?: string;
};

export interface MonitoringEmailPreview {
  type?: "received" | "sent";
  subject: string;
  body: string;
  role?: string;
  sender?: string;
  text?: string;
  content?: string;
}

export type MonitoringHistoryPayload =
  | MonitoringKetikMessage[]
  | MonitoringLegacyKetikMessage[]
  | MonitoringEmailMessage[]
  | MonitoringEmailPreview[]
  | MonitoringTelefunTranscriptEntry[]
  | string
  | null;

export interface MonitoringScoreSummary {
  final?: number;
  empathy?: number;
  probing?: number;
  resolution?: number;
  typo?: number;
  compliance?: number;
}

export type MonitoringPdktEvaluation = PdktEvaluationResult & {
  typos_count: number;
  clarity_issues_count: number;
  content_gaps_count: number;
};

export type MonitoringPdktEvaluationSummary = {
  score?: number;
  feedback?: string;
  typos_count: number;
  clarity_issues_count: number;
  content_gaps_count: number;
  typos?: string[];
  clarityIssues?: string[];
  contentGaps?: string[];
};

export interface MonitoringKetikSession {
  consumer_nik?: string | null;
  consumer_email?: string | null;
  consumer_name: string | null;
  consumer_phone: string | null;
  consumer_city: string | null;
  simulation_duration: number | null;
  messages: MonitoringKetikMessage[];
}

export interface MonitoringPdktSession extends MonitoringConsumerMetadata {
  config: PdktSessionConfig | null;
  emails: MonitoringEmailMessage[];
  evaluation: PdktEvaluationResult | null;
  evaluation_error: string | null;
  evaluation_status: MonitoringReviewStatus;
  time_taken: number | null;
}

export type MonitoringTelefunAssessment = VoiceQualityAssessment & {
  overall_score: number;
  speaking_rate_wpm: number;
  intonation_score: number;
  articulation_score: number;
  filler_words_count: number;
  emotional_tone: string;
  highlights: string[];
};

export interface MonitoringTelefunCoaching {
  recommendations: Array<{ text: string; priority: number }>;
  generated_at: string | null;
}

export interface MonitoringHistoryEntry extends MonitoringConsumerMetadata {
  id: string;
  user_id: string;
  module: "ketik" | "pdkt" | "telefun";
  scenario_title: string;
  created_at: string;
  duration_seconds: number;
  score: number | null;
  history: MonitoringHistoryPayload;
  user_email?: string;
  user_role?: string;
  review_status: MonitoringReviewStatus;
  scores?: MonitoringScoreSummary;
  ketik_session?: MonitoringKetikSession;
  pdkt_session?: MonitoringPdktSession;
  pdkt_evaluation?: MonitoringPdktEvaluationSummary;
  telefun_assessment?: MonitoringTelefunAssessment;
  telefun_coaching?: MonitoringTelefunCoaching;
  telefun_legacy?: boolean;
  simulationSubject?: SimulationSubjectSnapshot | null;
}

/** Judul, waktu, dan pelaksana untuk kepala halaman detail sesi. */
export interface MonitoringReviewHeader {
  scenario_title: string;
  occurred_at: string | null;
  actor_name: string | null;
  /** Lama sesi sebenarnya dalam detik (KETIK dihitung dari transkrip). */
  duration_seconds: number | null;
}

export interface KetikMonitoringReview {
  module: "ketik";
  header?: MonitoringReviewHeader;
  user_id?: string | null;
  user_email?: string | null;
  user_role?: string | null;
  simulationSubject?: SimulationSubjectSnapshot | null;
  review_status: MonitoringReviewStatus;
  scores: MonitoringScoreSummary;
  session: {
    consumerName: string | null;
    consumerPhone: string | null;
    consumerCity: string | null;
    consumerNik?: string | null;
    consumerEmail?: string | null;
    simulationDuration: number | null;
    messages: MonitoringKetikMessage[];
  } | null;
  review: {
    id: string;
    sessionId: string;
    aiSummary: string;
    strengths: string[];
    weaknesses: string[];
    coachingFocus: string[];
    education?: KetikEducation | null;
    createdAt: string;
  } | null;
  typos: Array<{
    id: string;
    sessionId: string;
    messageId: string;
    originalWord: string;
    correctedWord: string;
    severity: string;
  }>;
}

export interface PdktMonitoringReview {
  module: "pdkt";
  header?: MonitoringReviewHeader;
  user_id: string | null;
  user_email: string | null;
  user_role: string | null;
  simulationSubject: SimulationSubjectSnapshot | null;
  review_status: MonitoringReviewStatus;
  session:
    | (Pick<
        MonitoringPdktSession,
        | "config"
        | "emails"
        | "consumer_name"
        | "consumer_type"
        | "recipient"
        | "contact"
      > & {
        created_at: string | null;
      })
    | null;
  evaluation: PdktEvaluationResult | null;
  emails: MonitoringEmailMessage[];
  evaluation_error: string | null;
  time_taken: number | null;
}

export interface TelefunMonitoringReview {
  module: "telefun";
  header?: MonitoringReviewHeader;
  user_id?: string | null;
  user_email?: string | null;
  user_role?: string | null;
  simulationSubject?: SimulationSubjectSnapshot | null;
  review_status: MonitoringReviewStatus;
  score: number | null;
  recording_path: string | null;
  agent_recording_path: string | null;
  recording_url: string | null;
  scenario_title: string | null;
  duration_seconds: number | null;
  voice_assessment: VoiceQualityAssessment | null;
  transcript: MonitoringTelefunTranscriptEntry[];
  ai_summary: string | null;
  strengths: string[] | null;
  weaknesses: string[] | null;
  coaching_focus: string[] | null;
  consumer_name: string | null;
  consumer_phone: string | null;
  consumer_city: string | null;
  consumer_gender: string | null;
  persona_config: { consumerType: string } | null;
  coaching_recommendations: Array<{ text: string; priority: number }>;
  coaching_generated_at: string | null;
  telefun_legacy: boolean;
}

export interface MonitoringReviewByModule {
  ketik: KetikMonitoringReview;
  pdkt: PdktMonitoringReview;
  telefun: TelefunMonitoringReview;
}

/** Riwayat Monitoring: satu baris ringkas per sesi, tanpa isi transkrip. */
export const MONITORING_HISTORY_PAGE_SIZE = 25;

/** `processing` di filter juga mencakup sesi `pending`. */
export type MonitoringHistoryStatusFilter =
  | "completed"
  | "processing"
  | "failed"
  | "not_started";

export interface MonitoringSessionRow {
  id: string;
  module: "ketik" | "pdkt" | "telefun";
  user_id: string | null;
  occurred_at: string;
  scenario_title: string;
  consumer_name: string | null;
  duration_seconds: number | null;
  score: number | null;
  score_scale: 10 | 100;
  review_status: MonitoringReviewStatus;
  legacy: boolean;
  /** Peserta yang disimulasikan, atau akun pelaksana bila tidak ada. */
  participant: { name: string | null; batch: string | null };
  actor: { email: string | null; name: string | null; role: string | null };
  simulationSubject: SimulationSubjectSnapshot;
}

export interface MonitoringSessionCounts {
  ketik: number;
  pdkt: number;
  telefun: number;
  completed: number;
  processing: number;
  failed: number;
  not_started: number;
}

export type MonitoringHistoryScope =
  | { kind: "all" }
  | { kind: "team"; batches: string[]; teams: string[] }
  | { kind: "none" };

export interface MonitoringSessionPage {
  rows: MonitoringSessionRow[];
  total: number;
  page: number;
  page_size: number;
  counts: MonitoringSessionCounts;
  scope: MonitoringHistoryScope;
}

/**
 * Pemakaian akun (Monitoring): permintaan ke API dan data yang dibaca API dari
 * Supabase atas nama satu akun selama beberapa hari terakhir. Baris dengan
 * `user_id` null adalah pekerjaan tanpa akun (latar belakang dan rute publik)
 * di satu server, yang namanya ada di `instance`.
 */
export interface AccountUsageItem {
  user_id: string | null;
  full_name: string | null;
  role: string | null;
  instance: string | null;
  requests: number;
  bytes_read: number;
  top_module: string | null;
  last_seen_at: string | null;
}

export const ACCOUNT_USAGE_DAY_OPTIONS = [7, 30, 90] as const;

export interface AccountUsageSummary {
  days: number;
  items: AccountUsageItem[];
}
