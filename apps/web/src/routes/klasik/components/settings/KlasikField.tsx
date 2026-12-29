import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { InlineAlert } from "@/components/ui/state-panel";
import { errorIdOf } from "./caseDraft";

/** Label, isian, lalu galatnya. Semua isian KLASIK wajib, jadi tanpa tanda. */
export function KlasikField({
  id,
  label,
  help,
  error,
  className,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <Label htmlFor={id} className="text-caption font-medium text-fg2">
        {label}
      </Label>
      {children}
      {error && (
        <p id={errorIdOf(id)} className="text-caption text-destructive-text">
          {error}
        </p>
      )}
      {help && <p className="text-caption text-fg2">{help}</p>}
    </div>
  );
}

const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView({ block: "nearest" });

/** Galat server di atas editor; digulir ke layar karena tombolnya di bawah. */
export function EditorFailure({ message }: { message: string }) {
  return (
    <div ref={reveal}>
      <InlineAlert>{message}</InlineAlert>
    </div>
  );
}

/** Pilihan centang berbentuk kartu, seperti `SettingsRadioCard`. */
export function KlasikCheckCard({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      className={cn(
        "flex min-h-[44px] cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ring",
        checked
          ? "border-foreground bg-muted/40"
          : "border-border bg-card hover:bg-muted/40",
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        className="mt-0.5 size-4 shrink-0 accent-primary dark:[color-scheme:dark]"
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-label font-semibold text-foreground">
          {title}
        </span>
        <span className="text-caption text-fg2">{description}</span>
      </span>
    </label>
  );
}
