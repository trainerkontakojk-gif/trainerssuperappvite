import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const walkinLabelClass =
  "block font-display text-caption font-semibold uppercase tracking-wide text-foreground";

export function WalkinField({
  id,
  label,
  required,
  error,
  action,
  children,
}: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={walkinLabelClass}>
          {label}
          {required && (
            <span aria-hidden="true" className="ml-0.5 text-(--idebku-line)">
              *
            </span>
          )}
        </label>
        {action}
      </div>
      {children}
      {error && (
        <p
          role="alert"
          className="text-caption font-medium text-(--idebku-red)"
        >
          {error}
        </p>
      )}
    </div>
  );
}

function useFilePreviewUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) {
      setUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);
  return url;
}

export function WalkinFilePreview({
  file,
  alt,
  className,
}: {
  file: File | null;
  alt: string;
  className?: string;
}) {
  const url = useFilePreviewUrl(file);
  if (!file || !url) return null;
  return (
    <div
      className={cn(
        "overflow-hidden rounded-[3px] border border-border bg-surface",
        className,
      )}
    >
      <img
        src={url}
        alt={alt}
        className="h-44 w-full object-contain bg-white p-1"
      />
      <p className="truncate border-t border-border bg-surface-elevated px-2 py-1 text-caption text-fg2">
        {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
      </p>
    </div>
  );
}
