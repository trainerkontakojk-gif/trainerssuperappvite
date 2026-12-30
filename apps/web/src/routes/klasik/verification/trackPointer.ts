import type { PointerEvent as ReactPointerEvent } from "react";

/** Ikuti penunjuk sampai dilepas, juga saat keluar dari elemennya. */
export function trackPointer(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (dx: number, dy: number) => void,
) {
  if (event.button !== 0) return;
  const target = event.currentTarget;
  const { clientX, clientY, pointerId } = event;
  const move = (next: PointerEvent) =>
    onMove(next.clientX - clientX, next.clientY - clientY);
  target.setPointerCapture(pointerId);
  target.addEventListener("pointermove", move);
  target.addEventListener(
    "lostpointercapture",
    () => target.removeEventListener("pointermove", move),
    { once: true },
  );
}
