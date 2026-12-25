import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

/** Shared window of the Penugasan dialogs: header, two steps, footer. */
export function AssignmentDialogFrame({
  title,
  description,
  status,
  onReload,
  onClose,
  footer,
  containerRef,
  children,
}: {
  title: string;
  description: string;
  status: "loading" | "load-failed" | "ready" | "saving";
  onReload: () => void;
  onClose: () => void;
  footer: ReactNode;
  /** Where dropdowns inside the dialog open. */
  containerRef: (element: HTMLDivElement | null) => void;
  /** The two `AssignmentStep`s, shown once loaded. */
  children: ReactNode;
}) {
  const loading = status === "loading";
  const saving = status === "saving";
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        aria-busy={loading || saving}
        className="flex h-[min(44rem,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-5xl flex-col gap-0 overflow-hidden bg-background p-0 sm:max-w-5xl"
      >
        <header className="flex shrink-0 flex-col gap-0.5 border-b border-border bg-card px-5 py-4 sm:px-6">
          <DialogTitle className="text-h3 tracking-tight">{title}</DialogTitle>
          <DialogDescription className="text-caption text-fg2">
            {description}
          </DialogDescription>
        </header>

        {status === "ready" || saving ? (
          <div className="grid min-h-0 flex-1 content-start overflow-y-auto md:content-stretch md:grid-cols-2 md:overflow-hidden">
            {children}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-label text-fg2">
            {loading ? (
              <p role="status">Memuat peserta dan penugasan…</p>
            ) : (
              <div role="alert" className="flex flex-col items-center gap-3">
                <p>Penugasan belum bisa dimuat.</p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  onClick={onReload}
                >
                  Coba lagi
                </Button>
              </div>
            )}
          </div>
        )}

        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-card px-5 py-3 sm:px-6">
          {footer}
        </footer>
        <div ref={containerRef} className="contents" />
      </DialogContent>
    </Dialog>
  );
}

/** One numbered column; the two stack on a phone. */
export function AssignmentStep({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 px-5 py-5 not-last:border-border max-md:not-last:border-b sm:px-6 md:min-h-0 md:overflow-y-auto md:not-last:border-r"
    >
      <h3 id={id} className="text-label font-semibold text-foreground">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Result of the last action, beside the footer buttons. */
export function AssignmentNotice({
  notice,
}: {
  notice?: { tone: "info" | "error"; text: string } | null;
}) {
  return (
    <p
      role={notice?.tone === "error" ? "alert" : "status"}
      className="min-w-0 flex-1 text-right text-caption text-fg2 empty:hidden max-md:order-first max-md:basis-full max-md:text-left"
    >
      {notice?.text}
    </p>
  );
}
