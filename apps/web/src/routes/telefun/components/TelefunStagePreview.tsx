import { useId, useRef, useState, type KeyboardEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { cn } from "cn";
import {
  TELEFUN_FIX_THRESHOLD,
  formatTelefunScore,
  telefunScoreVerdict,
} from "../utils/reviewDisplay";

/**
 * Contoh tampilan Telaah di hero landing Telefun. Data contoh, bukan data
 * peserta: semua nama, skor, rekaman, dan percakapan di sini statis. Tidak
 * ada audio contoh, jadi tidak ada tombol putar.
 */

/** Potongan kalimat; `filler` ditandai seperti di tahap Telaah. */
interface Segment {
  text: string;
  filler?: boolean;
}

interface PreviewTurn {
  who: "Konsumen" | "Agen";
  time: string;
  segments: readonly Segment[];
  /** Nomor catatan yang merujuk giliran ini. */
  note?: number;
}

interface PreviewAspect {
  label: string;
  score: number;
  raw: string;
}

interface PreviewCase {
  id: string;
  title: string;
  meta: string;
  duration: string;
  score: number;
  aspects: readonly PreviewAspect[];
  /** Rentang hold dan titik filler, dalam persen panjang rekaman. */
  hold: readonly [start: number, width: number] | null;
  fillers: readonly number[];
  seed: number;
  turns: readonly PreviewTurn[];
  noteTitle: string;
  note: string;
}

function aspects(
  scores: readonly [number, number, number, number, number, number],
  raw: readonly [string, string, string, string, string, string],
): PreviewAspect[] {
  const labels = [
    "Kecepatan bicara",
    "Intonasi",
    "Artikulasi",
    "Filler",
    "Nada emosi",
    "Penggunaan hold",
  ];
  return labels.map((label, index) => ({
    label,
    score: scores[index],
    raw: raw[index],
  }));
}

const CASES: readonly PreviewCase[] = [
  {
    id: "pinjol",
    title: "Pinjol Ilegal",
    meta: "Pak Budi · Bandung",
    duration: "03.12",
    score: 6.4,
    aspects: aspects(
      [7.8, 7.0, 8.2, 4.6, 6.8, 5.4],
      [
        "164 kata/menit",
        "Naik di akhir pertanyaan",
        "Jelas",
        "7 kali · “eee”, “anu”",
        "Dominan: tergesa",
        "1 kali · 74 detik · melewati batas",
      ],
    ),
    hold: [58, 22],
    fillers: [12, 20, 49, 55],
    seed: 3,
    turns: [
      {
        who: "Konsumen",
        time: "00.04",
        segments: [
          {
            text: "Saya diteror penagih pinjol, padahal saya tidak pernah pinjam sama sekali.",
          },
        ],
      },
      {
        who: "Agen",
        time: "00.12",
        segments: [
          { text: "Mohon maaf atas ketidaknyamanannya, Pak Budi. " },
          { text: "Eee", filler: true },
          { text: ", boleh saya tahu nama aplikasi yang menagih Bapak?" },
        ],
      },
      {
        who: "Agen",
        time: "01.48",
        note: 1,
        segments: [
          { text: "Baik, saya " },
          { text: "anu", filler: true },
          { text: ", saya cek dulu ya Pak, mohon ditunggu." },
        ],
      },
    ],
    noteTitle: "Catatan 1 · 01.48:",
    note: "filler sebelum hold, lalu hold 74 detik melewati batas. Sebutkan perkiraan lama menunggu sebelum menahan panggilan.",
  },
  {
    id: "kartu-kredit",
    title: "Tagihan Kartu Kredit Ganda",
    meta: "Bu Rina · Surabaya",
    duration: "04.05",
    score: 7.6,
    aspects: aspects(
      [8.4, 6.6, 8.0, 7.4, 7.8, 8.6],
      [
        "148 kata/menit",
        "Datar saat menjelaskan prosedur",
        "Jelas",
        "3 kali · “eee”",
        "Dominan: tenang",
        "1 kali · 35 detik · sesuai batas",
      ],
    ),
    hold: [40, 12],
    fillers: [30, 71],
    seed: 7,
    turns: [
      {
        who: "Konsumen",
        time: "00.06",
        segments: [
          {
            text: "Tagihan kartu kredit saya bulan ini terpotong dua kali, dua juta empat ratus.",
          },
        ],
      },
      {
        who: "Agen",
        time: "00.15",
        segments: [
          {
            text: "Baik, Bu Rina. Apakah Ibu sudah menyampaikan pengaduan ke bank penerbit kartu?",
          },
        ],
      },
      {
        who: "Agen",
        time: "02.31",
        note: 1,
        segments: [
          { text: "Bila sudah, " },
          { text: "eee", filler: true },
          { text: ", mohon informasikan nomor pengaduan dari bank." },
        ],
      },
    ],
    noteTitle: "Catatan 1 · 02.31:",
    note: "Intonasi datar saat menjelaskan prosedur. Beri tekanan pada langkah yang harus dilakukan konsumen.",
  },
  {
    id: "blokir",
    title: "Rekening Diblokir Bank",
    meta: "Pak Hendra · Medan",
    duration: "02.48",
    score: 9.1,
    aspects: aspects(
      [9.0, 8.8, 9.4, 9.2, 9.0, 9.4],
      [
        "138 kata/menit",
        "Bervariasi",
        "Jelas",
        "1 kali · “eee”",
        "Dominan: empatik",
        "Tidak memakai hold",
      ],
    ),
    hold: null,
    fillers: [64],
    seed: 11,
    turns: [
      {
        who: "Konsumen",
        time: "00.03",
        segments: [
          {
            text: "Rekening saya diblokir tanpa pemberitahuan, padahal gaji karyawan harus dibayar hari ini.",
          },
        ],
      },
      {
        who: "Agen",
        time: "00.11",
        segments: [
          {
            text: "Saya memahami ini mendesak, Pak Hendra. Apakah bank sudah menyampaikan alasan pemblokirannya?",
          },
        ],
      },
      {
        who: "Agen",
        time: "01.52",
        segments: [
          {
            text: "Bapak dapat mengadukan ke bank terlebih dahulu. Bila tidak selesai, pengaduan dapat dilanjutkan ke OJK.",
          },
        ],
      },
    ],
    noteTitle: "Sudah tepat:",
    note: "tempo stabil dan nada empatik sejak kalimat pertama; alur pengaduan ke bank dijelaskan sebelum eskalasi ke OJK.",
  },
];

const BAR_COUNT = 72;

type BarKind = "agent" | "consumer" | "filler" | "hold";

const BAR_CLASS: Record<BarKind, string> = {
  agent: "bg-module-telefun",
  consumer: "bg-fg3/45",
  filler: "bg-warning",
  hold: "bg-border",
};

/** Bentuk gelombang contoh yang deterministik (bukan audio sungguhan). */
function waveform(item: PreviewCase): Array<{ kind: BarKind; height: number }> {
  let x = item.seed;
  return Array.from({ length: BAR_COUNT }, (_, index) => {
    x = (x * 9301 + 49297) % 233280;
    const pos = (index / BAR_COUNT) * 100;
    const inHold =
      item.hold !== null &&
      pos >= item.hold[0] &&
      pos < item.hold[0] + item.hold[1];
    const filler = item.fillers.some((at) => Math.abs(at - pos) < 1.4);
    const kind: BarKind = filler
      ? "filler"
      : inHold
        ? "hold"
        : Math.floor(index / 8) % 2 === 1
          ? "agent"
          : "consumer";
    return {
      kind,
      height: kind === "hold" ? 8 : 20 + Math.round((x / 233280) * 80),
    };
  });
}

const LEGEND: ReadonlyArray<{ kind: BarKind; label: string }> = [
  { kind: "agent", label: "Agen" },
  { kind: "consumer", label: "Konsumen" },
  { kind: "filler", label: "Filler" },
  { kind: "hold", label: "Hold" },
];

const EASE_OUT = [0.23, 1, 0.32, 1] as const;

export function TelefunStagePreview() {
  const baseId = useId();
  const [selected, setSelected] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const reduceMotion = useReducedMotion();
  const active = CASES[selected];
  const panelId = `${baseId}-panel`;
  const tabId = (index: number) => `${baseId}-tab-${index}`;

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (selected + step + CASES.length) % CASES.length;
    setSelected(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <section
      aria-label="Contoh telaah"
      className="w-full overflow-hidden rounded-xl border border-border bg-surface-sunken px-3 pt-3 text-left sm:px-5 sm:pt-5"
    >
      <div className="grid overflow-hidden rounded-t-[10px] border border-b-0 border-border bg-background sm:grid-cols-[232px_minmax(0,1fr)]">
        <div className="hidden border-r border-border bg-surface sm:block">
          <div className="flex h-11 items-center justify-between border-b border-border px-3.5 text-xs font-semibold text-fg2">
            <span>Contoh telaah</span>
            <span className="font-medium text-fg3">{CASES.length}</span>
          </div>
          <div
            role="tablist"
            aria-label="Contoh panggilan"
            aria-orientation="vertical"
          >
            {CASES.map((item, index) => {
              const isActive = index === selected;
              return (
                <button
                  key={item.id}
                  ref={(node) => {
                    tabRefs.current[index] = node;
                  }}
                  type="button"
                  role="tab"
                  id={tabId(index)}
                  aria-selected={isActive}
                  aria-controls={panelId}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => setSelected(index)}
                  onKeyDown={onTabKeyDown}
                  className={cn(
                    "grid w-full gap-0.5 border-b border-border px-3.5 py-2.5 text-left transition-colors outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring",
                    isActive
                      ? "bg-background"
                      : "pointer-fine:hover:bg-background/60",
                  )}
                >
                  <span className="flex justify-between gap-2">
                    <span
                      className={cn(
                        "truncate text-[13px] font-semibold",
                        isActive ? "text-foreground" : "text-fg2",
                      )}
                    >
                      {item.title}
                    </span>
                    <span
                      className={cn(
                        "font-mono text-[13px] font-bold tabular-nums",
                        item.score < TELEFUN_FIX_THRESHOLD
                          ? "text-warning"
                          : "text-foreground",
                      )}
                    >
                      {formatTelefunScore(item.score)}
                    </span>
                  </span>
                  <span className="text-xs text-fg3">
                    {item.meta} · {item.duration}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div
          role="tabpanel"
          id={panelId}
          aria-labelledby={tabId(selected)}
          className="flex min-w-0 flex-col @container"
        >
          <div className="flex min-h-11 items-center justify-between gap-3 border-b border-border px-3.5 py-2">
            <span className="flex min-w-0 flex-col @md:flex-row @md:items-baseline @md:gap-2">
              <span className="truncate text-[13px] font-semibold text-foreground">
                {active.title}
              </span>
              <span className="text-xs whitespace-nowrap text-fg3">
                {active.meta} · {active.duration}
              </span>
            </span>
            <span className="text-[13px] whitespace-nowrap text-fg2">
              Skor{" "}
              <strong className="font-mono font-bold text-foreground tabular-nums">
                {formatTelefunScore(active.score)}
              </strong>{" "}
              · {telefunScoreVerdict(active.score)}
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
              <div className="border-b border-border px-3.5 py-3">
                <div
                  aria-hidden="true"
                  className="relative flex h-10 items-center gap-[2px]"
                >
                  {active.hold && (
                    <div
                      className="absolute inset-y-0 rounded-[3px] bg-surface-sunken"
                      style={{
                        left: `${active.hold[0]}%`,
                        width: `${active.hold[1]}%`,
                      }}
                    />
                  )}
                  {waveform(active).map((bar, index) => (
                    <div
                      key={index}
                      className={cn(
                        "relative flex-1 rounded-[1px]",
                        BAR_CLASS[bar.kind],
                      )}
                      style={{ height: `${bar.height}%` }}
                    />
                  ))}
                </div>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-fg3">
                  <span className="font-mono tabular-nums">00.00</span>
                  {/* Di panel sempit legenda turun ke baris sendiri, di bawah label waktu. */}
                  <span className="order-last flex w-full flex-wrap gap-x-3.5 gap-y-1 @md:order-none @md:w-auto">
                    {LEGEND.map(({ kind, label }) => (
                      <span key={kind} className="flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 rounded-[2px]",
                            BAR_CLASS[kind],
                          )}
                        />
                        {label}
                      </span>
                    ))}
                  </span>
                  <span className="font-mono tabular-nums">
                    {active.duration}
                  </span>
                </div>
              </div>

              <ol className="flex min-h-[176px] flex-col gap-3 p-3.5">
                {active.turns.map((turn) => (
                  <li
                    key={turn.time}
                    className="grid grid-cols-[40px_minmax(0,1fr)] gap-2 text-[13px] leading-normal"
                  >
                    <span className="pt-px font-mono text-xs text-fg3 tabular-nums">
                      {turn.time}
                    </span>
                    <div>
                      <p
                        className={cn(
                          "text-xs font-semibold",
                          turn.who === "Agen"
                            ? "text-module-telefun"
                            : "text-fg3",
                        )}
                      >
                        {turn.who}
                      </p>
                      <p className="text-foreground">
                        {turn.segments.map((segment, index) =>
                          segment.filler ? (
                            <span
                              key={index}
                              className="rounded-[2px] bg-warning/15 px-px underline decoration-warning decoration-wavy decoration-1 underline-offset-[3px]"
                            >
                              {segment.text}
                            </span>
                          ) : (
                            segment.text
                          ),
                        )}
                        {turn.note && (
                          <sup className="ml-0.5 text-xs leading-none font-semibold text-module-telefun">
                            {turn.note}
                          </sup>
                        )}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </motion.div>
          </AnimatePresence>

          <div className="grid gap-3 border-t border-border bg-surface px-3.5 pt-3 pb-3.5">
            <ul
              aria-label="Aspek suara"
              className="grid grid-cols-2 gap-x-4 gap-y-3 @2xl:grid-cols-3"
            >
              {active.aspects.map((aspect) => {
                const low = aspect.score < TELEFUN_FIX_THRESHOLD;
                return (
                  <li key={aspect.label}>
                    <div className="flex justify-between gap-1.5 text-xs">
                      <span
                        className={cn(
                          "truncate",
                          low ? "text-warning" : "text-fg2",
                        )}
                      >
                        {aspect.label}
                      </span>
                      <span className="font-mono font-bold text-foreground tabular-nums">
                        {formatTelefunScore(aspect.score)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 overflow-hidden rounded-[2px] bg-border">
                      <div
                        className={cn(
                          "h-full origin-left transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                          low ? "bg-warning" : "bg-fg2",
                        )}
                        style={{ transform: `scaleX(${aspect.score / 10})` }}
                      />
                    </div>
                    <p className="mt-1 text-xs text-fg3">{aspect.raw}</p>
                  </li>
                );
              })}
            </ul>
            <p className="text-xs text-fg2">
              <strong className="font-semibold text-foreground">
                {active.noteTitle}
              </strong>{" "}
              {active.note}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
