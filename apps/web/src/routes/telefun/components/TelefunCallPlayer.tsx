import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
} from "react";
import { Download, Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { cn } from "@/lib/utils";
import { notify } from "../../../lib/toast";
import type { RecordingAnalysis } from "../hooks/useRecordingAnalysis";
import type { TelefunRecordingSource } from "../hooks/useTelefunRecordingUrl";
import { waveformBars, type RecordingWindow } from "../utils/recordingAudio";
import { downloadRecording } from "../utils/recordingDownload";
import { formatClock } from "../utils/reviewDisplay";

export interface TelefunCallPlayerHandle {
  /** Putar rekaman dari posisi `ms`. */
  playFrom: (ms: number) => void;
}

export interface TelefunPlayerNote {
  id: string;
  timestampMs: number;
  number: number;
}

interface TelefunCallPlayerProps {
  ref?: Ref<TelefunCallPlayerHandle>;
  source: TelefunRecordingSource;
  /** Selubung rekaman untuk gelombang; batang datar selama belum siap. */
  analysis: RecordingAnalysis;
  onRetry: () => void;
  /** Durasi dari sesi, dipakai sampai metadata audio termuat. */
  fallbackDurationMs: number;
  /** Rentang hold dalam waktu rekaman (`windowsInRecording`). */
  holdWindows: readonly RecordingWindow[];
  /** Panjang rekaman dari metadata audio, untuk menyelaraskan jam hold. */
  onDurationChange?: (ms: number) => void;
  notes: readonly TelefunPlayerNote[];
  downloadName: string;
  onTimeChange?: (ms: number) => void;
  /** Nomor catatan di garis waktu diklik. */
  onSelectNote?: (id: string) => void;
}

const SPEEDS = [1, 1.25, 1.5, 2] as const;
/** Lebar batang gelombang + celah, dalam px. */
const BAR_STEP = 3;
const WAVE_HEIGHT = 64;

/** Gelombang rekaman dari selubung kekerasan suara; bagian terputar berwarna. */
function Waveform({
  analysis,
  progress,
}: {
  analysis: RecordingAnalysis;
  progress: number;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    setWidth(element.clientWidth);
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const count = Math.floor(width / BAR_STEP);
  const bars = useMemo(
    () =>
      analysis.status === "ready"
        ? waveformBars(analysis.envelope, count)
        : Array.from({ length: count }, () => 0),
    [analysis, count],
  );
  const played = Math.round(progress * bars.length);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="telefun-waveform"
      data-state={analysis.status}
      className="absolute inset-0"
    >
      <svg width={width} height={WAVE_HEIGHT} className="block">
        {bars.map((value, index) => {
          const height = Math.max(2, value * (WAVE_HEIGHT - 4));
          return (
            <rect
              key={index}
              x={index * BAR_STEP}
              y={(WAVE_HEIGHT - height) / 2}
              width={BAR_STEP - 1}
              height={height}
              rx={0.5}
              className={cn(
                index < played ? "fill-module-telefun" : "fill-foreground/65",
                analysis.status === "loading" && "motion-safe:animate-pulse",
              )}
            />
          );
        })}
        {progress > 0 && (
          <line
            x1={Math.min(width - 1, progress * width)}
            x2={Math.min(width - 1, progress * width)}
            y1={0}
            y2={WAVE_HEIGHT}
            className="stroke-module-telefun"
            strokeWidth={1}
          />
        )}
      </svg>
    </div>
  );
}

function percent(ms: number, total: number): string {
  if (total <= 0) return "0%";
  return `${Math.max(0, Math.min(100, (ms / total) * 100))}%`;
}

/**
 * Pemutar rekaman Telaah. Garis waktunya hanya memuat data nyata: gelombang
 * dari rekaman itu sendiri, posisi putar, jeda hold dari metrik sesi, dan
 * catatan trainer. Rekaman disenyapkan selama hold: sesi lama ikut merekam
 * suara agen saat itu, padahal konsumen tidak mendengarnya. Mute tidak
 * disenyapkan: hanya mikrofon agen yang mati, suara konsumen tetap terekam.
 */
export function TelefunCallPlayer({
  ref,
  source,
  analysis,
  onRetry,
  fallbackDurationMs,
  holdWindows,
  onDurationChange,
  notes,
  downloadName,
  onTimeChange,
  onSelectNote,
}: TelefunCallPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingSeekRef = useRef<number | null>(null);
  const refreshedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [currentMs, setCurrentMs] = useState(0);
  const [durationMs, setDurationMs] = useState(0);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);
  const [downloading, setDownloading] = useState(false);
  // Tautan baru pun gagal diputar: tampilkan pesan dan Coba lagi, jangan diam.
  const [playbackFailed, setPlaybackFailed] = useState(false);
  const totalMs = durationMs > 0 ? durationMs : fallbackDurationMs;
  const ready = source.status === "ready";
  const syncSilence = (audio: HTMLAudioElement) => {
    const ms = audio.currentTime * 1000;
    audio.muted = holdWindows.some(
      (span) => ms >= span.startMs && ms < span.endMs,
    );
  };
  const syncSilenceRef = useRef(syncSilence);
  syncSilenceRef.current = syncSilence;

  // `timeupdate` hanya ±4 kali per detik; cek tiap bingkai supaya batas hold tepat.
  useEffect(() => {
    if (!playing) return;
    let frame = requestAnimationFrame(function tick() {
      if (audioRef.current) syncSilenceRef.current(audioRef.current);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  const updateTime = (ms: number) => {
    setCurrentMs(ms);
    onTimeChange?.(ms);
  };

  const seek = (ms: number) => {
    const audio = audioRef.current;
    const target = Math.max(0, ms);
    updateTime(target);
    if (!audio || audio.readyState < 1) {
      pendingSeekRef.current = target;
      return;
    }
    audio.currentTime = target / 1000;
  };

  useImperativeHandle(ref, () => ({
    playFrom: (ms: number) => {
      seek(ms);
      void audioRef.current?.play().catch(() => {});
    },
  }));

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => {});
    else audio.pause();
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };

  const download = async () => {
    if (source.status !== "ready") return;
    setDownloading(true);
    try {
      await downloadRecording(source.url, downloadName);
    } catch {
      notify.error("Rekaman belum bisa diunduh. Coba lagi.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div data-testid="telefun-call-player" className="flex flex-col gap-2.5">
      {ready && (
        <audio
          ref={audioRef}
          src={source.url}
          preload="metadata"
          className="hidden"
          onLoadedMetadata={(event) => {
            // Termuat: tautan berikutnya yang kedaluwarsa boleh diperbarui lagi.
            refreshedRef.current = false;
            setPlaybackFailed(false);
            const seconds = event.currentTarget.duration;
            if (Number.isFinite(seconds)) {
              setDurationMs(seconds * 1000);
              onDurationChange?.(seconds * 1000);
            }
            event.currentTarget.playbackRate = speed;
            if (pendingSeekRef.current !== null) {
              event.currentTarget.currentTime = pendingSeekRef.current / 1000;
              pendingSeekRef.current = null;
            }
          }}
          onTimeUpdate={(event) => {
            syncSilence(event.currentTarget);
            updateTime(event.currentTarget.currentTime * 1000);
          }}
          onSeeked={(event) => {
            syncSilence(event.currentTarget);
            updateTime(event.currentTarget.currentTime * 1000);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => {
            // Rekaman gagal dimuat: unduh ulang sekali dan lanjutkan dari
            // posisi yang sama.
            if (refreshedRef.current) {
              setPlaybackFailed(true);
              return;
            }
            refreshedRef.current = true;
            pendingSeekRef.current = currentMs;
            onRetry();
          }}
        />
      )}

      <div className="flex items-center gap-2.5">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggle}
          disabled={!ready}
          aria-label={playing ? "Jeda rekaman" : "Putar rekaman"}
          className="size-[44px] shrink-0"
        >
          {playing ? <Pause data-icon="inline" /> : <Play data-icon="inline" />}
        </Button>
        <span
          data-testid="telefun-player-time"
          className="w-11 shrink-0 font-mono text-caption font-bold text-foreground tabular-nums"
        >
          {formatClock(currentMs)}
        </span>
        <div
          className="relative min-w-0 flex-1 rounded-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          style={{ height: WAVE_HEIGHT }}
        >
          <Waveform
            analysis={analysis}
            progress={totalMs > 0 ? Math.min(1, currentMs / totalMs) : 0}
          />
          {holdWindows.map((hold, index) => (
            <span
              key={index}
              aria-hidden="true"
              className="absolute inset-y-0 border-x border-dashed border-chart-orange bg-chart-orange/15"
              style={{
                left: percent(hold.startMs, totalMs),
                width: percent(hold.endMs - hold.startMs, totalMs),
              }}
            />
          ))}
          <input
            type="range"
            min={0}
            max={Math.max(1, Math.round(totalMs))}
            step={1000}
            value={Math.min(Math.round(currentMs), Math.round(totalMs))}
            disabled={!ready}
            aria-label="Posisi rekaman"
            aria-valuetext={`${formatClock(currentMs)} dari ${formatClock(totalMs)}`}
            onChange={(event) => seek(Number(event.target.value))}
            className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
          />
          {notes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => {
                seek(note.timestampMs);
                onSelectNote?.(note.id);
              }}
              aria-label={`Catatan trainer ${note.number} di ${formatClock(note.timestampMs)}`}
              className="absolute -top-3 z-10 flex size-6 -translate-x-1/2 items-center justify-center rounded-full border-2 border-surface-elevated bg-foreground font-mono text-caption font-bold text-background transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              style={{ left: percent(note.timestampMs, totalMs) }}
            >
              {note.number}
            </button>
          ))}
        </div>
        <span className="w-11 shrink-0 text-right font-mono text-caption text-muted-foreground tabular-nums">
          {formatClock(totalMs)}
        </span>
        <Button
          type="button"
          variant="outline"
          onClick={cycleSpeed}
          disabled={!ready}
          aria-label={`Kecepatan putar ${speed}×`}
          className="min-h-[44px] shrink-0 px-2.5 font-mono text-caption"
        >
          {String(speed).replace(".", ",")}×
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption text-muted-foreground">
        {holdWindows.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-2.5 border border-dashed border-chart-orange bg-chart-orange/15"
            />
            Hold
          </span>
        )}
        {notes.length > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-flex size-5 items-center justify-center rounded-full bg-foreground font-mono text-caption font-bold text-background"
            >
              1
            </span>
            Catatan trainer
          </span>
        )}
        {source.status === "loading" && <span>Memuat rekaman…</span>}
        {source.status === "unavailable" && (
          <span>Rekaman tidak tersedia untuk panggilan ini.</span>
        )}
        {(source.status === "error" || playbackFailed) && (
          <span className="inline-flex items-center gap-2" role="alert">
            Rekaman belum bisa dimuat.
            <Button
              type="button"
              variant="link"
              onClick={() => {
                refreshedRef.current = false;
                setPlaybackFailed(false);
                onRetry();
              }}
              className="h-auto min-h-[44px] gap-1 px-0 text-caption"
            >
              <RotateCcw data-icon="inline-start" />
              Coba lagi
            </Button>
          </span>
        )}
        {ready && (
          <Button
            type="button"
            variant="link"
            onClick={() => void download()}
            disabled={downloading}
            className="ml-auto h-auto min-h-[44px] gap-1.5 px-0 text-caption text-fg2"
          >
            <Download data-icon="inline-start" />
            {downloading ? "Mengunduh…" : "Unduh rekaman"}
          </Button>
        )}
      </div>
    </div>
  );
}
