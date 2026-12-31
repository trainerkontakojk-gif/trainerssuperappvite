import { useCallback, useEffect, useRef } from "react";
import { useMediaQuery } from "./useMediaQuery";

export function useReviewEvidence() {
  const desktop = useMediaQuery("(min-width: 1024px)");
  const dialog = useRef<HTMLDialogElement>(null);

  const close = useCallback(() => {
    dialog.current?.close();
  }, []);

  useEffect(() => {
    if (desktop) close();
  }, [desktop, close]);

  const bindDialog = useCallback((element: HTMLDialogElement | null) => {
    dialog.current = element;
  }, []);

  return {
    bindDialog,
    desktop,
    open(afterOpen?: () => void) {
      const element = dialog.current;
      if (!desktop && element && !element.open) {
        element.showModal();
        element
          .querySelector<HTMLButtonElement>("[data-evidence-close]")
          ?.focus();
      }
      afterOpen?.();
    },
    close,
    getOpenDialog() {
      return dialog.current?.open ? dialog.current : null;
    },
  };
}
