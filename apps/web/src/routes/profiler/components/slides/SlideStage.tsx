import { useEffect, useRef, useState, type ReactNode } from "react";
import { ImageDown, Loader2, Maximize, Minimize } from "lucide-react";
import type { ProfilerPeserta } from "@trainers/types";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

import { timTheme } from "../../utils/profilerFormatters";
import { ParticipantSlide } from "./ParticipantSlide";
import {
  SlideCanvas,
  type SlideCanvasRef,
  type SlideMode,
} from "./SlideCanvas";

/** Penyimpanan yang sedang berjalan; satu per satu. */
type Saving = "idle" | "image" | "pdf";

interface SlideStageProps {
  participant: ProfilerPeserta;
  /** Folder untuk nama file simpan gambar/PDF. */
  batchName: string;
  /** `false` sesaat ketika berganti peserta (efek pudar). */
  fade?: boolean;
  /** Isi kiri bilah alat, mis. navigasi "Slide X dari N". */
  leading?: ReactNode;
  className?: string;
}

/**
 * Pratinjau slide satu peserta dengan orientasi, layar penuh, dan simpan
 * PNG/PDF. Dipakai tab Slide di workspace dan "Slide saya" di KTP saya.
 */
export function SlideStage({
  participant,
  batchName,
  fade = true,
  leading,
  className,
}: SlideStageProps) {
  const [slideMode, setSlideMode] = useState<SlideMode>("original");
  const [saving, setSaving] = useState<Saving>("idle");
  const [fullscreen, setFullscreen] = useState(false);
  const canvasRef = useRef<SlideCanvasRef>(null);
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const sync = () =>
      setFullscreen(
        document.fullscreenElement !== null &&
          document.fullscreenElement === stageRef.current,
      );
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await stageRef.current?.requestFullscreen();
    } catch {
      notify.error("Layar penuh tidak tersedia di browser ini.");
    }
  };

  const save = async (kind: "image" | "pdf") => {
    if (saving !== "idle") return;
    setSaving(kind);
    try {
      if (kind === "image")
        await canvasRef.current?.saveAsImage(batchName, participant);
      else await canvasRef.current?.saveAsPDF(batchName, participant);
    } catch (err) {
      notify.error(
        `${kind === "image" ? "Gambar" : "PDF"} belum tersimpan`,
        err instanceof Error ? err.message : undefined,
      );
    } finally {
      setSaving("idle");
    }
  };

  return (
    <section
      ref={stageRef}
      aria-label="Pratinjau slide"
      className={cn(
        "flex min-w-0 flex-col gap-3",
        fullscreen && "h-full bg-background p-4 sm:p-6",
        className,
      )}
    >
      <div
        className={cn(
          "flex flex-wrap items-center gap-2",
          leading ? "justify-between" : "justify-end",
        )}
      >
        {leading}
        <div className="flex flex-wrap items-center gap-2">
          <Tabs
            value={slideMode}
            onValueChange={(value) => {
              if (value === "original" || value === "portraitA4")
                setSlideMode(value);
            }}
          >
            <TabsList aria-label="Orientasi slide" className="min-h-[44px]">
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
            className="min-h-[44px]"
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
            className="min-h-[44px]"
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
            className="min-h-[44px]"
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
        aria-label={`Slide ${participant.nama || "peserta"}`}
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
          theme={timTheme(participant.tim || "")}
        >
          <ParticipantSlide participant={participant} slideMode={slideMode} />
        </SlideCanvas>
      </div>
    </section>
  );
}
