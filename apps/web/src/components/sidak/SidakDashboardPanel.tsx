import type { ReactNode } from "react";
import { InfoTip } from "./InfoTip";

interface Props {
  id: string;
  title: string;
  description?: ReactNode;
  /** Penjelasan di balik ⓘ di samping judul. */
  info?: ReactNode;
  /** Kontrol isi panel, tepat di samping judul. */
  control?: ReactNode;
  action?: ReactNode;
  className?: string;
  busy?: boolean;
  children: ReactNode;
}

/** Shared panel frame for the SIDAK dashboard: one border, one heading row. */
export default function SidakDashboardPanel({
  id,
  title,
  description,
  info,
  control,
  action,
  className = "",
  busy,
  children,
}: Props) {
  return (
    <section
      data-dashboard-panel
      aria-labelledby={id}
      aria-busy={busy}
      className={`flex min-w-0 flex-col rounded-xl border border-border bg-surface-elevated p-4 sm:p-5 ${className}`}
    >
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2">
        <div className={control ? "min-w-0" : "mr-auto min-w-0"}>
          <div className="flex items-center gap-1">
            <h2
              id={id}
              className="font-outfit text-body font-semibold tracking-[-0.02em] text-balance text-foreground"
            >
              {title}
            </h2>
            {info && <InfoTip label={`Tentang ${title}`}>{info}</InfoTip>}
          </div>
          {description && (
            <p className="mt-0.5 text-label text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {control && (
          <div className="min-w-0 max-sm:w-full sm:-my-2 sm:mr-auto">{control}</div>
        )}
        {action}
      </header>
      <div className="mt-4 flex min-w-0 flex-1 flex-col">{children}</div>
    </section>
  );
}

export const panelLinkClass =
  "-my-2 -mr-2 max-sm:-ml-2 inline-flex min-h-[44px] shrink-0 items-center rounded-md px-2 text-label font-medium text-foreground underline-offset-4 transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
