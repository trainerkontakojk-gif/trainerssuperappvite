import {
  ServiceType,
  ServiceWeight,
  QAIndicator,
  QAScore,
  ScoreDetail,
  formatQAIndicatorName,
} from "@trainers/types";

export const VALID_SERVICE_TYPES: ServiceType[] = [
  "call",
  "chat",
  "email",
  "cso",
  "pencatatan",
  "bko",
  "slik",
];

export function isServiceType(
  value: string | null | undefined,
): value is ServiceType {
  return (
    typeof value === "string" &&
    VALID_SERVICE_TYPES.includes(value as ServiceType)
  );
}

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

export const TIM_TO_DEFAULT_SERVICE: Record<string, ServiceType> = {
  Telepon: "call",
  Chat: "chat",
  Email: "email",
  Mix: "cso",
  BKO: "bko",
  "Tim BKO": "bko",
  SLIK: "slik",
};

export function resolveServiceTypeFromTeam(team?: string | null): ServiceType {
  if (!team) return "call";
  const raw: string = team.trim().toLowerCase();
  if (isServiceType(raw)) return raw;
  const ALIAS_MAP: Record<string, ServiceType> = {
    mix: "cso",
    cso: "cso",
    telepon: "call",
    call: "call",
    chat: "chat",
    email: "email",
    bko: "bko",
    slik: "slik",
    pencatatan: "pencatatan",
  };
  for (const [alias, service] of Object.entries(ALIAS_MAP)) {
    if (raw.includes(alias)) return service;
  }
  for (const [key, value] of Object.entries(TIM_TO_DEFAULT_SERVICE)) {
    if (raw === key.trim().toLowerCase()) return value;
  }
  return "call";
}

export function computeEffectiveService(
  serviceOverride: ServiceType | null | undefined,
  agentTim: string | null | undefined,
  fallbackService: ServiceType | null | undefined,
): ServiceType {
  return (
    serviceOverride ??
    (agentTim ? resolveServiceTypeFromTeam(agentTim) : null) ??
    fallbackService ??
    "call"
  );
}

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

/**
 * Jumlah sesi terburuk yang dipakai untuk skor agent. Kalau sesi kurang dari
 * angka ini, sisa slot diisi 100 (padding).
 */
export const MAX_SAMPLING = 5;

/**
 * Kunci sesi SIDAK. `no_tiket` yang sudah di-trim adalah kunci utama; baris
 * tanpa nomor tiket memakai fallback yang sama seperti scoring. `index` adalah
 * posisi baris di dalam himpunan yang diskor (biasanya baris satu agent pada
 * satu periode), bukan indeks global.
 */
export function getTemuanSessionKey(
  row: { no_tiket?: string | null; created_at?: string; period_id?: string },
  index: number,
): string {
  return (
    row.no_tiket?.trim() ||
    `__no_ticket_${row.created_at ?? row.period_id ?? index}`
  );
}

export type QAScoreOptions = {
  /**
   * Tanggal `YYYY-MM-DD`. Sesi yang tanggal layanannya sebelum tanggal ini
   * tidak ikut dipilih sebagai 5 sesi terburuk (pengaturan `aturan_qa`).
   * `null` atau kosong: semua sesi ikut dipilih.
   */
  excludeServiceBefore?: string | null;
};

/**
 * Sesi dilewati hanya bila tanggal layanannya diketahui dan sebelum batas.
 * Satu sesi = satu tiket; kalau barisnya memuat tanggal berbeda, tanggal
 * paling akhir yang dipakai sehingga sesi tidak dilewati karena salah ketik
 * di satu baris.
 */
function isSessionBeforeCutoff(
  rows: { tanggal_layanan?: string | null }[],
  cutoff: string,
): boolean {
  let latest: string | null = null;
  for (const row of rows) {
    const date = row.tanggal_layanan?.slice(0, 10);
    if (date && (latest === null || date > latest)) latest = date;
  }
  return latest !== null && latest < cutoff;
}

export function calculateQAScoreFromTemuan(
  indicators: QAIndicator[],
  temuan: {
    indicator_id: string;
    nilai: number;
    no_tiket?: string | null;
    created_at?: string;
    period_id?: string;
    tanggal_layanan?: string | null;
  }[],
  serviceWeight?: ServiceWeight,
  options: QAScoreOptions = {},
): QAScore {
  const weight = serviceWeight ?? DEFAULT_SERVICE_WEIGHTS["call"];
  const sessions: Record<
    string,
    { indicator_id: string; nilai: number; tanggal_layanan?: string | null }[]
  > = {};

  temuan.forEach((t, i) => {
    const key = getTemuanSessionKey(t, i);
    if (!sessions[key]) sessions[key] = [];
    sessions[key].push(t);
  });

  const cutoff = options.excludeServiceBefore || null;
  const selectable = cutoff
    ? Object.values(sessions).filter((s) => !isSessionBeforeCutoff(s, cutoff))
    : Object.values(sessions);
  const excludedSessionCount = Object.keys(sessions).length - selectable.length;

  const sessionScoresArr = selectable.map((s) =>
    scoreSession(indicators, s, weight),
  );

  const sortedScores = [...sessionScoresArr].sort((a, b) => a - b);
  const selectedScores = sortedScores.slice(0, MAX_SAMPLING);

  const paddedScores = [...selectedScores];
  while (paddedScores.length < MAX_SAMPLING) {
    paddedScores.push(100);
  }

  const finalScore = paddedScores.reduce((a, b) => a + b, 0) / MAX_SAMPLING;

  // Skor kategori memakai sesi yang sama dengan skor akhir. Rincian per
  // parameter di bawah tetap memuat semua temuan, karena temuannya tetap ada.
  const scoredRows = cutoff ? selectable.flat() : temuan;

  const calculateQuickCategoryScore = (cat: "critical" | "non_critical") => {
    if (weight.scoring_mode === "no_category") return finalScore;
    const catInds = indicators.filter((i) => i.category === cat);
    if (catInds.length === 0) return 100;
    let totalB = 0,
      earnedB = 0;
    catInds.forEach((ind) => {
      const tList = scoredRows.filter((t) => t.indicator_id === ind.id);
      const val = tList.length > 0 ? Math.min(...tList.map((t) => t.nilai)) : 3;
      totalB += ind.bobot;
      earnedB += (val / 3) * ind.bobot;
    });
    return (earnedB / totalB) * 100;
  };

  const buildDetail = (cat: "critical" | "non_critical") => {
    const targetInds =
      weight.scoring_mode === "no_category"
        ? indicators
        : indicators.filter((i) => i.category === cat);

    return targetInds.map((ind) => {
      const matchingTemuan = temuan.filter((t) => t.indicator_id === ind.id);
      const avgNilai =
        matchingTemuan.length > 0
          ? matchingTemuan.reduce((a, b) => a + b.nilai, 0) /
            matchingTemuan.length
          : 3;
      return {
        indicatorId: ind.id,
        name: formatQAIndicatorName(ind),
        bobot: ind.bobot,
        nilai: avgNilai,
        temuanCount: matchingTemuan.length,
        isNa: false,
        contribution: (avgNilai / 3) * ind.bobot,
        selectedForScoring: true,
      } satisfies ScoreDetail;
    });
  };

  return {
    finalScore,
    nonCriticalScore: calculateQuickCategoryScore("non_critical"),
    criticalScore: calculateQuickCategoryScore("critical"),
    nonCriticalDetail:
      weight.scoring_mode === "no_category" ? [] : buildDetail("non_critical"),
    criticalDetail:
      weight.scoring_mode === "no_category" ? [] : buildDetail("critical"),
    sessionCount: Object.keys(sessions).length,
    sessionScores: sortedScores,
    excludedSessionCount,
  } satisfies QAScore;
}

export const EXCLUDED_FOLDERS = [
  "tim om",
  "tim qa",
  "tim spv",
  "tim da & konten",
];
export const EXCLUDED_JABATAN = [
  "qa",
  "trainer",
  "wfm",
  "team leader",
  "team_leader",
  "supervisor",
  "spv",
  "operational manager",
  "operation_manager",
  "operation manager",
];

export function isAgentExcluded(
  tim?: string | null,
  batchName?: string | null,
  jabatan?: string | null,
): boolean {
  const t = (tim ?? "").toLowerCase().trim();
  const b = (batchName ?? "").toLowerCase().trim();
  const j = (jabatan ?? "").toLowerCase().trim();
  return (
    EXCLUDED_FOLDERS.includes(t) ||
    EXCLUDED_FOLDERS.includes(b) ||
    EXCLUDED_JABATAN.includes(j)
  );
}

export const scoreColor = (score: number) => {
  if (score >= 85) return "text-green-500";
  if (score >= 70) return "text-amber-500";
  return "text-red-500";
};

export const scoreBg = (score: number) => {
  if (score >= 85) return "bg-green-500";
  if (score >= 70) return "bg-amber-500";
  return "bg-red-500";
};

export const scoreLabel = (score: number) => {
  if (score >= 85) return "Baik";
  if (score >= 70) return "Cukup";
  return "Perlu Perhatian";
};
