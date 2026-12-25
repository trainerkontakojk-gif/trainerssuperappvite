import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { SIDAK_QA_TARGET, type TnaCoachingChanges } from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { SERVICE_LABELS } from "../../lib/scoring";
import { categoryLabels, monthAbbr, scoreText } from "./agent-priority-copy";
import { State, StatusDot, type StatusTone } from "./shared";
import { periodLabel, tnaLinkClass } from "./utils";

type Left = TnaCoachingChanges["left"][number];

function leaveReason(a: Left): string {
  const now = a.category
    ? `, sekarang ${categoryLabels[a.category]}${a.mean === null ? "" : ` (rata-rata ${scoreText(a.mean)})`}`
    : "";
  switch (a.reason) {
    case "membaik":
      return `membaik${now}`;
    case "pindah_layanan":
      return `pindah layanan${now}`;
    case "tidak_diaudit":
      return "belum ada audit yang masuk untuk periode ini";
    case "resign":
      return "sudah tidak bekerja";
  }
}

function People({
  title,
  tone,
  children,
}: {
  title: string;
  tone: StatusTone;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <h3 className="font-semibold">
        <StatusDot tone={tone}>{title}</StatusDot>
      </h3>
      <ul className="mt-1 divide-y divide-border">{children}</ul>
    </div>
  );
}

function Person({
  id,
  name,
  note,
}: {
  /** Set only when the agent still has a detail page. */
  id?: string;
  name: string;
  note: string;
}) {
  return (
    <li className="py-2 text-label">
      {id ? (
        <Link
          to="/tna/agen/$id"
          params={{ id }}
          className={`${tnaLinkClass} inline-flex items-center max-sm:min-h-[44px]`}
        >
          {name}
        </Link>
      ) : (
        <span className="font-medium">{name}</span>
      )}
      <p className="text-caption text-fg2">{note}</p>
    </li>
  );
}

/** Who joined and left the coaching list since the previous closed period. */
export function CoachingChanges({ open }: { open: boolean }) {
  const response = useApi<TnaCoachingChanges | null>(
    "/tna/agents/coaching-changes",
    { reuseRecent: true },
  );
  const c = response.data;
  if (response.loading || response.error)
    return (
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 1, columns: 2 }}
      />
    );
  if (!c) return null;
  const summary =
    c.entered.length || c.left.length
      ? `${c.entered.length} masuk, ${c.left.length} keluar`
      : "tidak ada";
  return (
    <details
      open={open}
      aria-label="Perubahan daftar coaching"
      className="rounded-xl border border-border bg-surface px-4"
    >
      <summary className="min-h-[44px] cursor-pointer py-3 text-label focus-visible:outline-2 focus-visible:outline-foreground">
        <span className="font-semibold">Perubahan daftar coaching:</span>{" "}
        {summary}
      </summary>
      <div className="space-y-4 pb-4">
        <p className="text-caption text-fg2">
          {periodLabel(c.period.year, c.period.month)} dibanding{" "}
          {periodLabel(c.previous.year, c.previous.month)}. Jumlah agen
          Coaching:{" "}
          {c.history.map((m) => `${monthAbbr(m)} ${m.count}`).join(", ")}.
        </p>
        {(c.entered.length > 0 || c.left.length > 0) && (
          <div className="grid gap-6 sm:grid-cols-2">
            {c.entered.length > 0 && (
              <People title={`${c.entered.length} agen masuk`} tone="bad">
                {c.entered.map((a) => (
                  <Person
                    key={a.peserta_id}
                    id={a.peserta_id}
                    name={a.nama}
                    note={`${SERVICE_LABELS[a.service_type]} · rata-rata ${scoreText(a.mean)}, ${a.low_months} dari 3 bulan di bawah ${SIDAK_QA_TARGET}`}
                  />
                ))}
              </People>
            )}
            {c.left.length > 0 && (
              <People title={`${c.left.length} agen keluar`} tone="neutral">
                {c.left.map((a) => (
                  <Person
                    key={a.peserta_id}
                    id={a.category ? a.peserta_id : undefined}
                    name={a.nama}
                    note={`${SERVICE_LABELS[a.service_type]} · ${leaveReason(a)}`}
                  />
                ))}
              </People>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
