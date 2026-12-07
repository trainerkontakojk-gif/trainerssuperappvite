import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Elemen slot aksi di sisi kanan `AppHeader`; `null` sebelum header terpasang. */
const HeaderActionsTargetContext = createContext<HTMLElement | null>(null);

export const HeaderActionsTargetProvider = HeaderActionsTargetContext.Provider;

/**
 * Menaruh aksi halaman di header aplikasi, sebaris dengan breadcrumb. Isi tetap
 * milik halaman (state, handler, dan unmount ikut halaman); hanya DOM-nya yang
 * pindah ke slot header.
 */
export function HeaderActions({ children }: { children: ReactNode }) {
  const target = useContext(HeaderActionsTargetContext);
  return target ? createPortal(children, target) : null;
}
