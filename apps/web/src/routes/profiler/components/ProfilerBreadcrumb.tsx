import { Fragment } from "react";
import { Link } from "@tanstack/react-router";

const FOCUS =
  "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

/** Satu langkah setelah folder: tautan (`search`) atau halaman sekarang. */
export interface Crumb {
  label: string;
  search?: Record<string, string | number>;
}

interface ProfilerBreadcrumbProps {
  yearLabel: string | null;
  teamName: string | null;
  /** Folder tujuan; `null` bila belum ada folder (mis. tambah tanpa folder). */
  batchName: string | null;
  /** Langkah setelah folder; yang terakhir = halaman sekarang. */
  trail: Crumb[];
}

/**
 * Lokasi KTP: `KTP / Profiler {tahun}` › tim (teks; tim bersubfolder tidak punya
 * halaman sendiri) › folder › … › halaman sekarang (`aria-current="page"`).
 */
export default function ProfilerBreadcrumb({
  yearLabel,
  teamName,
  batchName,
  trail,
}: ProfilerBreadcrumbProps) {
  return (
    <nav aria-label="Lokasi">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[0.875rem] text-fg2">
        <li>
          <Link to="/profiler" className={`hover:text-foreground ${FOCUS}`}>
            KTP / Profiler{yearLabel ? ` ${yearLabel}` : ""}
          </Link>
        </li>
        {teamName ? (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true">›</span>
            {teamName}
          </li>
        ) : null}
        {batchName ? (
          <li className="flex items-center gap-1.5">
            <span aria-hidden="true">›</span>
            <Link
              to="/profiler"
              search={{ batch: batchName }}
              className={`hover:text-foreground ${FOCUS}`}
            >
              {batchName}
            </Link>
          </li>
        ) : null}
        {trail.map((crumb, index) => (
          <Fragment key={`${index}-${crumb.label}`}>
            <li className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden="true">›</span>
              {index === trail.length - 1 ? (
                <span
                  aria-current="page"
                  className="truncate font-medium text-foreground"
                >
                  {crumb.label}
                </span>
              ) : (
                <Link
                  to="/profiler"
                  search={crumb.search}
                  className={`truncate hover:text-foreground ${FOCUS}`}
                >
                  {crumb.label}
                </Link>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}
