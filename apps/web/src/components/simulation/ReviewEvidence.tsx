import type { ReactNode, RefCallback } from "react";
import { ChevronRight, Ellipsis, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function ReviewEvidence({
  dialogRef,
  desktop,
  onClose,
  title,
  children,
}: {
  dialogRef: RefCallback<HTMLDialogElement>;
  desktop: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <dialog
      ref={dialogRef}
      aria-label={desktop ? undefined : title}
      role={desktop ? "presentation" : undefined}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[78dvh] w-full max-w-none flex-col overflow-hidden rounded-t-2xl bg-background text-foreground open:flex backdrop:bg-black/35 lg:static lg:contents print:contents"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-border py-2 pr-2 pl-4 lg:hidden print:hidden">
        <h2 className="font-display text-h3 font-bold">{title}</h2>
        <Button
          type="button"
          variant="outline"
          aria-label="Tutup"
          className="size-[44px]"
          onClick={onClose}
          data-evidence-close
        >
          <X aria-hidden="true" />
        </Button>
      </header>
      {children}
    </dialog>
  );
}

export function ReviewFooter({
  label,
  onOpen,
  children,
}: {
  label: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <footer className="flex shrink-0 gap-2 border-t border-border bg-surface-elevated px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom))] lg:hidden print:hidden">
      <Button
        type="button"
        variant="outline"
        aria-haspopup="dialog"
        className="min-h-[44px]"
        onClick={onOpen}
      >
        {label}
      </Button>
      {children}
    </footer>
  );
}

export function ReviewActions({ children }: { children: ReactNode }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button type="button" variant="outline" className="size-[44px]" />
        }
        aria-label="Aksi lain"
      >
        <Ellipsis aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        positionerClassName="z-[110]"
        className="w-52 p-1 motion-reduce:animate-none"
      >
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ReviewAction({
  children,
  onClick,
  disabled,
  destructive,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <DropdownMenuItem
      variant={destructive ? "destructive" : "default"}
      className="min-h-[44px] px-3"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </DropdownMenuItem>
  );
}

export function ReviewDisclosure({
  title,
  children,
}: {
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className="group/review-fold border-t border-border">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 rounded-md py-2 text-label font-semibold hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-4 shrink-0 motion-safe:transition-transform group-open/review-fold:rotate-90"
        />
        {title}
      </summary>
      <div className="pb-3">{children}</div>
    </details>
  );
}

export function ReviewCoverage({
  answered,
  total,
}: {
  answered: number;
  total: number;
}) {
  return (
    <div>
      <p className="mb-1 text-label text-fg2">Pertanyaan terjawab</p>
      <p className="font-display text-5xl leading-none font-extrabold tracking-tight text-foreground tabular-nums">
        {answered}{" "}
        <span className="font-sans text-label font-normal tracking-normal text-fg2">
          dari {total}
        </span>
      </p>
    </div>
  );
}
