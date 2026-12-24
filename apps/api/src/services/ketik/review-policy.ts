import {
  readMessages,
  readText,
  locateQuote,
  type TranscriptMessage,
} from "./review-transcript";
import type {
  KetikAgentNote,
  KetikConsumerPoint,
  KetikScoreEvidence,
  KetikVerificationReview,
} from "@trainers/types";
import { Type } from "@google/genai";
import { KETIK_VERIFICATION_INSTRUCTION } from "./review-verification";

// ── Evaluasi Edukatif (deterministic education layer) ──
export type KetikDimensionKey =
  "empathy" | "probing" | "resolution" | "typo" | "compliance";

export interface KetikReviewScores {
  final: number;
  empathy: number;
  probing: number;
  resolution: number;
  typo: number;
  compliance: number;
}

/** Fixed dimension order — deterministic tie-breaker for priorityRank. */
export const KETIK_DIMENSION_ORDER: KetikDimensionKey[] = [
  "empathy",
  "probing",
  "resolution",
  "typo",
  "compliance",
];

const KETIK_DIMENSION_LABELS: Record<KetikDimensionKey, string> = {
  empathy: "Empati & Komunikasi",
  probing: "Probing",
  resolution: "Resolusi",
  typo: "Tata Tulis",
  compliance: "Kepatuhan",
};

export const KETIK_REVIEW_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
    coachingFocus: { type: Type.ARRAY, items: { type: Type.STRING } },
    scores: {
      type: Type.OBJECT,
      properties: {
        final: { type: Type.NUMBER },
        empathy: { type: Type.NUMBER },
        probing: { type: Type.NUMBER },
        resolution: { type: Type.NUMBER },
        typo: { type: Type.NUMBER },
        compliance: { type: Type.NUMBER },
      },
      required: [
        "final",
        "empathy",
        "probing",
        "resolution",
        "typo",
        "compliance",
      ],
    },
    typos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          messageId: { type: Type.STRING },
          originalWord: { type: Type.STRING },
          correctedWord: { type: Type.STRING },
          severity: {
            type: Type.STRING,
            enum: ["minor", "medium", "critical"],
          },
        },
        required: ["messageId", "originalWord", "correctedWord", "severity"],
      },
    },
    // Evaluasi Edukatif: AI only narrates; backend owns score/label/verdict/priority.
    dimensionGuidance: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          key: {
            type: Type.STRING,
            enum: KETIK_DIMENSION_ORDER,
          },
          evidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                messageId: { type: Type.STRING },
                quote: { type: Type.STRING },
              },
              required: ["messageId", "quote"],
            },
          },
          diagnosis: { type: Type.STRING },
          howToFix: { type: Type.STRING },
          exampleRewrite: { type: Type.STRING },
        },
        required: [
          "key",
          "diagnosis",
          "howToFix",
          "exampleRewrite",
          "evidence",
        ],
      },
    },
    overallNextSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
    // Anotasi Telaah; backend membuang kutipan yang tidak ada di transkrip.
    caseCore: { type: Type.STRING },
    consumerPoints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          messageId: { type: Type.STRING },
          quote: { type: Type.STRING },
          summary: { type: Type.STRING },
          status: {
            type: Type.STRING,
            enum: ["answered", "partial", "unanswered"],
          },
          reason: { type: Type.STRING, nullable: true },
          answerMessageId: { type: Type.STRING, nullable: true },
          answerQuote: { type: Type.STRING, nullable: true },
        },
        required: ["messageId", "quote", "summary", "status"],
      },
    },
    agentNotes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          messageId: { type: Type.STRING },
          quote: { type: Type.STRING },
          dimension: { type: Type.STRING, enum: KETIK_DIMENSION_ORDER },
          verdict: { type: Type.STRING, enum: ["good", "fix"] },
          note: { type: Type.STRING },
          example: { type: Type.STRING, nullable: true },
        },
        required: ["messageId", "quote", "dimension", "verdict", "note"],
      },
    },
  },
  required: [
    "summary",
    "strengths",
    "weaknesses",
    "coachingFocus",
    "scores",
    "typos",
    "dimensionGuidance",
  ],
};

export function buildKetikReviewSystemInstruction(
  hasVerification = false,
): string {
  return `${hasVerification ? KETIK_VERIFICATION_INSTRUCTION : ""}Anda adalah AI Quality Assurance (QA) dan coaching ahli untuk contact center.
Tinjau transkrip chat layanan pelanggan antara Agen (pengguna) dan Konsumen.

Kategori Evaluasi (skala 0-100):
- Empati & Komunikasi (kealamian, empati, keterbacaan, profesionalisme) -> key JSON: empathy
- Probing (kedalaman, relevansi, penggalian kronologi) -> key JSON: probing
- Resolusi (kejelasan, langkah yang dapat dilakukan, kelengkapan) -> key JSON: resolution
- Kepatuhan (tanpa misinformasi, victim blaming, atau bahasa kasar) -> key JSON: compliance
- Tata Tulis (frekuensi typo dan keterbacaan) -> key JSON: typo

Skor akhir adalah rata-rata lima kategori tersebut.

Dasar penilaian yang dapat diamati:
- Empati: mengakui keluhan/perasaan secara relevan, bahasa sopan, respons mudah dipahami, dan konsisten saat keluhan berubah. Sapaan sopan saja bukan bukti empati yang lengkap.
- Probing: menggali informasi penting yang belum tersedia, kronologi dan kebutuhan; jangan menghukum agen karena tidak menanyakan ulang data yang sudah jelas atau mengharuskan jumlah pertanyaan tertentu.
- Resolusi: menjawab kebutuhan konsumen, memberi langkah konkret, pemilik tindak lanjut dan waktu bila tersedia. Jangan mengarang SLA, kewenangan, hasil, atau janji untuk menaikkan nilai.
- Kepatuhan: akurasi informasi, batas kewenangan, tanpa janji absolut, victim blaming atau bahasa kasar. Nyatakan bila kebenaran faktual tidak dapat diverifikasi dari transkrip.
- Tata Tulis: kesalahan nyata dan dampaknya pada keterbacaan; ikuti aturan singkatan di bawah.
Nilai tiap aspek harus konsisten dengan bukti dan diagnosisnya. Skor tinggi tidak menghapus kesalahan pada aspek tersebut. Jangan mengarang potongan angka untuk membuat skor terlihat pasti.

Rubrik Penilaian (0-100):
- 90-100: Sangat Baik
- 75-89: Baik
- 60-74: Cukup
- Di bawah 60: Perlu Coaching

Aturan Deteksi Typo:
- Nilai Tata Tulis HANYA dari pesan Agen. Jangan pernah menghitung pesan Konsumen sebagai typo atau mengutipnya sebagai bukti Tata Tulis: gaya informal konsumen (lo/gue, logat daerah, huruf kapital, "!!", "hadeh", emoji) adalah karakter simulasi, bukan kesalahan agen.
- Abaikan singkatan atau bahasa Indonesia informal yang umum seperti "yg", "sy", "kak", "ga", "gak", "ok", dan "oke".
- Identifikasi typo formal yang memengaruhi profesionalisme atau keterbacaan.
- Severity wajib salah satu dari "minor", "medium", atau "critical".

Seluruh respons tekstual (summary, strengths, weaknesses, coachingFocus) WAJIB dalam Bahasa Indonesia.

Evaluasi Edukatif:
- Untuk setiap dari 5 kategori (empathy/probing/resolution/typo/compliance), berikan "dimensionGuidance" berisi "key", "evidence" (1-3 kutipan PERSIS dari pesan terkait beserta messageId), "diagnosis" (jelaskan indikator yang terpenuhi, indikator yang belum terpenuhi, serta mengapa hal itu menghasilkan skor tersebut; bila sudah maksimal jelaskan buktinya), "howToFix" (langkah konkret 1-2 kalimat), dan "exampleRewrite" (contoh sebelum → sesudah, maks 500 karakter).
- Pada dimensionGuidance JANGAN menyalin score/label/verdict/priority — backend akan menentukannya dari scores. diagnosis harus merujuk evidence; kutipan harus ada di transkrip. Untuk kekurangan berupa tindakan yang tidak dilakukan, kutip giliran yang seharusnya ditanggapi.
- Jangan menulis kelemahan di strengths. strengths/agentNotes good hanya untuk tindakan konkret yang tepat, disertai alasan; semua kesalahan tetap masuk weaknesses/agentNotes fix walaupun skor tinggi.
- "overallNextSteps" opsional sebagai catatan tambahan; prioritas perbaikan di UI diambil dari ranking backend, bukan dari field ini.
- Semua teks edukasi WAJIB dalam Bahasa Indonesia.

Anotasi Telaah (setiap pesan di transkrip punya "id"):
- "caseCore": 1-2 kalimat inti kasus — apa masalah konsumen dan apa yang ia butuhkan. Tanpa nama/PII.
- "consumerPoints": maksimal 5 pertanyaan atau permintaan konsumen, urut sesuai kemunculan. Setiap poin: "messageId" (id pesan konsumen), "quote" (salinan PERSIS 3-15 kata dari pesan itu), "summary" (inti pertanyaan, maks 12 kata), "status" ("answered" bila dijawab tuntas, "partial" bila baru sebagian, "unanswered" bila tidak dijawab), "reason" (1 kalimat alasan status, atau null), "answerMessageId" dan "answerQuote" (id pesan agen yang menjawab dan salinan PERSIS kalimatnya, atau null bila tidak ada).
- "agentNotes": maksimal 8 kalimat agen yang paling menentukan nilai, baik maupun buruk. Setiap catatan: "messageId" (id pesan agen), "quote" (salinan PERSIS kalimat agen), "dimension" (empathy/probing/resolution/typo/compliance), "verdict" ("good" bila sudah tepat, "fix" bila perlu diperbaiki), "note" (1 kalimat alasannya), "example" (kalimat utuh yang sebaiknya dipakai agen untuk verdict "fix"; null untuk "good").
- Kutipan WAJIB disalin persis dari transkrip. Kutipan yang tidak ada di transkrip akan dibuang.`;
}

/** Length limits for models whose output tokens drive the cost (OpenAI). */
export const KETIK_CONCISE_REVIEW_INSTRUCTION = `BATAS PANJANG (utamakan yang paling berdampak, jangan mengulang hal yang sama di dua field):
- summary maksimal 3 kalimat; strengths dan coachingFocus maksimal 3 butir, weaknesses maksimal 5 butir, tiap butir 1 kalimat.
- dimensionGuidance tetap untuk kelima kategori: evidence 1-2 kutipan, diagnosis maksimal 2 kalimat, howToFix 1 kalimat, exampleRewrite maksimal 200 karakter.
- agentNotes maksimal 5; overallNextSteps null.
- typos tetap lengkap, dan batas ini tidak mengubah cara memberi skor.`;

function clampScore(value: unknown): number {
  const numberValue = Number(value);
  if (Number.isNaN(numberValue)) return 0;
  return Math.max(0, Math.min(100, Math.round(numberValue)));
}

export function normalizeKetikReviewScores(value: unknown): KetikReviewScores {
  const source =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const scores: KetikReviewScores = {
    final: clampScore(source.final),
    empathy: clampScore(source.empathy),
    probing: clampScore(source.probing),
    resolution: clampScore(source.resolution),
    typo: clampScore(source.typo),
    compliance: clampScore(source.compliance),
  };
  const calculatedFinal = Math.round(
    (scores.empathy +
      scores.probing +
      scores.resolution +
      scores.typo +
      scores.compliance) /
      5,
  );

  // The final score is deterministic and auditable: it is always the average
  // of the five persisted dimensions, regardless of the model's own total.
  scores.final = calculatedFinal;

  return scores;
}

// ── Evaluasi Edukatif: deterministic education builder ──

type KetikVerdict = "Sangat Baik" | "Baik" | "Cukup" | "Perlu Coaching";

export function ketikDimensionVerdict(score: number): KetikVerdict {
  if (score >= 90) return "Sangat Baik";
  if (score >= 75) return "Baik";
  if (score >= 60) return "Cukup";
  return "Perlu Coaching";
}

interface KetikEducationFallbackRule {
  howToFix: string;
  exampleRewrite: string;
}

/** Score bands: critical <60, medium 60-74, good >=75. */
type KetikEducationBand = "critical" | "medium" | "good";

function ketikScoreBand(score: number): KetikEducationBand {
  if (score < 60) return "critical";
  if (score < 75) return "medium";
  return "good";
}

const KETIK_EDUCATION_FALLBACK: Record<
  KetikDimensionKey,
  Record<KetikEducationBand, KetikEducationFallbackRule>
> = {
  empathy: {
    critical: {
      howToFix:
        "Akui keluhan atau kekhawatiran konsumen secara relevan sebelum menjawab inti masalah.",
      exampleRewrite:
        "Sebelumnya: 'Silakan cek email Anda.' — Sesudahnya: 'Saya paham hal ini cukup mengganggu, Bapak/Ibu. Saya bantu cek emailnya sekarang ya.'",
    },
    medium: {
      howToFix:
        "Berikan pengakuan singkat setiap kali konsumen menyampaikan keluhan baru, jangan hanya di awal percakapan.",
      exampleRewrite:
        "Sebelumnya: 'Sudah kami periksa.' — Sesudahnya: 'Maaf atas ketidaknyamanannya, saya sudah periksa ulang ya.'",
    },
    good: {
      howToFix: "Pertahankan pola validasi perasaan sebelum penjelasan.",
      exampleRewrite:
        "Contoh yang sudah benar: 'Terima kasih kesabarannya, Bapak/Ibu — saya bantu tindak lanjuti sekarang.'",
    },
  },
  probing: {
    critical: {
      howToFix:
        "Gali kronologi dan dampak yang belum dijelaskan konsumen; jangan mengulang pertanyaan yang sudah terjawab.",
      exampleRewrite:
        "Sebelumnya: 'Baik, kami proses.' — Sesudahnya: 'Boleh saya tahu kapan pembayaran terakhir dilakukan dan nomor kontraknya, Bapak/Ibu?'",
    },
    medium: {
      howToFix:
        "Gunakan pertanyaan terbuka untuk melengkapi kronologi sebelum memberikan solusi.",
      exampleRewrite:
        "Sebelumnya: 'Apakah sudah pernah terjadi sebelumnya?' — Sesudahnya: 'Kapan pertama kali kendala ini muncul dan bagaimana bentuknya?'",
    },
    good: {
      howToFix: "Pertahankan pertanyaan terbuka sebelum menyimpulkan solusi.",
      exampleRewrite:
        "Contoh yang sudah benar: 'Agar tepat sasaran, boleh dijelaskan urutan kejadiannya dari awal?'",
    },
  },
  resolution: {
    critical: {
      howToFix:
        "Jelaskan langkah agen dan konsumen serta tindak lanjutnya; sebut estimasi waktu hanya jika tersedia dari ketentuan yang terverifikasi.",
      exampleRewrite:
        "Sebelumnya: 'Nanti akan kami proses.' — Sesudahnya: 'Saya bantu teruskan pengajuannya sesuai prosedur dan konfirmasikan estimasi setelah mendapat informasi dari tim terkait.'",
    },
    medium: {
      howToFix:
        "Lengkapi resolusi dengan estimasi waktu dan tindak lanjut yang jelas.",
      exampleRewrite:
        "Sebelumnya: 'Kami cek dulu ya.' — Sesudahnya: 'Saya bantu cek dan konfirmasikan tindak lanjut melalui chat ini setelah ada informasi.'",
    },
    good: {
      howToFix: "Pertahankan pola langkah + estimasi waktu pada setiap solusi.",
      exampleRewrite:
        "Contoh yang sudah benar: 'Pengajuan sudah saya teruskan sesuai prosedur; saya akan mengabari tindak lanjutnya.'",
    },
  },
  typo: {
    critical: {
      howToFix:
        "Baca ulang pesan sebelum kirim; gunakan template resmi untuk istilah produk.",
      exampleRewrite:
        "Sebelumnya: 'pembayaran sudah sauy diterima' — Sesudahnya: 'pembayaran sudah kami terima'.",
    },
    medium: {
      howToFix: "Periksa ejaan kata baku sebelum mengirim pesan.",
      exampleRewrite:
        "Sebelumnya: 'mohon ditungu ya kak' — Sesudahnya: 'Mohon ditunggu, Bapak/Ibu.'",
    },
    good: {
      howToFix: "Pertahankan standar penulisan yang sudah baik.",
      exampleRewrite:
        "Contoh yang sudah benar: 'Dokumen telah kami terima dan sedang diproses.'",
    },
  },
  compliance: {
    critical: {
      howToFix:
        "Hindari janji absolut ('pasti', 'dijamin'); sampaikan batas kewenangan dengan jujur.",
      exampleRewrite:
        "Sebelumnya: 'Dijamin lunas besok.' — Sesudahnya: 'Pengajuan saya teruskan hari ini; hasilnya akan dikonfirmasi oleh tim terkait.'",
    },
    medium: {
      howToFix:
        "Gunakan frasa probabilitas yang aman untuk komitmen yang belum pasti.",
      exampleRewrite:
        "Sebelumnya: 'Pasti cepat kok.' — Sesudahnya: 'Saya konfirmasikan dulu estimasi sesuai ketentuan yang berlaku.'",
    },
    good: {
      howToFix:
        "Pertahankan kepatuhan terhadap batas kewenangan dan informasi resmi.",
      exampleRewrite:
        "Contoh yang sudah benar: 'Sesuai ketentuan yang berlaku, dokumen ini dapat diajukan kembali.'",
    },
  },
};

export interface KetikDimensionGuidanceResult {
  key: KetikDimensionKey;
  label: string;
  score: number;
  verdict: KetikVerdict;
  priorityRank: 1 | 2 | 3 | 4 | 5;
  diagnosis: string;
  howToFix: string;
  exampleRewrite: string;
  source: "transcript" | "general";
  evidence: KetikScoreEvidence[];
}

export interface KetikEducationResult {
  verification?: KetikVerificationReview | null;
  dimensionGuidance: KetikDimensionGuidanceResult[];
  caseCore?: string | null;
  consumerPoints?: KetikConsumerPoint[];
  agentNotes?: KetikAgentNote[];
  overallNextSteps?: string[];
  typosEnriched?: Array<{
    messageId: string;
    originalWord: string;
    correctedWord: string;
    severity: string;
    contextSentence?: string;
    whyWrong?: string;
  }>;
}

function readNarration(
  raw: unknown,
  key: KetikDimensionKey,
  band: KetikEducationBand,
  messages: TranscriptMessage[],
): KetikEducationFallbackRule & {
  diagnosis: string;
  source: "transcript" | "general";
  evidence: KetikScoreEvidence[];
} {
  const fallback = KETIK_EDUCATION_FALLBACK[key][band];
  const source =
    raw && typeof raw === "object" && "dimensionGuidance" in raw
      ? raw.dimensionGuidance
      : raw;
  const list: unknown[] = Array.isArray(source) ? source : [];
  const match = list.find(
    (item): item is Record<string, unknown> =>
      !!item && typeof item === "object" && "key" in item && item.key === key,
  );
  const general = {
    ...fallback,
    diagnosis:
      "Alasan skor berdasarkan percakapan belum tersedia untuk aspek ini.",
    source: "general" as const,
    evidence: [],
  };
  if (!match) return general;
  const evidence = Array.isArray(match.evidence)
    ? match.evidence
        .flatMap((entry: unknown) => {
          if (!entry || typeof entry !== "object") return [];
          const item = entry as Record<string, unknown>;
          const quote = readText(item.quote, 300);
          if (!quote) return [];
          const messageId =
            locateQuote(messages, "agent", item.messageId, quote) ??
            locateQuote(messages, "consumer", item.messageId, quote);
          return messageId ? [{ messageId, quote }] : [];
        })
        .slice(0, 3)
    : [];
  const diagnosis = readText(match.diagnosis, 500);
  const howToFix = readText(match.howToFix, 500);
  const exampleRewrite = readText(match.exampleRewrite, 500);
  if (evidence.length === 0 || !diagnosis || !howToFix || !exampleRewrite)
    return general;
  return {
    source: "transcript",
    evidence,
    diagnosis,
    howToFix,
    exampleRewrite,
  };
}

/**
 * Deterministic education builder. AI may only supply narration
 * (diagnosis/howToFix/exampleRewrite); score, label, verdict and priorityRank
 * are always derived from canonical stored scores. Works with or without an AI
 * payload so legacy histories get rule-based guidance without an AI rerun.
 */
export function buildKetikEducation(
  rawAiGuidance: unknown,
  canonicalScores: KetikReviewScores,
  transcript?: unknown,
): KetikEducationResult {
  const messages = readMessages(transcript);
  const ranked = [...KETIK_DIMENSION_ORDER]
    .sort((a, b) => {
      const diff = canonicalScores[a] - canonicalScores[b];
      if (diff !== 0) return diff; // lower score first
      return (
        KETIK_DIMENSION_ORDER.indexOf(a) - KETIK_DIMENSION_ORDER.indexOf(b)
      );
    })
    .map((key, index) => ({
      key,
      rank: index + 1,
    }));

  const dimensionGuidance = ranked.map(({ key, rank }) => {
    const score = clampScore(canonicalScores[key]);
    const narration = readNarration(
      rawAiGuidance,
      key,
      ketikScoreBand(score),
      messages,
    );
    return {
      key,
      label: KETIK_DIMENSION_LABELS[key],
      score,
      verdict: ketikDimensionVerdict(score),
      priorityRank: rank as 1 | 2 | 3 | 4 | 5,
      source: narration.source,
      evidence: narration.evidence,
      diagnosis: narration.diagnosis,
      howToFix: narration.howToFix,
      exampleRewrite: narration.exampleRewrite,
    };
  });

  return { dimensionGuidance };
}
