import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type SVGProps,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  Copy,
  Expand,
  RotateCw,
  SkipBack,
  SkipForward,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { focusClass } from "./idebkuStyles";
import { trackPointer } from "./trackPointer";
import { MAX_ZOOM, MIN_ZOOM, useDocumentView } from "./useDocumentView";
import type { useDocumentWindows } from "./useDocumentWindows";

export interface ViewerDocument {
  label: string;
  /** Arah kertasnya, untuk ukuran awal jendela. */
  portrait: boolean;
  /** Isi pada ukuran aslinya; jendela yang mengatur skalanya. */
  content: ReactNode;
}

const MIN_WIDTH = 320;
const MIN_HEIGHT = 240;
const EDGES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
type Edge = (typeof EDGES)[number];

const edgeClass: Record<Edge, string> = {
  n: "inset-x-2 -top-[5px] h-[10px] cursor-ns-resize",
  s: "inset-x-2 -bottom-[5px] h-[10px] cursor-ns-resize",
  e: "inset-y-2 -right-[5px] w-[10px] cursor-ew-resize",
  w: "inset-y-2 -left-[5px] w-[10px] cursor-ew-resize",
  ne: "-top-[5px] -right-[5px] size-[14px] cursor-nesw-resize",
  nw: "-top-[5px] -left-[5px] size-[14px] cursor-nwse-resize",
  se: "-right-[5px] -bottom-[5px] size-[14px] cursor-nwse-resize",
  sw: "-bottom-[5px] -left-[5px] size-[14px] cursor-nesw-resize",
};

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function initialRect(portrait: boolean, order: number): Rect {
  const width = Math.min(portrait ? 380 : 580, window.innerWidth - 16);
  const height = Math.min(portrait ? 600 : 454, window.innerHeight - 32);
  // Jendela berikutnya bergeser sedikit supaya yang lama tetap terlihat.
  const offset = (order % 5) * 32;
  return {
    x: Math.max(8, (window.innerWidth - width) / 2 + offset),
    y: Math.max(8, (window.innerHeight - height) / 2 + offset),
    width,
    height,
  };
}

function resizeRect(rect: Rect, edge: Edge, dx: number, dy: number): Rect {
  const next = { ...rect };
  if (edge.includes("e")) next.width = Math.max(MIN_WIDTH, rect.width + dx);
  if (edge.includes("s")) next.height = Math.max(MIN_HEIGHT, rect.height + dy);
  if (edge.includes("w")) {
    next.width = Math.max(MIN_WIDTH, rect.width - dx);
    next.x = rect.x + rect.width - next.width;
  }
  if (edge.includes("n")) {
    // Bilah judul tidak boleh lewat tepi atas layar.
    next.height = Math.max(
      MIN_HEIGHT,
      Math.min(rect.y + rect.height, rect.height - dy),
    );
    next.y = rect.y + rect.height - next.height;
  }
  return next;
}

const windowButtonClass = cn(
  "grid h-[44px] min-w-[44px] cursor-pointer place-items-center text-foreground hover:bg-surface-sunken disabled:cursor-default disabled:opacity-40 sm:h-[32px] sm:min-w-[36px]",
  focusClass,
);

/** Gambar terisi seperti di iDebKu; Lucide hanya punya versi garis. */
function FilledImage(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M23 18V6a2 2 0 0 0-2-2H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2zM8.500 12.500l2.500 3 3.500-4.500 4.500 6H5z" />
    </svg>
  );
}

function WindowButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  iconClass,
}: {
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  iconClass?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={windowButtonClass}
    >
      <Icon aria-hidden="true" className={cn("size-[16px]", iconClass)} />
    </button>
  );
}

function DocumentStage({
  document: shown,
  popupRef,
  onStep,
}: {
  document: ViewerDocument;
  popupRef: RefObject<HTMLDivElement | null>;
  /** Kosong bila tidak ada dokumen lain untuk dibuka. */
  onStep?: (step: 1 | -1) => void;
}) {
  const {
    stageRef,
    boxRef,
    contentRef,
    zoom,
    boxStyle,
    contentStyle,
    zoomBy,
    rotate,
    reset,
    pan,
  } = useDocumentView();

  useEffect(() => {
    const popup = popupRef.current;
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey) return;
      if (event.key === "+" || event.key === "=") zoomBy(1.25);
      if (event.key === "-") zoomBy(0.8);
    };
    popup?.addEventListener("keydown", onKey);
    return () => popup?.removeEventListener("keydown", onKey);
  });

  const toggleFullscreen = () => {
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : popupRef.current?.requestFullscreen();
    // Browser boleh menolak; jendelanya tetap bisa dibesarkan.
    void change?.catch(() => undefined);
  };

  return (
    <>
      <div
        ref={stageRef}
        onPointerDown={pan}
        className="flex min-h-0 flex-1 cursor-grab touch-pan-x touch-pan-y overflow-auto bg-surface-sunken select-none active:cursor-grabbing"
      >
        <div
          ref={boxRef}
          style={boxStyle}
          className="relative m-auto shrink-0 overflow-hidden"
        >
          <div
            ref={contentRef}
            style={contentStyle}
            className="pointer-events-none absolute top-1/2 left-1/2 w-max"
          >
            {shown.content}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 justify-center rounded-b-[7px] border-t border-border bg-surface-elevated">
        <WindowButton
          icon={ZoomIn}
          label="Perbesar"
          disabled={zoom >= MAX_ZOOM}
          onClick={() => zoomBy(1.25)}
        />
        <WindowButton
          icon={ZoomOut}
          label="Perkecil"
          disabled={zoom <= MIN_ZOOM}
          onClick={() => zoomBy(0.8)}
        />
        <WindowButton
          icon={SkipBack}
          iconClass="fill-current"
          label="Dokumen sebelumnya"
          disabled={!onStep}
          onClick={() => onStep?.(-1)}
        />
        {document.fullscreenEnabled && (
          <WindowButton
            icon={FilledImage}
            label="Layar penuh"
            onClick={toggleFullscreen}
          />
        )}
        <WindowButton
          icon={SkipForward}
          iconClass="fill-current"
          label="Dokumen berikutnya"
          disabled={!onStep}
          onClick={() => onStep?.(1)}
        />
        <WindowButton
          icon={Expand}
          label="Kembalikan ke awal"
          onClick={reset}
        />
        <WindowButton icon={RotateCw} label="Putar" onClick={rotate} />
      </div>
    </>
  );
}

function DocumentWindow({
  document: shown,
  documentKey,
  layer,
  container,
  onRaise,
  onClose,
  onStep,
}: {
  document: ViewerDocument;
  documentKey: number;
  /** Urutan tumpukan; `front` menerima Escape. */
  layer: { order: number; front: boolean };
  container: HTMLElement | null;
  onRaise: () => void;
  onClose: () => void;
  onStep?: (step: 1 | -1) => void;
}) {
  const popupRef = useRef<HTMLDivElement>(null);
  const floating = useMediaQuery("(min-width: 640px)");
  const [maximized, setMaximized] = useState(false);
  const [rect, setRect] = useState(() =>
    initialRect(shown.portrait, layer.order),
  );
  const movable = floating && !maximized;

  const move = (event: ReactPointerEvent<HTMLElement>) => {
    if (!movable || (event.target as Element).closest("button")) return;
    trackPointer(event, (dx, dy) =>
      setRect({
        ...rect,
        // Sebagian bilah judul selalu tersisa untuk ditarik kembali.
        x: Math.min(
          window.innerWidth - 80,
          Math.max(80 - rect.width, rect.x + dx),
        ),
        y: Math.min(window.innerHeight - 40, Math.max(0, rect.y + dy)),
      }),
    );
  };

  return (
    <Dialog
      open
      modal={!floating}
      disablePointerDismissal
      onOpenChange={(open, details) => {
        if (open) return;
        // Semua jendela mendengar Escape; hanya yang terdepan yang menutup.
        if (details.reason === "escape-key" && !layer.front)
          return details.cancel();
        onClose();
      }}
    >
      <DialogPortal container={container}>
        {!floating && <DialogOverlay className="pointer-events-auto z-0" />}
        <DialogPrimitive.Popup
          ref={popupRef}
          initialFocus={popupRef}
          tabIndex={-1}
          onPointerDownCapture={onRaise}
          onFocusCapture={onRaise}
          style={{
            zIndex: layer.order + 1,
            ...(movable
              ? {
                  left: `min(${rect.x}px, calc(100vw - 80px))`,
                  top: `min(${rect.y}px, calc(100dvh - 40px))`,
                  width: rect.width,
                  height: rect.height,
                }
              : { inset: 8 }),
          }}
          className="idebku pointer-events-auto fixed flex flex-col rounded-[8px] border border-border bg-surface-elevated font-sans text-foreground shadow-2xl outline-none"
        >
          <div
            onPointerDown={move}
            className={cn(
              "flex shrink-0 items-center rounded-t-[7px] border-b border-border bg-surface-elevated pl-3 select-none",
              movable && "cursor-move touch-none",
            )}
          >
            <DialogTitle
              title={shown.label}
              className="min-w-0 flex-1 truncate font-display text-label leading-normal font-normal"
            >
              {shown.label}
            </DialogTitle>
            {floating && (
              <WindowButton
                icon={maximized ? Copy : Square}
                label={maximized ? "Kecilkan jendela" : "Besarkan jendela"}
                onClick={() => setMaximized(!maximized)}
              />
            )}
            <DialogClose
              aria-label="Tutup"
              title="Tutup"
              className={windowButtonClass}
            >
              <X aria-hidden="true" className="size-[18px]" />
            </DialogClose>
          </div>
          <DocumentStage
            key={documentKey}
            document={shown}
            popupRef={popupRef}
            onStep={onStep}
          />
          {movable &&
            EDGES.map((edge) => (
              <div
                key={edge}
                data-edge={edge}
                aria-hidden="true"
                onPointerDown={(event) =>
                  trackPointer(event, (dx, dy) =>
                    setRect(resizeRect(rect, edge, dx, dy)),
                  )
                }
                className={cn("absolute touch-none", edgeClass[edge])}
              />
            ))}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}

/** Jendela dokumen yang melayang di atas halaman, seperti di iDebKu. */
export function DocumentWindows({
  documents,
  viewer: { windows, raise, close, show },
}: {
  documents: readonly ViewerDocument[];
  viewer: ReturnType<typeof useDocumentWindows>;
}) {
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const shown = new Set(windows.map(({ index }) => index));
  /** Dokumen berikutnya yang belum terbuka di jendela lain. */
  const step = (from: number, direction: 1 | -1) => {
    const total = documents.length;
    for (let distance = 1; distance < total; distance++) {
      const index = (from + direction * distance + total * distance) % total;
      if (!shown.has(index)) return index;
    }
    return null;
  };
  if (windows.length === 0) return null;
  return (
    <>
      {/* Satu lapisan: urutan jendela tidak menutupi dialog konfirmasi. */}
      {createPortal(
        <div
          ref={setLayer}
          className="pointer-events-none fixed inset-0 isolate z-50"
        />,
        document.body,
      )}
      {layer &&
        // Diurutkan menurut id supaya node-nya tidak berpindah saat dinaikkan.
        [...windows]
          .sort((a, b) => a.id - b.id)
          .map((item) => {
            const order = windows.indexOf(item);
            return (
              <DocumentWindow
                key={item.id}
                document={documents[item.index]}
                documentKey={item.index}
                layer={{ order, front: order === windows.length - 1 }}
                container={layer}
                onRaise={() => raise(item.id)}
                onClose={() => close(item.id)}
                onStep={
                  step(item.index, 1) === null
                    ? undefined
                    : (direction) => {
                        const index = step(item.index, direction);
                        if (index !== null) show(item.id, index);
                      }
                }
              />
            );
          })}
    </>
  );
}
