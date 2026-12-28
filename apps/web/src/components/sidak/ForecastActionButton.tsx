import { Loader2, RefreshCw } from "lucide-react";
import type { SidakForecastLookupStatus } from "@trainers/types";
import { Button } from "@/components/ui/button";

interface ForecastActionButtonProps {
  status: SidakForecastLookupStatus;
  loading: boolean;
  disabled: boolean;
  onClick: () => void;
  compact?: boolean;
  /** Tombol teks tanpa ikon, untuk kepala panel. */
  quiet?: boolean;
}

export function ForecastActionButton({
  status,
  loading,
  disabled,
  onClick,
  compact,
  quiet,
}: ForecastActionButtonProps) {
  const label =
    status === "stale"
      ? "Ada data baru, perbarui proyeksi"
      : status === "fresh"
        ? "Perbarui proyeksi"
        : "Buat proyeksi";

  const isStale = status === "stale" && !loading;

  return (
    <Button
      type="button"
      variant={quiet ? "ghost" : isStale ? "default" : "outline"}
      size={compact ? "sm" : "lg"}
      className={
        quiet
          ? "min-h-[44px] px-2 font-medium underline-offset-4 hover:bg-transparent hover:underline"
          : isStale
            ? "min-h-[44px] animate-pulse ring-2 ring-primary/30 motion-reduce:animate-none hover:bg-primary/90"
            : "min-h-[44px] border-primary/20 bg-primary/10 text-primary hover:bg-primary/20"
      }
      disabled={disabled || loading}
      onClick={onClick}
      aria-label={loading ? "Sedang memproses…" : label}
    >
      {loading ? (
        <Loader2
          data-icon="inline-start"
          className="animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        />
      ) : quiet ? null : (
        <RefreshCw data-icon="inline-start" aria-hidden="true" />
      )}
      {loading ? "Sedang memproses…" : label}
    </Button>
  );
}
