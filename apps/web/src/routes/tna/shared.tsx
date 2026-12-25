import {
  Fragment,
  cloneElement,
  isValidElement,
  useId,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/ui/page-header";
import type { TnaPeriodMetrics } from "@trainers/types";
import { number, type useTnaMutation } from "./utils";
import StatePanel from "@/components/ui/state-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Button } from "../../components/ui/button";

/**
 * Bagian bersama halaman TNA (redesign TNA, plans/markdown/tna-redesign.md).
 * Mode impeccable "Operate": tabel untuk angka yang dibandingkan, titik dan
 * kata untuk status, kerangka (skeleton) saat memuat, satu aksi per keadaan.
 */

export type LocationItem = {
  label: string;
  /** Tautan internal; item terakhir (halaman ini) tanpa tautan. */
  link?: {
    to: string;
    search?: Record<string, unknown>;
    params?: Record<string, string>;
  };
};

/** Jejak lokasi di atas judul halaman detail, mis. TNA › Kebutuhan › nama. */
export function Location({ items }: { items: LocationItem[] }) {
  return (
    <nav aria-label="Lokasi" className="mb-2 text-label text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
        {items.map((item, index) => (
          <Fragment key={`${item.label}-${index}`}>
            {index > 0 && (
              <li aria-hidden="true" className="text-fg3">
                ›
              </li>
            )}
            <li className="min-w-0">
              {item.link ? (
                <Link
                  to={item.link.to as never}
                  search={item.link.search as never}
                  params={item.link.params as never}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-foreground sm:min-h-[32px] sm:min-w-0"
                >
                  {item.label}
                </Link>
              ) : (
                <span aria-current="page" className="text-foreground">
                  {item.label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

export function Surface({
  title,
  description,
  meta,
  actions,
  location,
  wide = false,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Baris cakupan kecil di bawah judul, mis. "Call · Oktober 2026". */
  meta?: ReactNode;
  actions?: ReactNode;
  location?: LocationItem[];
  /** Halaman dua kolom (detail parameter) memakai lebar kontainer penuh. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "mx-auto w-full min-w-0 space-y-8 break-words p-4 pb-28 sm:p-6 lg:p-8",
        wide ? "max-w-[1400px]" : "max-w-6xl",
      )}
    >
      {location && <Location items={location} />}
      <PageHeader
        title={title}
        module={{ key: "tna", label: "TNA" }}
        description={description}
        meta={meta}
        actions={actions}
      />
      {children}
    </div>
  );
}

/** Satu bagian halaman: judul h2, keterangan kecil, aksi, lalu isi. */
export function Section({
  id,
  title,
  caption,
  actions,
  className,
  children,
}: {
  id: string;
  title: string;
  caption?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn("min-w-0 space-y-3", className)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id={id}
          className="font-heading text-h3 font-semibold text-foreground"
        >
          {title}
        </h2>
        {caption && (
          <p className="text-caption text-muted-foreground">{caption}</p>
        )}
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

export type StatusTone = "good" | "warn" | "bad" | "neutral" | "hollow";
const TONE_DOT: Record<StatusTone, string> = {
  good: "bg-success",
  warn: "bg-warning",
  bad: "bg-destructive-text",
  neutral: "bg-fg3",
  hollow: "border border-fg3 bg-transparent",
};

/** Status sebagai titik berwarna dan kata; warna bukan satu-satunya isyarat. */
export function StatusDot({
  tone,
  children,
  className,
}: {
  tone: StatusTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-tone={tone}
      className={cn(
        "inline-flex items-center gap-2 text-label text-foreground",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 shrink-0 rounded-full", TONE_DOT[tone])}
      />
      {children}
    </span>
  );
}

/**
 * Tabel data TNA. Di layar di bawah 1024px baris ditumpuk jadi daftar dua
 * kolom (label dari `data-label` tiap sel), jadi tidak perlu geser ke samping.
 */
export function DataTable({
  label,
  stack = true,
  className,
  children,
}: {
  label: string;
  stack?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 overflow-x-auto">
      <table
        aria-label={label}
        className={cn("tna-table", stack && "tna-stack", className)}
      >
        {children}
      </table>
    </div>
  );
}

/** Kerangka tabel saat memuat; bentuknya sama dengan isi yang akan datang. */
export function TableSkeleton({
  rows = 4,
  columns = 4,
}: {
  rows?: number;
  columns?: number;
}) {
  return (
    <div role="status" aria-label="Memuat data TNA">
      {Array.from({ length: rows }, (_, row) => (
        <div
          key={row}
          className="grid items-center gap-4 border-b border-border py-4"
          style={{ gridTemplateColumns: `2fr repeat(${columns - 1}, 1fr)` }}
        >
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-3/4" />
            <Skeleton className="h-3 w-2/5" />
          </div>
          {Array.from({ length: columns - 1 }, (_, col) => (
            <Skeleton key={col} className="ml-auto h-3.5 w-12" />
          ))}
        </div>
      ))}
      <span className="sr-only">Memuat data TNA…</span>
    </div>
  );
}

export function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: ReactNode;
  children: ReactNode;
}) {
  const helpId = useId();
  // Bantuan di luar <label> supaya tidak ikut menjadi nama kontrol; kontrol
  // membacanya lewat aria-describedby.
  const control =
    help && isValidElement<{ "aria-describedby"?: string }>(children)
      ? cloneElement(children, {
          "aria-describedby": [children.props["aria-describedby"], helpId]
            .filter(Boolean)
            .join(" "),
        })
      : children;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label className="flex min-w-0 flex-col gap-2 text-label font-medium text-foreground">
        {label}
        {control}
      </label>
      {help && (
        <span
          id={helpId}
          className="text-caption font-normal text-muted-foreground"
        >
          {help}
        </span>
      )}
    </div>
  );
}

export function State({
  loading,
  error,
  retry,
  skeleton,
}: {
  loading: boolean;
  error: string | null;
  retry: () => unknown;
  /** Bentuk kerangka saat memuat; tanpa ini dipakai panel memuat. */
  skeleton?: { rows?: number; columns?: number };
}) {
  if (loading)
    return skeleton ? (
      <TableSkeleton {...skeleton} />
    ) : (
      <StatePanel type="loading" title="Memuat data TNA…" />
    );
  if (error)
    return (
      <StatePanel
        type="error"
        title="Data TNA belum bisa dimuat"
        description={error}
        action={
          <Button variant="outline" className="min-h-[44px]" onClick={retry}>
            Coba lagi
          </Button>
        }
      />
    );
  return null;
}

/** Tiga angka satu periode sebagai daftar istilah. */
export function Metrics({ metrics: m }: { metrics: TnaPeriodMetrics }) {
  if (m.auditStatus === "no_audit")
    return (
      <p className="text-label text-muted-foreground">
        Belum ada audit pada periode ini. Tingkat dan sebaran belum tersedia.
      </p>
    );
  return (
    <dl className="grid grid-cols-1 gap-4 text-label sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Per 100 sesi sampel</dt>
        <dd className="mt-1 text-body font-semibold tabular-nums">
          {number(m.ratePer100)}
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Sebaran agen</dt>
        <dd className="mt-1 text-body font-semibold tabular-nums">
          {number(m.spreadPct)}%{" "}
          <span className="text-label font-normal text-muted-foreground">
            {m.affectedAgents} dari {m.auditedAgents} diaudit
          </span>
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Temuan / sesi sampel</dt>
        <dd className="mt-1 text-body font-semibold tabular-nums">
          {m.findings} / {m.sampledSessions}
        </dd>
      </div>
    </dl>
  );
}

export function MutationState({
  mutation,
  reload,
}: {
  mutation: ReturnType<typeof useTnaMutation>;
  reload: () => unknown;
}) {
  return (
    <>
      {mutation.error && (
        <StatePanel
          type="error"
          title={mutation.error}
          action={
            mutation.conflict ? (
              <Button variant="outline" onClick={reload}>
                Muat ulang
              </Button>
            ) : undefined
          }
        />
      )}
      {mutation.success && (
        <p role="status" className="text-label text-muted-foreground">
          {mutation.success}
        </p>
      )}
    </>
  );
}

/** Bilah tindakan yang menempel di bawah layar untuk form panjang. */
export function StickyBar({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t border-border bg-background px-4 py-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
        className,
      )}
    >
      {children}
    </div>
  );
}

/**
 * Pilihan yang semuanya terlihat (radio), pengganti dropdown untuk dua sampai
 * empat pilihan pendek. `segmented` menaruhnya berderet seperti tombol.
 */
export function ChoiceGroup({
  legend,
  name,
  options,
  value,
  defaultValue,
  onChange,
  segmented = false,
  help,
}: {
  legend: string;
  name: string;
  options: { value: string; label: string; description?: string }[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  segmented?: boolean;
  help?: ReactNode;
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2 text-label font-medium text-foreground">
        {legend}
      </legend>
      <div
        className={
          segmented
            ? "flex flex-wrap gap-1 rounded-[10px] border border-border p-1"
            : "space-y-1"
        }
      >
        {options.map((option) => (
          <label
            key={option.value}
            className={
              segmented
                ? "inline-flex min-h-[36px] flex-1 cursor-pointer items-center justify-center rounded-md px-3 text-label text-fg2 transition-colors duration-150 hover:text-foreground has-[:checked]:bg-foreground has-[:checked]:font-medium has-[:checked]:text-background has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-foreground any-pointer-coarse:min-h-[44px]"
                : "flex min-h-[44px] cursor-pointer items-start gap-3 py-2 text-label"
            }
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === undefined ? undefined : value === option.value}
              defaultChecked={
                defaultValue === undefined
                  ? undefined
                  : defaultValue === option.value
              }
              onChange={() => onChange?.(option.value)}
              className={
                segmented
                  ? "sr-only"
                  : "mt-0.5 size-5 shrink-0 accent-foreground"
              }
            />
            <span className="min-w-0">
              <span className="block">{option.label}</span>
              {option.description && (
                <span className="block text-caption text-muted-foreground">
                  {option.description}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      {help && <p className="text-caption text-muted-foreground">{help}</p>}
    </fieldset>
  );
}
