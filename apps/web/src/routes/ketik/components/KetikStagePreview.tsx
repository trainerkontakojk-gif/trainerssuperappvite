import type { ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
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
  KETIK_ASPECTS,
  KETIK_FIX_THRESHOLD,
  scoreVerdict,
} from "../utils/reviewDisplay";

/**
 * Contoh tampilan Telaah di hero landing. Data contoh, bukan data peserta:
 * semua nama, skor, dan percakapan di sini statis.
 */
interface PreviewTurn {
  who: "Konsumen" | "Agen";
  text: ReactNode;
}

interface PreviewCase {
  id: string;
  title: string;
  meta: string;
  score: number;
  /** Skor per aspek dalam urutan `KETIK_ASPECTS`. */
  aspects: readonly [number, number, number, number, number];
  turns: readonly PreviewTurn[];
  note: ReactNode;
}

function Typo({ children }: { children: string }) {
  return (
    <span className="rounded-[2px] bg-warning/15 px-px underline decoration-warning decoration-wavy decoration-1 underline-offset-[3px]">
      {children}
    </span>
  );
}

function Ref({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 text-caption leading-none font-semibold text-module-ketik">
      {n}
    </sup>
  );
}

const CASES: readonly PreviewCase[] = [
  {
    id: "pinjol",
    title: "Pinjol Ilegal",
    meta: "Pak Budi · Bandung",
    score: 72,
    aspects: [86, 70, 58, 80, 76],
    turns: [
      {
        who: "Konsumen",
        text: "Saya diteror penagih pinjol, padahal saya tidak pernah pinjam sama sekali.",
      },
      {
        who: "Agen",
        text: "Mohon maaf atas ketidaknyamanannya, Pak Budi. Boleh saya tahu nama aplikasi yang menagih Bapak?",
      },
      {
        who: "Agen",
        text: (
          <>
            Sejak kapan Bapak menerima <Typo>tagihanya</Typo>?
            <Ref n={1} />
          </>
        ),
      },
    ],
    note: (
      <>
        <strong className="font-semibold text-foreground">
          Catatan 1 · pesan 3:
        </strong>{" "}
        “tagihanya” → “tagihannya”. Minta juga tangkapan layar pesan penagihan
        sebagai bukti.
      </>
    ),
  },
  {
    id: "kartu-kredit",
    title: "Tagihan Kartu Kredit Ganda",
    meta: "Bu Rina · Surabaya",
    score: 81,
    aspects: [82, 64, 84, 78, 88],
    turns: [
      {
        who: "Konsumen",
        text: "Tagihan kartu kredit saya bulan ini terpotong dua kali, Rp2.400.000.",
      },
      {
        who: "Agen",
        text: "Baik, Bu Rina. Apakah Ibu sudah menyampaikan pengaduan ke bank penerbit kartu?",
      },
      {
        who: "Agen",
        text: (
          <>
            Bila sudah, mohon informasikan nomor <Typo>pengadun</Typo> dari
            bank.
            <Ref n={1} />
          </>
        ),
      },
    ],
    note: (
      <>
        <strong className="font-semibold text-foreground">
          Catatan 1 · pesan 3:
        </strong>{" "}
        “pengadun” → “pengaduan”. Tanyakan tanggal pengaduan dan tanggapan bank
        sebelum menjelaskan langkah lanjut.
      </>
    ),
  },
  {
    id: "blokir",
    title: "Rekening Diblokir Bank",
    meta: "Pak Hendra · Medan",
    score: 91,
    aspects: [94, 92, 86, 96, 90],
    turns: [
      {
        who: "Konsumen",
        text: "Rekening saya diblokir bank tanpa pemberitahuan, padahal gaji karyawan harus dibayar hari ini.",
      },
      {
        who: "Agen",
        text: "Saya memahami ini mendesak, Pak Hendra. Apakah bank sudah menyampaikan alasan pemblokirannya?",
      },
      {
        who: "Agen",
        text: "Bapak dapat mengadukan ke bank terlebih dahulu. Bila tidak selesai, pengaduan dapat dilanjutkan ke OJK dengan bukti tanggapan bank.",
      },
    ],
    note: (
      <>
        <strong className="font-semibold text-foreground">Sudah tepat:</strong>{" "}
        alur pengaduan ke bank dijelaskan sebelum eskalasi ke OJK.
      </>
    ),
  },
];

/** Data tab contoh; `CASES` statis, jadi dibangun sekali. */
const CASE_TABS: readonly SampleCaseTab[] = CASES.map((item) => ({
  id: item.id,
  title: item.title,
  meta: item.meta,
  score: item.score,
  scoreClassName:
    item.score < KETIK_FIX_THRESHOLD ? "text-warning" : "text-foreground",
}));

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function KetikStagePreview({
  layout,
}: {
  layout?: SamplePreviewLayout;
}) {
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
            "overflow-hidden rounded-t-[10px] border border-b-0 border-border bg-background grid-cols-[224px_minmax(0,1fr)]",
        )}
      >
        <SampleCaseTabs label="Contoh skenario" tabs={tabs} cases={CASE_TABS} />

        <div {...tabs.panelProps} className={samplePanelClass(tabs.plain)}>
          <div className="flex h-[44px] items-center justify-between gap-3 border-b border-border px-3.5">
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-label font-semibold text-foreground">
                {active.title}
              </span>
              <span className="hidden text-caption whitespace-nowrap text-fg3 @md:inline">
                {active.meta}
              </span>
            </span>
            <span className="text-label whitespace-nowrap text-fg2">
              Skor{" "}
              <strong className="font-semibold text-foreground tabular-nums">
                {active.score}
              </strong>{" "}
              · {scoreVerdict(active.score)}
            </span>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              initial={
                reduceMotion ? false : { opacity: 0, filter: "blur(2px)" }
              }
              animate={{ opacity: 1, filter: "blur(0px)" }}
              exit={
                reduceMotion
                  ? { opacity: 1 }
                  : { opacity: 0, filter: "blur(2px)" }
              }
              transition={{ duration: reduceMotion ? 0 : 0.14, ease: EASE_OUT }}
            >
              <ol className="flex min-h-[196px] flex-col gap-3 p-3.5">
                {active.turns.map((turn, index) => (
                  <li
                    key={index}
                    className="grid grid-cols-[20px_minmax(0,1fr)] gap-2 text-label leading-normal"
                  >
                    <span className="pt-px text-caption text-fg3 tabular-nums">
                      {index + 1}
                    </span>
                    <div>
                      <p
                        className={cn(
                          "text-caption font-semibold",
                          turn.who === "Agen"
                            ? "text-module-ketik"
                            : "text-fg3",
                        )}
                      >
                        {turn.who}
                      </p>
                      <p className="text-foreground">{turn.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </motion.div>
          </AnimatePresence>

          <div className="grid gap-2.5 border-t border-border bg-surface px-3.5 pt-3 pb-3.5">
            <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 @md:grid-cols-3 @4xl:grid-cols-5">
              {KETIK_ASPECTS.map((aspect, index) => {
                const score = active.aspects[index];
                const low = score < KETIK_FIX_THRESHOLD;
                return (
                  <div key={aspect.key}>
                    <div className="flex justify-between gap-1.5 text-caption">
                      <span
                        className={cn(
                          "truncate",
                          low ? "text-warning" : "text-fg2",
                        )}
                      >
                        {aspect.label}
                      </span>
                      <span className="font-semibold text-foreground tabular-nums">
                        {score}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-[2px] bg-border">
                      <div
                        className={cn(
                          "h-full",
                          landingBarTransitionClass,
                          low ? "bg-warning" : "bg-fg2",
                        )}
                        style={{ transform: `scaleX(${score / 100})` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-caption text-fg2">{active.note}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
