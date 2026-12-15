import {
  isSidakSessionBeforeCutoff,
  type ServiceType,
  type ServiceWeight,
  type QAIndicator,
  type ScoringMode,
} from "@trainers/types";

export const DEFAULT_SERVICE_WEIGHTS: Record<ServiceType, ServiceWeight> = {
  call: {
    service_type: "call",
    critical_weight: 0.5,
    non_critical_weight: 0.5,
    scoring_mode: "weighted",
  },
  chat: {
    service_type: "chat",
    critical_weight: 0.5,
    non_critical_weight: 0.5,
    scoring_mode: "weighted",
  },
  email: {
    service_type: "email",
    critical_weight: 0.65,
    non_critical_weight: 0.35,
    scoring_mode: "weighted",
  },
  cso: {
    service_type: "cso",
    critical_weight: 0.5,
    non_critical_weight: 0.5,
    scoring_mode: "weighted",
  },
  pencatatan: {
    service_type: "pencatatan",
    critical_weight: 0.9,
    non_critical_weight: 0.1,
    scoring_mode: "flat",
  },
  bko: {
    service_type: "bko",
    critical_weight: 0.5,
    non_critical_weight: 0.5,
    scoring_mode: "no_category",
  },
  slik: {
    service_type: "slik",
    critical_weight: 0.6,
    non_critical_weight: 0.4,
    scoring_mode: "weighted",
  },
};

export const SERVICE_LABELS: Record<ServiceType, string> = {
  call: "Call",
  chat: "Chat",
  email: "Email",
  cso: "CSO",
  pencatatan: "Pencatatan",
  bko: "BKO",
  slik: "SLIK",
};

export const DEFAULT_SERVICE_FOLDER_MAP: Record<string, string> = {
  call: "Tim Call",
  chat: "Tim Digital Chat",
  email: "Tim Email",
  cso: "Tim Mix",
  pencatatan: "Tim Mix",
  bko: "Tim BKO",
};


function scoreSession(
  indicators: QAIndicator[],
  temuan: { indicator_id: string; nilai: number }[],
  weight: ServiceWeight = DEFAULT_SERVICE_WEIGHTS["call"],
): number {
  const getNilai = (ind: QAIndicator) => {
    const t = temuan.find((f) => f.indicator_id === ind.id);
    return t ? t.nilai : 3;
  };

  if (weight.scoring_mode === "flat" || weight.scoring_mode === "no_category") {
    let totalB = 0,
      earnedB = 0;
    indicators.forEach((ind) => {
      totalB += ind.bobot;
      earnedB += (getNilai(ind) / 3) * ind.bobot;
    });
    return totalB === 0 ? 100 : (earnedB / totalB) * 100;
  }

  const calcCat = (cat: "critical" | "non_critical") => {
    const inds = indicators.filter((i) => i.category === cat);
    let total = 0,
      earned = 0;
    inds.forEach((ind) => {
      total += ind.bobot;
      earned += (getNilai(ind) / 3) * ind.bobot;
    });
    return total === 0 ? 100 : (earned / total) * 100;
  };

  return (
    calcCat("non_critical") * weight.non_critical_weight +
    calcCat("critical") * weight.critical_weight
  );
}

export function calculateSessionScoreFromTemuan(
  indicators: QAIndicator[],
  temuan: { indicator_id: string; nilai: number }[],
  serviceWeight: ServiceWeight = DEFAULT_SERVICE_WEIGHTS["call"],
): number {
  return scoreSession(indicators, temuan, serviceWeight);
}

export const NILAI_LABELS: Record<number, string> = {
  0: "Sangat Tidak Sesuai",
  1: "Tidak Sesuai",
  2: "Perlu Perbaikan",
  3: "Sesuai",
};

export const NILAI_BADGE_COLORS: Record<number, string> = {
  0: "bg-rose-500",
  1: "bg-orange-500",
  2: "bg-amber-500",
  3: "bg-green-500",
};

export function resolveServiceTypeFromTeam(tim?: string | null): string {
  const map: Record<string, string> = {
    Telepon: "call", Chat: "chat", Email: "email",
    Mix: "cso", BKO: "bko", "Tim BKO": "bko", SLIK: "slik",
  };
  return map[tim ?? ""] || "call";
}

export interface QAScoreResult {
  finalScore: number;
  nonCriticalScore: number;
  criticalScore: number;
  sessionCount: number;
  mode: ScoringMode;
  /**
   * Sesi yang tidak ikut dipilih karena tanggal layanannya sebelum awal
   * periode (mode `aturan_qa`). Tetap dihitung di `sessionCount`.
   */
  excludedSessionCount: number;
}

type ScoringTemuan = {
  indicator_id: string;
  nilai: number;
  no_tiket?: string | null;
  tanggal_layanan?: string | null;
  created_at?: string;
  period_id?: string;
};

export interface QAScoreOptions {
  /**
   * Tanggal `YYYY-MM-DD`. Sesi yang tanggal layanannya sebelum tanggal ini
   * tidak ikut dipilih sebagai 5 sesi terburuk (sama dengan API).
   */
  excludeServiceBefore?: string | null;
}

const MAX_SAMPLING = 5;

/** Kunci sesi sama dengan `getTemuanSessionKey` di API. */
function sessionKeyOf(t: ScoringTemuan, index: number): string {
  return (
    t.no_tiket?.trim() || `__no_ticket_${t.created_at ?? t.period_id ?? index}`
  );
}

/**
 * Skor QA satu agen di satu periode, dengan cara hitung yang sama dengan
 * `calculateQAScoreFromTemuan` di API (apps/api/src/lib/scoring.ts), supaya
 * skor sementara di Input Temuan sama dengan nilai di dashboard:
 * skor tiap sesi dihitung dari temuan sesi itu sendiri, lalu skor akhir adalah
 * rata-rata 5 sesi terendah (kurang dari 5 diisi 100). Skor kategori memakai
 * nilai terendah tiap parameter dari sesi yang dipilih, seperti API.
 */
export function calculateQAScoreFromTemuan(
  indicators: QAIndicator[],
  temuan: ScoringTemuan[],
  activeWeight: ServiceWeight,
  options: QAScoreOptions = {},
): QAScoreResult | null {
  if (!indicators.length) return null;

  const sessions = new Map<string, ScoringTemuan[]>();
  temuan.forEach((t, index) => {
    const key = sessionKeyOf(t, index);
    const rows = sessions.get(key);
    if (rows) rows.push(t);
    else sessions.set(key, [t]);
  });

  const cutoff = options.excludeServiceBefore || null;
  const selectable = [...sessions.values()].filter(
    (rows) => !isSidakSessionBeforeCutoff(rows, cutoff),
  );

  const sessionScores = selectable
    .map((rows) => scoreSession(indicators, rows, activeWeight))
    .sort((a, b) => a - b)
    .slice(0, MAX_SAMPLING);
  while (sessionScores.length < MAX_SAMPLING) sessionScores.push(100);
  const final =
    sessionScores.reduce((sum, score) => sum + score, 0) / MAX_SAMPLING;

  const scoredRows = selectable.flat();
  const categoryScore = (cat: "critical" | "non_critical"): number => {
    const catInds = indicators.filter((i) => i.category === cat);
    if (catInds.length === 0) return 100;
    let total = 0,
      earned = 0;
    catInds.forEach((ind) => {
      const values = scoredRows
        .filter((t) => t.indicator_id === ind.id)
        .map((t) => t.nilai);
      const nilai = values.length > 0 ? Math.min(...values) : 3;
      total += ind.bobot;
      earned += (nilai / 3) * ind.bobot;
    });
    return total === 0 ? 100 : (earned / total) * 100;
  };

  const weighted = activeWeight.scoring_mode === "weighted";
  return {
    finalScore: Math.round(final),
    // Mode flat dan tanpa kategori hanya menampilkan skor akhir.
    nonCriticalScore: Math.round(weighted ? categoryScore("non_critical") : final),
    criticalScore: Math.round(weighted ? categoryScore("critical") : final),
    sessionCount: sessions.size,
    excludedSessionCount: sessions.size - selectable.length,
    mode: activeWeight.scoring_mode,
  };
}
