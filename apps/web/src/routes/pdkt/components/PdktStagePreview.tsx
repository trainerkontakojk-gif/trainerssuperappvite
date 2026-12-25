import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CircleAlert, Check, Mail, Reply } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  SampleCaseTabs,
  type SampleCaseTab,
} from "../../../components/simulation/landing/SampleCaseTabs";
import {
  useSampleCaseTabs,
  type SamplePreviewLayout,
} from "../../../components/simulation/landing/useSampleCaseTabs";
import {
  landingBarTransitionClass,
  samplePanelClass,
  samplePreviewClass,
} from "../../../components/simulation/landing/LandingParts";
import {
  PDKT_DIMENSION_LABELS,
  PDKT_DIMENSION_SCORE_FIELDS,
} from "../../../lib/pdkt-dimensions";
import {
  PDKT_LOW_DIMENSION_SCORE,
  pdktScoreGrade,
} from "../utils/reviewSummary";

/**
 * Contoh tampilan Telaah di hero landing PDKT. Data contoh, bukan data
 * peserta: semua nama, email, balasan, dan skor di sini statis.
 */

/** Potongan kalimat balasan; `typo` ditandai seperti di tahap Telaah. */
interface Segment {
  text: string;
  typo?: boolean;
}

interface ReplyParagraph {
  segments: readonly Segment[];
  /** Nomor catatan yang merujuk paragraf ini. */
  note?: number;
}

interface PreviewNote {
  title: string;
  text: string;
}

interface PreviewCase {
  id: string;
  title: string;
  meta: string;
  from: string;
  to: string;
  inbound: string;
  reply: readonly ReplyParagraph[];
  /** Unsur jawaban OJK yang ada: kronologi, solusi, batas waktu. */
  parts: readonly [boolean, boolean, boolean];
  /** Skor aspek dalam urutan `PDKT_DIMENSION_SCORE_FIELDS`. */
  aspects: readonly [number, number, number, number, number];
  notes: readonly PreviewNote[];
}

const PART_LABELS = ["Kronologi", "Solusi", "Batas waktu"] as const;
const ASPECT_LABELS = PDKT_DIMENSION_SCORE_FIELDS.map(
  ([dimension]) => PDKT_DIMENSION_LABELS[dimension],
);

const CASES: readonly PreviewCase[] = [
  {
    id: "penagihan",
    title: "Penagihan Kasar Debt Collector",
    meta: "Ibu Sari · Bekasi",
    from: "Sari Wulandari · masuk 6 Des 2026, 09.14",
    to: "Ibu Sari Wulandari",
    inbound:
      "Sejak minggu lalu penagih dari perusahaan pembiayaan datang ke rumah dan berteriak di depan tetangga. Saya mau melunasi tapi minta keringanan. Mohon OJK menindaklanjuti.",
    reply: [
      {
        segments: [
          {
            text: "Yth. Ibu Sari, terima kasih telah menghubungi Kontak OJK 157. Kami memahami keresahan Ibu atas cara penagihan tersebut.",
          },
        ],
      },
      {
        note: 1,
        segments: [
          { text: "Ibu dapat menyampaikan pengaduan terlebih dahulu kepada " },
          { text: "perusahan", typo: true },
          {
            text: " pembiayaan, disertai kronologi dan bukti penagihan yang Ibu alami.",
          },
        ],
      },
      {
        note: 2,
        segments: [
          {
            text: "Apabila tanggapan tidak memuaskan, Ibu dapat melanjutkan pengaduan ke OJK.",
          },
        ],
      },
    ],
    parts: [true, true, false],
    aspects: [88, 58, 78, 62, 80],
    notes: [
      {
        title: "1 · Ejaan:",
        text: "“perusahan” seharusnya “perusahaan”.",
      },
      {
        title: "2 · Kualitas OJK:",
        text: "sebutkan batas waktu penanganan pengaduan oleh perusahaan pembiayaan sebelum menawarkan eskalasi.",
      },
    ],
  },
  {
    id: "klaim",
    title: "Klaim Asuransi Kesehatan Ditolak",
    meta: "Pak Dodi · Semarang",
    from: "Dodi Pratama · masuk 5 Des 2026, 14.02",
    to: "Bapak Dodi Pratama",
    inbound:
      "Klaim rawat inap saya ditolak karena dianggap penyakit bawaan, padahal tidak ada di formulir. Saya sudah bayar premi tiga tahun.",
    reply: [
      {
        segments: [
          {
            text: "Yth. Bapak Dodi, terima kasih atas pengaduan yang Bapak sampaikan kepada Kontak OJK 157.",
          },
        ],
      },
      {
        note: 1,
        segments: [
          {
            text: "Terkait penolakan klaim yang Bapak alami dengan alasan penyakit bawaan yang menurut Bapak tidak tercantum di formulir pengajuan polis yang Bapak isi tiga tahun lalu, Bapak dapat meminta penjelasan tertulis dari perusahaan asuransi.",
          },
        ],
      },
      {
        segments: [
          {
            text: "Perusahaan asuransi wajib menanggapi pengaduan dalam batas waktu yang ditetapkan. Bila belum selesai, Bapak dapat melanjutkan ke OJK.",
          },
        ],
      },
    ],
    parts: [true, true, true],
    aspects: [90, 84, 68, 88, 82],
    notes: [
      {
        title: "1 · Kejelasan:",
        text: "kalimat 46 kata. Pecah menjadi dua: alasan penolakan, lalu langkah yang bisa dilakukan.",
      },
    ],
  },
  {
    id: "saldo",
    title: "Saldo Tabungan Berkurang",
    meta: "Bu Lestari · Makassar",
    from: "Lestari Anggraini · masuk 4 Des 2026, 08.40",
    to: "Ibu Lestari Anggraini",
    inbound:
      "Saldo tabungan saya berkurang Rp4.500.000 tanpa transaksi dari saya. Bank bilang sedang diproses tapi sudah dua minggu.",
    reply: [
      {
        segments: [
          {
            text: "Yth. Ibu Lestari, terima kasih telah menghubungi Kontak OJK 157. Kami memahami kekhawatiran Ibu.",
          },
        ],
      },
      {
        segments: [
          {
            text: "Karena pengaduan sudah disampaikan ke bank, Ibu dapat meminta nomor pengaduan dan informasi batas waktu penyelesaiannya.",
          },
        ],
      },
      {
        segments: [
          {
            text: "Bila batas waktu terlewati tanpa penyelesaian, Ibu dapat mengadukan ke OJK dengan melampirkan nomor pengaduan tersebut.",
          },
        ],
      },
    ],
    parts: [true, true, true],
    aspects: [96, 92, 94, 90, 92],
    notes: [
      {
        title: "Sudah tepat:",
        text: "kronologi, solusi, dan batas waktu lengkap; ditujukan ke konsumen dengan sapaan yang benar.",
      },
    ],
  },
];

/**
 * Skor contoh mengikuti aturan backend (`calculateScoreFromBreakdown`): rata-rata
 * lima aspek yang dibulatkan, jadi angka di contoh tidak saling bertentangan.
 */
function caseScore(item: PreviewCase): number {
  return Math.round(
    item.aspects.reduce((total, score) => total + score, 0) /
      item.aspects.length,
  );
}

/** Data tab contoh; `CASES` statis, jadi dibangun sekali. */
const CASE_TABS: readonly SampleCaseTab[] = CASES.map((item) => ({
  id: item.id,
  title: item.title,
  meta: item.meta,
  score: caseScore(item),
  scoreClassName: cn(
    "font-mono font-bold",
    caseScore(item) < PDKT_LOW_DIMENSION_SCORE
      ? "text-warning"
      : "text-foreground",
  ),
}));

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function PdktStagePreview({ layout }: { layout?: SamplePreviewLayout }) {
  const tabs = useSampleCaseTabs(CASES.length, layout);
  const reduceMotion = useReducedMotion();
  const active = CASES[tabs.selected];

  return (
    <section
      aria-label="Contoh telaah"
      className={samplePreviewClass(tabs.plain)}
    >
      <div
        className={cn(
          "grid",
          !tabs.plain &&
            "overflow-hidden rounded-t-[10px] border border-b-0 border-border bg-background grid-cols-[244px_minmax(0,1fr)]",
        )}
      >
        <SampleCaseTabs label="Contoh email" tabs={tabs} cases={CASE_TABS} />

        <div {...tabs.panelProps} className={samplePanelClass(tabs.plain)}>
          <div className="flex min-h-[44px] items-center justify-between gap-3 border-b border-border px-3.5 py-2">
            <span className="flex min-w-0 flex-col @md:flex-row @md:items-baseline @md:gap-2">
              <span className="truncate text-label font-semibold text-foreground">
                {active.title}
              </span>
              <span className="text-caption whitespace-nowrap text-fg3">
                {active.meta}
              </span>
            </span>
            <span className="text-label whitespace-nowrap text-fg2">
              Skor{" "}
              <strong className="font-mono font-bold text-foreground tabular-nums">
                {caseScore(active)}
              </strong>{" "}
              · {pdktScoreGrade(caseScore(active))}
            </span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              initial={reduceMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduceMotion ? { opacity: 1 } : { opacity: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.14, ease: EASE_OUT }}
              className="grid @2xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
            >
              <div className="border-b border-border bg-surface px-3.5 py-3 @2xl:border-r @2xl:border-b-0">
                <p className="flex items-center gap-1.5 text-caption font-semibold text-fg2">
                  <Mail aria-hidden="true" className="size-3.5" />
                  Email konsumen
                </p>
                <p className="mt-1 text-caption text-fg3">{active.from}</p>
                <p className="mt-2.5 text-label leading-[21px] text-foreground">
                  {active.inbound}
                </p>
              </div>
              <div className="px-3.5 py-3 @2xl:min-h-[232px]">
                <p className="flex items-center gap-1.5 text-caption font-semibold text-fg2">
                  <Reply
                    aria-hidden="true"
                    className="size-3.5 text-module-pdkt"
                  />
                  Balasan agen
                </p>
                <p className="mt-1 text-caption text-fg3">
                  Kepada: {active.to}
                </p>
                <div className="mt-2.5 flex flex-col gap-2 text-label leading-[21px] text-foreground">
                  {active.reply.map((paragraph, index) => (
                    <p key={index}>
                      {paragraph.segments.map((segment, segmentIndex) =>
                        segment.typo ? (
                          <span
                            key={segmentIndex}
                            className="rounded-[2px] bg-warning/15 px-px underline decoration-warning decoration-wavy decoration-1 underline-offset-[3px]"
                          >
                            {segment.text}
                          </span>
                        ) : (
                          segment.text
                        ),
                      )}
                      {paragraph.note && (
                        <sup className="ml-0.5 text-caption leading-none font-semibold text-warning">
                          {paragraph.note}
                        </sup>
                      )}
                    </p>
                  ))}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border px-3.5 py-2.5 text-caption">
            <span id="pdkt-preview-parts" className="font-semibold text-fg2">
              Unsur jawaban OJK
            </span>
            <ul
              aria-labelledby="pdkt-preview-parts"
              className="flex flex-wrap gap-x-4 gap-y-1"
            >
              {PART_LABELS.map((label, index) => {
                const present = active.parts[index];
                const Icon = present ? Check : CircleAlert;
                return (
                  <li
                    key={label}
                    className={cn(
                      "flex items-center gap-1.5",
                      present ? "text-foreground" : "text-warning",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-3.5" />
                    {label}
                    <span className="text-fg3">
                      · {present ? "ada" : "belum ada"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid gap-3 border-t border-border bg-surface px-3.5 pt-3 pb-3.5">
            <ul
              aria-label="Aspek balasan"
              className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl:grid-cols-5"
            >
              {ASPECT_LABELS.map((label, index) => {
                const score = active.aspects[index];
                const low = score < PDKT_LOW_DIMENSION_SCORE;
                return (
                  <li key={label}>
                    <div className="flex justify-between gap-1.5 text-caption">
                      <span
                        className={cn(
                          "truncate",
                          low ? "text-warning" : "text-fg2",
                        )}
                      >
                        {label}
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {score}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-[2px] bg-border">
                      <div
                        className={cn(
                          "h-full",
                          landingBarTransitionClass,
                          low ? "bg-warning" : "bg-module-pdkt",
                        )}
                        style={{ transform: `scaleX(${score / 100})` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-col gap-1 text-caption text-fg2">
              {active.notes.map((note) => (
                <p key={note.title}>
                  <strong className="font-semibold text-foreground">
                    {note.title}
                  </strong>{" "}
                  {note.text}
                </p>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
