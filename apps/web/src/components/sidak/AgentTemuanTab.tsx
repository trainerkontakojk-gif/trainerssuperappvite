import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";

import { SIDAK_TIME_SOURCE } from "@trainers/types";
import { timeDraft } from "../../lib/sidak-temuan-time";
import type { TemuanDisplayItem as TemuanItem } from "../../hooks/useAgentDetail";
import { SidakStatusText } from "./SidakStatusText";
import { SidakTemuanTimeValue } from "./SidakTemuanTimeField";

/** Nama waktu (mis. "durasi panggilan") yang kosong di SEMUA temuan tiket. */
function sharedMissingTime(items: TemuanItem[]): string | null {
  const first = items[0];
  if (!first) return null;
  const source = SIDAK_TIME_SOURCE[first.service_type];
  if (source.kind === "none") return null;
  return items.every(
    (item) =>
      item.service_type === first.service_type &&
      !timeDraft(item.service_type, item),
  )
    ? source.label.toLowerCase()
    : null;
}

export interface PhantomSessionItem {
  id: string;
  month: number;
  year: number;
  no_tiket: string | null;
  parameterCount: number;
  score: number;
}

interface Props {
  items: TemuanItem[];
  phantomSessions?: PhantomSessionItem[];
  loading?: boolean;
  deletingId?: string | null;
  canEdit?: boolean;
  onEdit: (item: TemuanItem) => void;
  onDelete: (item: TemuanItem) => void;
  /** Permintaan membuka satu tiket (dari ringkasan). `nonce` baru = permintaan baru. */
  focusRequest?: TemuanFocusRequest | null;
  /** Daftar sedang disaring Bulan/Cari; kosong berarti tidak ada yang cocok. */
  filtered?: boolean;
}

export interface TemuanFocusRequest {
  month: number;
  year: number;
  /** Kunci tiket: nomor tiket huruf besar, atau `audit-<id>` untuk audit tanpa tiket. */
  ticketKey: string;
  nonce: number;
}

const MONTHS_FULL = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export default function AgentTemuanTab({
  items,
  phantomSessions = [],
  loading = false,
  deletingId,
  canEdit = false,
  onEdit,
  onDelete,
  focusRequest = null,
  filtered = false,
}: Props) {
  const [openMonths, setOpenMonths] = useState<Set<string>>(new Set());
  const [appliedNonce, setAppliedNonce] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  // Buka bulan tiket yang diminta saat render (bukan di effect) supaya grup
  // tiketnya sudah ada di DOM ketika effect scroll di bawah berjalan.
  if (focusRequest && focusRequest.nonce !== appliedNonce) {
    setAppliedNonce(focusRequest.nonce);
    const key = focusRequest.month + "-" + focusRequest.year;
    if (!openMonths.has(key)) setOpenMonths(new Set(openMonths).add(key));
  }

  useEffect(() => {
    if (!focusRequest || focusRequest.nonce !== appliedNonce) return;
    const monthKey = focusRequest.month + "-" + focusRequest.year;
    const target = Array.from(
      rootRef.current?.querySelectorAll<HTMLElement>("[data-ticket-key]") ?? [],
    ).find(
      (el) =>
        el.dataset.ticketKey === focusRequest.ticketKey &&
        el.dataset.monthKey === monthKey,
    );
    if (!target) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" });
    target.focus({ preventScroll: true });
  }, [focusRequest, appliedNonce]);

  if (items.length === 0 && phantomSessions.length === 0) {
    if (loading) {
      return (
        <div
          role="status"
          aria-label="Memuat temuan"
          className="flex flex-col gap-3 border-t border-border py-4"
        >
          <Skeleton className="h-5 w-40 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-full max-w-md motion-reduce:animate-none" />
        </div>
      );
    }

    return (
      <Empty className="border-0 border-t border-border p-8 sm:p-12">
          <EmptyHeader>
            <EmptyTitle className="text-h3 font-bold">
              {filtered ? "Tidak ada temuan yang cocok" : "Belum ada temuan"}
            </EmptyTitle>
            <EmptyDescription>
              {filtered
                ? "Ganti bulan atau kata pencarian."
                : "Belum ada temuan untuk layanan atau tahun yang dipilih."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
    );
  }

  const grouped = items.reduce<Record<string, TemuanItem[]>>((acc, item) => {
    const key = item.month + "-" + item.year;
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});
  const groupedPhantoms = phantomSessions.reduce<
    Record<string, PhantomSessionItem[]>
  >((acc, session) => {
    const key = session.month + "-" + session.year;
    if (!acc[key]) acc[key] = [];
    acc[key].push(session);
    return acc;
  }, {});

  const sortedKeys = Array.from(
    new Set([...Object.keys(grouped), ...Object.keys(groupedPhantoms)]),
  ).sort((a, b) => {
    const [monthA, yearA] = a.split("-").map(Number);
    const [monthB, yearB] = b.split("-").map(Number);
    return yearB - yearA || monthB - monthA;
  });

  const toggleMonth = (key: string, open?: boolean) => {
    setOpenMonths((current) => {
      const next = new Set(current);
      const shouldOpen = open ?? !next.has(key);
      if (shouldOpen) next.add(key);
      else next.delete(key);
      return next;
    });
  };

  return (
    <div ref={rootRef} className="flex flex-col border-t border-border" aria-busy={loading}>
        {loading ? (
          <p role="status" className="py-2 text-label text-muted-foreground">
            Memuat pembaruan temuan…
          </p>
        ) : null}
        {sortedKeys.map((key) => {
          const [month, year] = key.split("-").map(Number);
          const monthItems = grouped[key] ?? [];
          const monthPhantoms = groupedPhantoms[key] ?? [];
          const isOpen = openMonths.has(key);
          const panelId = "temuan-month-panel-" + key;
          const headingId = "temuan-month-heading-" + key;
          const tickets: Record<string, { label: string; items: TemuanItem[] }> = {};

          monthItems.forEach((item) => {
            const rawTicket = (item.no_tiket ?? "").trim();
            const ticketKey = rawTicket ? rawTicket.toUpperCase() : "audit-" + item.id;
            if (!tickets[ticketKey]) {
              tickets[ticketKey] = {
                label: rawTicket ? rawTicket.toUpperCase() : "AUDIT INTERNAL",
                items: [],
              };
            }
            tickets[ticketKey].items.push(item);
          });

          const monthLabel = MONTHS_FULL[month - 1] + " " + year;

          return (
            <Collapsible
              key={key}
              open={isOpen}
              onOpenChange={(open) => toggleMonth(key, open)}
              className="border-b border-border"
            >
              <section aria-labelledby={headingId}>
                <h3>
                  <CollapsibleTrigger
                    render={
                      <Button
                        id={headingId}
                        variant="ghost"
                        size="lg"
                        className="h-auto min-h-[44px] w-full justify-between rounded-none px-0 py-3.5 text-left hover:bg-transparent"
                        aria-controls={panelId}
                      />
                    }
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="min-w-0">
                        <span className="block break-words font-display text-h3 font-bold tracking-tight text-foreground">
                          {monthLabel}
                        </span>
                        <span className="mt-0.5 block text-label font-normal text-muted-foreground">
                          {monthItems.length} temuan · {Object.keys(tickets).length}{" "}
                          tiket
                          {monthPhantoms.length > 0 ? (
                            <>
                              {" · "}
                              {monthPhantoms.length} sesi tanpa temuan
                            </>
                          ) : null}
                        </span>
                      </span>
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 text-fg2 transition-transform duration-200 ease-out motion-reduce:transition-none",
                        isOpen && "rotate-180",
                      )}
                    />
                  </CollapsibleTrigger>
                </h3>

                <CollapsibleContent
                  id={panelId}
                  className="flex flex-col gap-6 pb-5"
                >
                  {Object.entries(tickets).map(([ticketKey, ticket]) => {
                    const missingTime = sharedMissingTime(ticket.items);
                    return (
                    <section
                      key={ticketKey}
                      data-ticket-key={ticketKey}
                      data-month-key={key}
                      tabIndex={-1}
                      aria-label={"Tiket " + ticket.label}
                      className="flex scroll-mt-6 flex-col gap-4 rounded-lg outline-none focus:ring-2 focus:ring-primary/60 focus:ring-offset-4 focus:ring-offset-surface"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2">
                        <div className="min-w-0">
                          <h4 className="break-words font-mono text-label font-medium text-foreground">
                            {ticket.label}
                          </h4>
                        </div>
                        <span className="text-caption text-muted-foreground">
                          {ticket.items.length} temuan
                          {missingTime ? ` · ${missingTime} belum diisi` : ""}
                        </span>
                      </div>

                      <div className="flex flex-col gap-6">
                        {ticket.items.map((item) => {
                          const isCritical = item.category === "critical";
                          return (
                            <article key={item.id} className="flex min-w-0 items-start gap-4">
                              <div className="flex w-12 shrink-0 flex-col items-center gap-1 pt-1">
                                <span className="text-h3 font-semibold leading-none tabular-nums text-foreground">
                                  {item.nilai}
                                </span>
                                <span className="text-caption text-muted-foreground">
                                  dari 3
                                </span>
                              </div>

                              <div className="flex min-w-0 flex-1 flex-col gap-2">
                                <div className="flex min-w-0 items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <SidakStatusText
                                      tone={isCritical ? "bad" : "neutral"}
                                      className="text-caption"
                                    >
                                      {isCritical ? "Kritikal" : "Non-kritikal"}
                                    </SidakStatusText>
                                    <h5 className="mt-1 break-words font-display text-body font-bold leading-snug text-foreground">
                                      {item.indicatorName}
                                    </h5>
                                  </div>

                                  {canEdit ? (
                                    <div className="flex shrink-0 gap-1">
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-lg"
                                        aria-label={"Edit temuan " + item.indicatorName}
                                        title="Edit temuan"
                                        onClick={() => onEdit(item)}
                                        className="min-h-[44px] min-w-[44px] text-info hover:bg-info/10 hover:text-info dark:hover:bg-info/10"
                                      >
                                        <Pencil className="size-4" aria-hidden="true" />
                                      </Button>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="icon-lg"
                                        aria-label={"Hapus temuan " + item.indicatorName}
                                        title="Hapus temuan"
                                        onClick={() => onDelete(item)}
                                        disabled={deletingId === item.id}
                                        className="min-h-[44px] min-w-[44px] text-destructive-text hover:bg-destructive/10 hover:text-destructive-text dark:hover:bg-destructive/10"
                                      >
                                        {deletingId === item.id ? (
                                          <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                                        ) : (
                                          <Trash2 className="size-4" aria-hidden="true" />
                                        )}
                                      </Button>
                                    </div>
                                  ) : null}
                                </div>

                                {missingTime ? null : (
                                  <div className="text-caption text-muted-foreground empty:hidden">
                                    <SidakTemuanTimeValue service={item.service_type} time={item} />
                                  </div>
                                )}
                                <div className="grid min-w-0 grid-cols-1 gap-2 md:grid-cols-2 md:gap-4">
                                  <div className="flex min-w-0 flex-col gap-0.5">
                                    <span className="text-caption font-medium text-muted-foreground">
                                      Ketidaksesuaian
                                    </span>
                                    <p className="break-words text-label leading-relaxed text-fg2">
                                      {item.ketidaksesuaian || "—"}
                                    </p>
                                  </div>
                                  <div className="flex min-w-0 flex-col gap-0.5">
                                    <span className="text-caption font-medium text-muted-foreground">
                                      Sebaiknya
                                    </span>
                                    <p className="break-words text-label font-medium leading-relaxed text-foreground">
                                      {item.sebaiknya || "—"}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    </section>
                    );
                  })}
                  {monthPhantoms.map((session, sessionIndex) => (
                    <section
                      key={session.id}
                      aria-label="Sesi tanpa temuan"
                      className="border-b border-border pb-3 last:border-0"
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-3">
                        <div>
                          <SidakStatusText tone="ok" className="text-caption">
                            Sesi tanpa temuan
                          </SidakStatusText>
                          <p className="mt-0.5 text-label font-semibold text-foreground">
                            Audit #{sessionIndex + 1}
                          </p>
                        </div>
                        <span className="text-caption tabular-nums text-fg2">
                          Skor audit {session.score}
                        </span>
                      </div>
                      <p className="mt-1 text-label text-fg2">
                        Tidak ada ketidaksesuaian pada {session.parameterCount}{" "}
                        parameter yang dinilai.
                      </p>
                    </section>
                  ))}
                </CollapsibleContent>
              </section>
            </Collapsible>
          );
        })}
    </div>
  );
}
