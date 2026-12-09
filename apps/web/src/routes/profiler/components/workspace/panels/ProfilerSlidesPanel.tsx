import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  GalleryHorizontal,
  ImageDown,
  Loader2,
  Maximize,
  Minimize,
} from "lucide-react";
import type { ProfilerPeserta } from "@trainers/types";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { cn } from "cn";

import { notify } from "@/lib/toast";
import { timTheme } from "../../../utils/profilerFormatters";
import { ParticipantSlide } from "../../slides/ParticipantSlide";
import { SlideCanvas, type SlideCanvasRef } from "../../slides/SlideCanvas";
import type { SlideMode } from "../../slides/SlideModeControls";

interface ProfilerSlidesPanelProps {
  batchName: string;
  peserta: ProfilerPeserta[];
  /** Peserta yang ditampilkan (dari `?participant=`); kosong = peserta pertama. */
  participantId: string | null;
  /** `null` menghapus `?participant=` (mis. id basi yang tidak ada di batch). */
  onParticipantChange: (id: string | null) => void;
}

/** Penyimpanan yang sedang berjalan; satu per satu. */
type Saving = "idle" | "image" | "pdf";

const initials = (nama: string | null | undefined) =>
  (nama || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");

/**
 * Tab Slide: kolom "Pilih peserta" di kiri (cari nama di folder ini), pratinjau
 * slide satu peserta di kanan dengan navigasi, layar penuh, dan simpan PNG/PDF.
 * Data sensitif tetap tampil di slide (keputusan Fajar 2026-12-09).
 */
export default function ProfilerSlidesPanel({
  batchName,
  peserta,
  participantId,
  onParticipantChange,
}: ProfilerSlidesPanelProps) {
  const [fade, setFade] = useState(true);
  const [saving, setSaving] = useState<Saving>("idle");
  const [slideMode, setSlideMode] = useState<SlideMode>("original");
  const [query, setQuery] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const canvasRef = useRef<SlideCanvasRef>(null);
  const previewRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const foundIndex = participantId
    ? peserta.findIndex((p) => p.id === participantId)
    : -1;
  const index = foundIndex === -1 ? 0 : foundIndex;

  // Id peserta yang tidak ada di batch ini dibersihkan dari URL agar tautan
  // yang dibagikan tidak membawa id basi; tampilan jatuh ke peserta pertama.
  const hasStaleParticipant = Boolean(participantId) && foundIndex === -1;
  useEffect(() => {
    if (hasStaleParticipant) onParticipantChange(null);
  }, [hasStaleParticipant, onParticipantChange]);
  const current = peserta[index];

  // Nama yang sedang tampil selalu terlihat di daftar kiri; hanya daftarnya
  // yang digulir, bukan halamannya.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !active) return;
    const top = active.offsetTop - list.offsetTop;
    if (
      top < list.scrollTop ||
      top + active.offsetHeight > list.scrollTop + list.clientHeight
    )
      list.scrollTop = top - (list.clientHeight - active.offsetHeight) / 2;
  }, [index, query]);

  useEffect(() => {
    const sync = () =>
      setFullscreen(
        document.fullscreenElement !== null &&
          document.fullscreenElement === previewRef.current,
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const goTo = useCallback(
    (nextIndex: number) => {
      if (nextIndex < 0 || nextIndex >= peserta.length) return;
      setFade(false);
      window.setTimeout(() => {
        onParticipantChange(peserta[nextIndex].id);
        setFade(true);
      }, 110);
    },
    [onParticipantChange, peserta],
  );

  const prev = useCallback(() => goTo(index - 1), [goTo, index]);
  const next = useCallback(() => goTo(index + 1), [goTo, index]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.key === "ArrowRight") next();
      if (event.key === "ArrowLeft") prev();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [next, prev]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await previewRef.current?.requestFullscreen();
    } catch {
      notify.error("Layar penuh tidak tersedia di browser ini.");
    }
  };

  const save = async (kind: "image" | "pdf") => {
    if (saving !== "idle" || !current) return;
    setSaving(kind);
    try {
      if (kind === "image") {
        await canvasRef.current?.saveAsImage(batchName, current);
      } else {
        await canvasRef.current?.saveAsPDF(batchName, current);
      }
    } catch (err) {
      notify.error(
        `${kind === "image" ? "Gambar" : "PDF"} belum tersimpan`,
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSaving("idle");
    }
  };

  if (!current) {
    return (
      <Empty className="min-h-56 border border-dashed border-border p-8">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <GalleryHorizontal aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Belum ada peserta</EmptyTitle>
          <EmptyDescription>
            Tambahkan peserta ke folder ini untuk menampilkan slide.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  const needle = query.trim().toLocaleLowerCase("id-ID");
  const visible = peserta
    .map((p, itemIndex) => ({ p, itemIndex }))
    .filter(
      ({ p }) =>
        !needle || (p.nama || "").toLocaleLowerCase("id-ID").includes(needle),
    );

  return (
    <div className="flex flex-wrap items-start gap-5">
      <aside
        aria-label="Pilih peserta"
        className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-card p-3 lg:w-auto lg:max-w-[18rem] lg:flex-[1_1_15rem]"
      >
        <input
          type="search"
          aria-label="Cari peserta slide"
          placeholder="Cari nama di folder ini"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-[44px] rounded-lg border border-border bg-background px-3 text-[0.9375rem] outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        {visible.length === 0 ? (
          <p className="px-2.5 py-2 text-[0.875rem] text-muted-foreground">
            Tidak ada nama yang cocok.
          </p>
        ) : (
          <ul
            ref={listRef}
            className="flex max-h-56 flex-col overflow-y-auto custom-scrollbar lg:max-h-[32rem]"
          >
            {visible.map(({ p, itemIndex }) => {
              const active = itemIndex === index;
              const accent = timTheme(p.tim || "").accent;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => goTo(itemIndex)}
                    className={cn(
                      "flex min-h-[48px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[0.9375rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "bg-muted font-semibold text-foreground"
                        : "text-foreground hover:bg-muted/50",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-[0.8rem] font-semibold text-fg2"
                      style={
                        active
                          ? {
                              color: accent,
                              borderColor: `${accent}55`,
                              background: `${accent}18`,
                            }
                          : undefined
                      }
                    >
                      {initials(p.nama)}
                    </span>
                    <span className="min-w-0 truncate">
                      {p.nama || "Tanpa nama"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section
        ref={previewRef}
        aria-label="Pratinjau slide"
        className={cn(
          "flex min-w-0 flex-[999_1_36rem] flex-col gap-3",
          fullscreen && "h-full bg-background p-4 sm:p-6",
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="size-11 shrink-0"
              onClick={prev}
              disabled={index === 0}
              aria-label="Slide sebelumnya"
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
            <span className="px-2 text-[0.875rem] text-fg2 tabular-nums">
              Slide {index + 1} dari {peserta.length}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="size-11 shrink-0"
              onClick={next}
              disabled={index === peserta.length - 1}
              aria-label="Slide berikutnya"
            >
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              value={slideMode}
              onValueChange={(value) => {
                if (value === "original" || value === "portraitA4")
                  setSlideMode(value);
              }}
            >
              <TabsList aria-label="Orientasi slide" className="h-11">
                <TabsTrigger value="original" className="h-9 px-3 text-xs">
                  Landscape
                </TabsTrigger>
                <TabsTrigger value="portraitA4" className="h-9 px-3 text-xs">
                  Portrait
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-11"
              onClick={toggleFullscreen}
            >
              {fullscreen ? (
                <Minimize aria-hidden="true" />
              ) : (
                <Maximize aria-hidden="true" />
              )}
              {fullscreen ? "Keluar layar penuh" : "Layar penuh"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-11"
              onClick={() => save("image")}
              disabled={saving !== "idle"}
            >
              {saving === "image" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : (
                <ImageDown aria-hidden="true" />
              )}
              {saving === "image" ? "Menyimpan…" : "Simpan gambar"}
            </Button>
            <Button
              type="button"
              size="lg"
              className="min-h-11"
              onClick={() => save("pdf")}
              disabled={saving !== "idle"}
            >
              {saving === "pdf" ? (
                <Loader2 className="animate-spin" aria-hidden="true" />
              ) : null}
              {saving === "pdf" ? "Menyimpan…" : "Simpan PDF"}
            </Button>
          </div>
        </div>

        {/* Slide diperkecil otomatis agar muat utuh di lebar layar. */}
        <div
          tabIndex={0}
          role="region"
          aria-label={`Slide ${current.nama || "peserta"}`}
          className={cn(
            "w-full rounded-xl border border-border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring sm:p-5",
            fullscreen && "min-h-0 flex-1",
          )}
        >
          <SlideCanvas
            ref={canvasRef}
            slideMode={slideMode}
            fade={fade}
            fill={fullscreen}
            theme={timTheme(current.tim || "")}
          >
            <ParticipantSlide participant={current} slideMode={slideMode} />
          </SlideCanvas>
        </div>
      </section>
    </div>
  );
}
