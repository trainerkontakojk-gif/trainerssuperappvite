import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { trackPointer } from "./trackPointer";

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 4;
interface Size {
  width: number;
  height: number;
}

const START_VIEW = { zoom: 1, rotation: 0 };

/** Skala, putaran, dan geseran foto di dalam satu jendela. */
export function useDocumentView() {
  const stageRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<Size | null>(null);
  /** Skala yang membuat dokumen pas; hanya dihitung saat dibuka atau dikembalikan. */
  const [fit, setFit] = useState(1);
  const [view, setView] = useState(START_VIEW);
  const anchor = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);

  const fitTo = (size: Size) => {
    const stage = stageRef.current;
    if (stage)
      setFit(
        Math.min(
          stage.clientWidth / size.width,
          stage.clientHeight / size.height,
        ),
      );
  };

  // Ukuran asli baru diketahui setelah gambar termuat.
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const measure = () => {
      const size = {
        width: content.offsetWidth,
        height: content.offsetHeight,
      };
      if (!size.width || !size.height) return;
      setNatural(size);
      fitTo(size);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  const zoomAt = (factor: number, left: number, top: number) => {
    const box = boxRef.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return;
    anchor.current = {
      x: (left - box.x) / box.width,
      y: (top - box.y) / box.height,
      left,
      top,
    };
    setView((current) => ({
      ...current,
      zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor)),
    }));
  };

  // Titik yang ditunjuk tetap di bawah kursor setelah skalanya berubah.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    const box = boxRef.current?.getBoundingClientRect();
    const point = anchor.current;
    anchor.current = null;
    if (!stage || !box || !point) return;
    stage.scrollLeft += box.x + point.x * box.width - point.left;
    stage.scrollTop += box.y + point.y * box.height - point.top;
  }, [view.zoom]);

  // React memasang wheel dan touch secara pasif, jadi preventDefault perlu ini.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 33 : 1);
      const step = Math.max(-100, Math.min(100, delta));
      // Cubitan trackpad datang sebagai ctrl + wheel dengan angka kecil.
      const speed = event.ctrlKey && Math.abs(delta) < 50 ? 0.01 : 0.002;
      zoomAt(Math.exp(-step * speed), event.clientX, event.clientY);
    };
    let gap = 0;
    const pinch = ({ touches: [first, second] }: TouchEvent) => ({
      gap: Math.hypot(
        first.clientX - second.clientX,
        first.clientY - second.clientY,
      ),
      left: (first.clientX + second.clientX) / 2,
      top: (first.clientY + second.clientY) / 2,
    });
    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 2) return;
      event.preventDefault();
      gap = pinch(event).gap;
    };
    const onTouchMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !gap) return;
      event.preventDefault();
      const next = pinch(event);
      zoomAt(next.gap / gap, next.left, next.top);
      gap = next.gap;
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("touchstart", onTouchStart, { passive: false });
    stage.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      stage.removeEventListener("wheel", onWheel);
      stage.removeEventListener("touchstart", onTouchStart);
      stage.removeEventListener("touchmove", onTouchMove);
    };
  }, []);

  const scale = fit * view.zoom;
  const sideways = view.rotation % 180 !== 0;
  const width = (natural?.width ?? 0) * scale;
  const height = (natural?.height ?? 0) * scale;
  return {
    stageRef,
    boxRef,
    contentRef,
    zoom: view.zoom,
    boxStyle: {
      width: sideways ? height : width,
      height: sideways ? width : height,
    },
    contentStyle: {
      transform: `translate(-50%, -50%) rotate(${view.rotation}deg) scale(${scale})`,
      visibility: natural ? ("visible" as const) : ("hidden" as const),
    },
    zoomBy: (factor: number) => {
      const stage = stageRef.current?.getBoundingClientRect();
      if (stage)
        zoomAt(factor, stage.x + stage.width / 2, stage.y + stage.height / 2);
    },
    rotate: () =>
      setView((current) => ({ ...current, rotation: current.rotation + 90 })),
    reset: () => {
      if (natural) fitTo(natural);
      setView(START_VIEW);
    },
    pan: (event: ReactPointerEvent<HTMLDivElement>) => {
      const stage = event.currentTarget;
      if (event.pointerType !== "mouse") return;
      const { scrollLeft, scrollTop } = stage;
      trackPointer(event, (dx, dy) =>
        stage.scrollTo(scrollLeft - dx, scrollTop - dy),
      );
    },
  };
}
