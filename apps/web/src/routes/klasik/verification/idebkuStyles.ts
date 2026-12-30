import { cn } from "@/lib/utils";

/** Gaya layar iDebKu; warnanya dari token `--idebku-*` di `index.css`. */
export const focusClass =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const buttonBase = cn(
  "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-[3px] px-4 text-caption disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[32px]",
  focusClass,
);
export const greenButtonClass = cn(
  buttonBase,
  "bg-(--idebku-green) text-white hover:brightness-90",
);
export const redButtonClass = cn(
  buttonBase,
  "bg-(--idebku-red) text-white hover:brightness-90",
);
/** Tombol di bilah judul iDebKu: "Proses" dan "Kembali Ke Daftar". */
export const titleActionClass = cn(
  "inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[3px] px-3 font-display text-caption font-medium disabled:cursor-not-allowed disabled:opacity-50 lg:min-h-[34px]",
  focusClass,
);
export const plainButtonClass = cn(
  buttonBase,
  "border border-border bg-surface-elevated text-foreground hover:bg-surface",
);

export const controlClass = cn(
  "min-h-[44px] w-full rounded-[3px] border border-border bg-surface-elevated px-2.5 text-label text-foreground disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-(--idebku-disabled) lg:min-h-[34px]",
  focusClass,
);
export const controlLabelClass = "font-display text-caption text-foreground";

export const cardClass =
  "border-t-2 border-(--idebku-line) bg-surface-elevated px-4 py-6 shadow-sm sm:px-6";
export const sectionTitleClass =
  "font-display text-h2 font-medium tracking-normal text-foreground";
export const linkClass = cn(
  "cursor-pointer text-(--idebku-link) underline-offset-2 hover:underline",
  focusClass,
);

export const tableClass =
  "w-full border-collapse border border-border text-left text-caption text-foreground";
export const headRowClass =
  "border-b-2 border-(--idebku-line) bg-(--idebku-head) text-center";
export const cellClass =
  "border-r border-border px-2 py-1.5 align-top last:border-r-0";
export const stripedClass = "[&_tbody>tr:nth-child(even)]:bg-surface";
