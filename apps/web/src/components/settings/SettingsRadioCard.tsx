import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SettingsRadioCardProps {
  name: string;
  title: string;
  meta?: string;
  description?: string;
  selected: boolean;
  onSelect: () => void;
  /** Isi tambahan di bawah keterangan, misalnya contoh tulisan. */
  children?: ReactNode;
  /** Tombol di kanan kartu, di luar area pilih. */
  action?: ReactNode;
}

/** Pilihan radio berbentuk kartu; seluruh kartu kecuali `action` bisa diketuk. */
export function SettingsRadioCard({
  name,
  title,
  meta,
  description,
  selected,
  onSelect,
  children,
  action,
}: SettingsRadioCardProps) {
  return (
    <div
      className={cn(
        "flex items-start rounded-xl border transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring",
        selected
          ? "border-foreground bg-muted/40"
          : "border-border bg-card hover:bg-muted/40",
      )}
    >
      <label className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-start gap-3 self-stretch p-3.5">
        <input
          type="radio"
          name={name}
          checked={selected}
          onChange={onSelect}
          className="mt-0.5 size-4 shrink-0 accent-primary dark:[color-scheme:dark]"
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-baseline gap-x-2 text-label font-semibold text-foreground">
            {title}
            {meta && (
              <span className="text-caption font-normal text-fg2">{meta}</span>
            )}
          </span>
          {description && (
            <span className="line-clamp-3 text-caption leading-[18px] text-fg2">
              {description}
            </span>
          )}
          {children}
        </span>
      </label>
      {action && <div className="shrink-0 p-1.5">{action}</div>}
    </div>
  );
}
