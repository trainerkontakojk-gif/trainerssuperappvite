import type {
  PdktEvaluationScoreBreakdown,
  PdktMailboxListItem,
} from "@trainers/types";
import {
  PDKT_DIMENSION_LABELS,
  PDKT_DIMENSION_SCORE_FIELDS,
} from "../../../lib/pdkt-dimensions";
import { PDKT_NO_SUBJECT } from "./emailDisplay";
import { formatPdktSubjectLabel, type SessionHistory } from "./sessionHistory";

/** Jumlah sesi telaah terbaru yang dipakai untuk rata-rata dan profil aspek. */
export const PDKT_LANDING_REVIEW_WINDOW = 5;
/** Batas email belum dibalas dan telaah gagal di "Perlu tindak lanjut". */
const LIST_LIMIT = 3;
const RECENT_LIMIT = 5;

type PdktAspectAverage = { label: string; score: number };

export interface PdktUnrepliedEmail {
  id: string;
  subject: string;
  meta: string;
  createdAt: string;
}

export interface PdktReviewedSession {
  session: SessionHistory;
  subject: string;
  subjectLabel: string;
  timestamp: string;
  score: number;
  /** Aspek dengan skor terendah di sesi ini, bila rinciannya ada. */
  lowestAspect: string | null;
}

export interface PdktFailedReview {
  session: SessionHistory;
  subject: string;
  subjectLabel: string;
  timestamp: string;
}

export interface PdktLandingSummary {
  waiting: { count: number; oldestAt: string | null };
  average: { score: number; sessions: number } | null;
  reviewing: number;
  unreplied: PdktUnrepliedEmail[];
  /** Telaah AI yang gagal, terbaru dulu. */
  failed: PdktFailedReview[];
  /** Rata-rata tiap aspek atas jendela telaah yang sama dengan `average`. */
  aspects: PdktAspectAverage[];
  /** Sesi di jendela itu yang punya rincian skor (dasar `aspects`). */
  aspectSessions: number;
  /** Aspek dengan rata-rata terendah di `aspects`. */
  focus: PdktAspectAverage | null;
  recent: PdktReviewedSession[];
}

function toTime(value: string | Date | null | undefined): number {
  const time = value ? new Date(value).getTime() : Number.NaN;
  return Number.isFinite(time) ? time : 0;
}

/** Waktu ISO untuk tampilan; kosong bila tidak terbaca (tampil sebagai "-"). */
function isoTime(value: string | Date | null | undefined): string {
  const time = toTime(value);
  return time ? new Date(time).toISOString() : "";
}

function readScore(session: SessionHistory): number | null {
  const score = session.evaluation?.score;
  return typeof score === "number" && Number.isFinite(score) ? score : null;
}

function readBreakdown(
  session: SessionHistory,
): PdktEvaluationScoreBreakdown | null {
  const breakdown = session.evaluation?.scoreBreakdown;
  return breakdown && typeof breakdown === "object" ? breakdown : null;
}

function sessionSubject(session: SessionHistory): string {
  const emails = Array.isArray(session.emails) ? session.emails : [];
  const subject = emails.find(
    (email) => typeof email?.subject === "string" && email.subject.trim(),
  )?.subject;
  if (typeof subject === "string") return subject.trim();
  return PDKT_NO_SUBJECT;
}

function mailboxMeta(item: PdktMailboxListItem): string {
  const subject = item.simulationSubject;
  if (subject?.type === "participant") {
    return `Untuk ${formatPdktSubjectLabel(subject, {
      includeParticipantDetails: true,
    }).replaceAll(" — ", " · ")}`;
  }
  if (item.created_by_user?.is_current_user) return "Latihan Anda sendiri";
  const creator = item.created_by_user?.full_name?.trim();
  return creator ? `Dibuat oleh ${creator}` : "Latihan mandiri";
}

/**
 * Rata-rata tiap aspek atas `sessions`, dalam urutan tampilan
 * `PDKT_DIMENSION_SCORE_FIELDS`. Aspek tanpa nilai di semua sesi dilewati.
 */
function aspectAverages(
  sessions: readonly SessionHistory[],
): PdktAspectAverage[] {
  const averages: PdktAspectAverage[] = [];
  for (const [dimension, key] of PDKT_DIMENSION_SCORE_FIELDS) {
    const values = sessions
      .map((session) => readBreakdown(session)?.[key])
      .filter((value): value is number => typeof value === "number");
    if (values.length === 0) continue;
    averages.push({
      label: PDKT_DIMENSION_LABELS[dimension],
      score: Math.round(
        values.reduce((total, value) => total + value, 0) / values.length,
      ),
    });
  }
  return averages;
}

/** Aspek terendah; seri dimenangkan aspek yang tampil lebih dulu. */
function lowestAspect(
  aspects: readonly PdktAspectAverage[],
): PdktAspectAverage | null {
  return aspects.reduce<PdktAspectAverage | null>(
    (lowest, aspect) =>
      !lowest || aspect.score < lowest.score ? aspect : lowest,
    null,
  );
}

/**
 * Ringkasan halaman awal PDKT dari data yang sudah dimuat (riwayat + daftar
 * kotak masuk). Tidak ada angka yang dikarang: bagian tanpa data mengembalikan
 * `null` atau daftar kosong.
 */
export function summarizePdktLanding(
  history: readonly SessionHistory[],
  mailbox: readonly PdktMailboxListItem[],
): PdktLandingSummary {
  const open = mailbox
    .filter((item) => item.status === "open")
    .sort((a, b) => toTime(a.created_at) - toTime(b.created_at));

  const reviewed = history
    .filter(
      (session) =>
        session.evaluationStatus === "completed" && readScore(session) !== null,
    )
    .sort((a, b) => toTime(b.timestamp) - toTime(a.timestamp));
  const window = reviewed.slice(0, PDKT_LANDING_REVIEW_WINDOW);
  const aspects = aspectAverages(window);
  const average = window.length
    ? {
        score: Math.round(
          window.reduce((total, session) => total + readScore(session)!, 0) /
            window.length,
        ),
        sessions: window.length,
      }
    : null;

  return {
    waiting: { count: open.length, oldestAt: open[0]?.created_at ?? null },
    average,
    reviewing: history.filter(
      (session) =>
        session.evaluationStatus === "pending" ||
        session.evaluationStatus === "processing",
    ).length,
    unreplied: open.slice(0, LIST_LIMIT).map((item) => ({
      id: item.id,
      subject: item.subject?.trim() || PDKT_NO_SUBJECT,
      meta: mailboxMeta(item),
      createdAt: item.created_at,
    })),
    failed: history
      .filter((session) => session.evaluationStatus === "failed")
      .sort((a, b) => toTime(b.timestamp) - toTime(a.timestamp))
      .slice(0, LIST_LIMIT)
      .map((session) => ({
        session,
        subject: sessionSubject(session),
        subjectLabel: formatPdktSubjectLabel(session.simulationSubject),
        timestamp: isoTime(session.timestamp),
      })),
    aspects,
    aspectSessions: window.filter((session) => readBreakdown(session)).length,
    focus: lowestAspect(aspects),
    recent: reviewed.slice(0, RECENT_LIMIT).map((session) => ({
      session,
      subject: sessionSubject(session),
      subjectLabel: formatPdktSubjectLabel(session.simulationSubject),
      timestamp: isoTime(session.timestamp),
      score: readScore(session)!,
      lowestAspect: lowestAspect(aspectAverages([session]))?.label ?? null,
    })),
  };
}

const WIB_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function wibDayNumber(time: number): number {
  return Date.parse(`${WIB_DAY.format(time)}T00:00:00Z`) / 86_400_000;
}

/** "Hari ini", "Kemarin", atau "N hari lalu" menurut tanggal WIB. */
export function formatPdktRelativeDay(
  value: string | null | undefined,
  now: number = Date.now(),
): string {
  const time = toTime(value);
  if (!time) return "-";
  const days = Math.max(0, wibDayNumber(now) - wibDayNumber(time));
  if (days === 0) return "Hari ini";
  if (days === 1) return "Kemarin";
  return `${days} hari lalu`;
}

const WIB_DATE = new Intl.DateTimeFormat("id-ID", {
  timeZone: "Asia/Jakarta",
  day: "numeric",
  month: "short",
  year: "numeric",
});

export function formatPdktDate(value: string): string {
  const time = toTime(value);
  return time ? WIB_DATE.format(time) : "-";
}

/** "… · masuk 3 hari lalu"; tanpa keterangan bila tanggalnya tidak terbaca. */
export function withPdktArrival(meta: string, createdAt: string): string {
  const day = formatPdktRelativeDay(createdAt);
  return day === "-" ? meta : `${meta} · masuk ${day.toLowerCase()}`;
}

/** Pengguna baru: belum ada satu pun sesi yang bisa diringkas. */
export const isNewPdktUser = (summary: PdktLandingSummary): boolean =>
  summary.waiting.count === 0 &&
  summary.unreplied.length === 0 &&
  summary.failed.length === 0 &&
  summary.reviewing === 0 &&
  summary.recent.length === 0 &&
  !summary.average;
