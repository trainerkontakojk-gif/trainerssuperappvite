import { useEffect, useMemo, useState } from "react";
import { Lock, Plus, Trash2 } from "lucide-react";
import type { QAPeriod, QAPeriodUsage } from "@trainers/types";
import { getSidakCalendarMonth, getSidakOpenPeriod } from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { sidakClient, unwrapResponse } from "../../lib/api";
import { notify } from "../../lib/toast";
import StatePanel from "@/components/ui/state-panel";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { MONTHS, periodLabel } from "../../components/sidak/sidak-input.constants";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SidakPageHeader } from "../../components/sidak/SidakPageHeader";

// Kasus "sudah punya temuan" datang dari backend dalam bahasa Indonesia; cadangan
// ini untuk kegagalan lain (jaringan, error mentah) sehingga tidak menebak penyebab.
const DELETE_FALLBACK = "Periode gagal dihapus. Coba lagi.";

/** Pesan backend dipakai hanya bila sudah berbahasa Indonesia. */
function deleteErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /\b(periode|temuan|dihapus|gagal|tidak|sudah)\b/i.test(message)
    ? message
    : DELETE_FALLBACK;
}

/**
 * Pemakaian satu periode, atau `null` bila hitungan belum/gagal dimuat.
 * `blocked` mengikuti penolakan di backend (`deletePeriod`).
 */
function usageText(usage: QAPeriodUsage | undefined): {
  label: string;
  temuan: number;
  blocked: boolean;
} | null {
  if (!usage) return null;
  if (usage.temuan_count > 0) {
    return {
      label: `${usage.temuan_count.toLocaleString("id-ID")} temuan`,
      temuan: usage.temuan_count,
      blocked: true,
    };
  }
  if (usage.rule_version_count > 0) {
    return { label: "Dipakai versi parameter", temuan: 0, blocked: true };
  }
  return { label: "Tanpa temuan", temuan: 0, blocked: false };
}

/** Id kontrol utama satu bulan, untuk mengembalikan fokus setelah tambah/hapus. */
const tileId = (year: number, month: number) => `periode-${year}-${month}`;

const tileFocus =
  "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export default function SidakPeriodsPage() {
  const {
    data: periods,
    loading,
    error,
    refetch,
  } = useApi<QAPeriod[]>("/sidak/periods", { reuseRecent: true });
  // Pemakaian dimuat terpisah: periode tetap tampil bila hitungan gagal,
  // dan penghapusan tetap dicek backend saat dikonfirmasi.
  const {
    data: usageRows,
    error: usageError,
    refetch: refetchUsage,
  } = useApi<QAPeriodUsage[]>("/sidak/periods/usage", {
    reuseRecent: true,
  });
  const usageById = useMemo(
    () => new Map((usageRows ?? []).map((row) => [row.period_id, row])),
    [usageRows],
  );
  const currentYear = getSidakCalendarMonth().year;
  // Tanda "berjalan" mengikuti periode QA berjalan: Januari tahun depan mulai
  // 16 Desember.
  const openPeriod = getSidakOpenPeriod();
  // Bulan yang sedang disimpan ("tahun-bulan"); satu tambah dalam satu waktu.
  const [addingKey, setAddingKey] = useState<string | null>(null);
  // Tahun tanpa periode yang dibuka pengguna; hanya tampilan, belum menulis apa pun.
  const [openedYears, setOpenedYears] = useState<number[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<QAPeriod | null>(null);
  const [deleting, setDeleting] = useState(false);
  // Kontrol bulan yang menerima fokus setelah data dimuat ulang: tombol yang
  // diklik berganti wujud (Tambah ↔ kartu) sehingga fokus lama hilang.
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusId) return;
    const el = document.getElementById(focusId);
    if (el) {
      el.focus();
      setFocusId(null);
    }
  }, [focusId, periods, usageRows]);

  const byKey = useMemo(
    () => new Map((periods ?? []).map((p) => [`${p.year}-${p.month}`, p])),
    [periods],
  );

  const shownYears = useMemo(() => {
    const years = new Set<number>([currentYear, ...openedYears]);
    for (const p of periods ?? []) years.add(p.year);
    return [...years].sort((a, b) => b - a);
  }, [periods, openedYears, currentYear]);

  // Rentang sama dengan form lama: tahun terlama di data − 1 (minimal tahun
  // lalu) s.d. tahun depan; yang sudah tampil tidak ditawarkan lagi.
  const openableYears = useMemo(() => {
    const oldest = Math.min(...(periods ?? []).map((p) => p.year), currentYear);
    const first = Math.min(oldest - 1, currentYear - 1);
    const items: { value: string; label: string }[] = [];
    for (let y = currentYear + 1; y >= first; y -= 1) {
      if (!shownYears.includes(y)) {
        items.push({ value: String(y), label: String(y) });
      }
    }
    return items;
  }, [periods, shownYears, currentYear]);

  const handleAdd = async (month: number, year: number) => {
    if (addingKey) return;
    const label = periodLabel({ month, year });
    setAddingKey(`${year}-${month}`);
    try {
      await unwrapResponse(
        await sidakClient.periods.$post({ json: { month, year } }),
      );
      notify.success(`Periode ${label} ditambahkan.`);
      await Promise.all([refetch(), refetchUsage()]);
      setFocusId(tileId(year, month));
    } catch {
      notify.error("Periode gagal ditambahkan. Coba lagi.");
    } finally {
      setAddingKey(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await unwrapResponse(
        await sidakClient.periods[":id"].$delete({ param: { id: target.id } }),
      );
      notify.success(`Periode ${periodLabel(target)} dihapus.`);
      setDeleteTarget(null);
      await Promise.all([refetch(), refetchUsage()]);
      setFocusId(tileId(target.year, target.month));
    } catch (e) {
      notify.error(deleteErrorMessage(e));
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  const showSkeleton = loading && !periods;
  const showError = !periods && !loading && error;
  const usageKnown = Boolean(usageRows) && !usageError;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto px-4 pb-8 pt-6 md:px-8">
        <div className="max-w-[1400px] space-y-8">
          <SidakPageHeader
            title="Periode QA"
            eyebrow="SIDAK · Audit"
            description="Bulan audit yang dipakai Input temuan, Parameter QA, dan semua analitik. Klik bulan yang masih kosong untuk menambahkannya."
            actions={
              periods && openableYears.length > 0 ? (
                <Select
                  items={openableYears}
                  value={null}
                  onValueChange={(value) => {
                    if (value !== null) {
                      setOpenedYears((ys) => [...ys, Number(value)]);
                    }
                  }}
                >
                  <SelectTrigger
                    aria-label="Buka tahun"
                    className="!h-[44px] min-w-[10rem] bg-background px-3 text-label"
                  >
                    <SelectValue placeholder="Buka tahun" />
                  </SelectTrigger>
                  <SelectContent align="end">
                    {openableYears.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null
            }
          />

          {showSkeleton && (
            <div className="space-y-3" aria-busy="true" aria-label="Memuat periode">
              <Skeleton className="h-7 w-20" />
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 12 }, (_, i) => (
                  <Skeleton key={i} className="h-[104px] w-full rounded-lg" />
                ))}
              </div>
            </div>
          )}

          {showError && (
            <StatePanel
              type="error"
              title="Periode gagal dimuat"
              description="Daftar periode tidak dapat dimuat. Periksa koneksi lalu coba lagi."
              action={
                <Button
                  type="button"
                  variant="outline"
                  className="h-[44px] px-4"
                  onClick={() => void refetch()}
                >
                  Coba lagi
                </Button>
              }
            />
          )}

          {periods && periods.length === 0 && (
            <StatePanel
              type="empty"
              compact
              title="Belum ada periode"
              description="Klik salah satu bulan di bawah untuk menambahkan periode pertama."
            />
          )}

          {periods && (
            <div className="space-y-8">
              {shownYears.map((year) => {
                const rows = MONTHS.map((_, i) => byKey.get(`${year}-${i + 1}`));
                const created = rows.filter(Boolean) as QAPeriod[];
                const usages = created.map((p) => usageText(usageById.get(p.id)));
                const total = usages.reduce((sum, u) => sum + (u?.temuan ?? 0), 0);
                const max = Math.max(0, ...usages.map((u) => u?.temuan ?? 0));
                const summary = usageKnown
                  ? `${created.length} dari 12 bulan dibuat · ${total.toLocaleString("id-ID")} temuan`
                  : `${created.length} dari 12 bulan dibuat`;
                return (
                  <section
                    key={year}
                    aria-labelledby={`periode-tahun-${year}`}
                    className="@container space-y-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-2">
                      <h2
                        id={`periode-tahun-${year}`}
                        className="font-outfit text-xl font-bold tracking-tight text-foreground"
                      >
                        {year}
                      </h2>
                      <p className="text-caption tabular-nums text-fg2">{summary}</p>
                    </div>
                    <ul
                      aria-label={`Periode ${year}`}
                      className="grid grid-cols-2 gap-2 @min-[400px]:grid-cols-3 @min-[560px]:grid-cols-4 @min-[840px]:grid-cols-6"
                    >
                      {rows.map((period, i) => {
                        const month = i + 1;
                        const label = periodLabel({ month, year });
                        const isCurrent = year === openPeriod.year && month === openPeriod.month;
                        const marker = isCurrent ? (
                          <span className="inline-flex shrink-0 items-center gap-1.5 text-caption font-medium text-fg2">
                            <span
                              aria-hidden="true"
                              className="size-1.5 rounded-full bg-module-sidak"
                            />
                            Bulan ini
                          </span>
                        ) : null;

                        if (!period) {
                          const key = `${year}-${month}`;
                          return (
                            <li key={month} className="min-w-0">
                              <button
                                type="button"
                                id={tileId(year, month)}
                                aria-label={`Tambah ${label}`}
                                disabled={addingKey !== null}
                                onClick={() => void handleAdd(month, year)}
                                className={`flex h-[88px] w-full flex-col @min-[560px]:h-[104px] justify-between rounded-lg border border-dashed border-fg3/50 px-3 py-3 text-left text-fg2 motion-safe:transition-colors hover:border-fg2 hover:bg-surface-elevated hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60 ${tileFocus}`}
                              >
                                <span className="flex items-center justify-between gap-2">
                                  <span className="truncate text-label font-medium">
                                    {MONTHS[i]}
                                  </span>
                                  {marker}
                                </span>
                                <span className="inline-flex items-center gap-1.5 text-caption font-medium">
                                  <Plus aria-hidden="true" className="size-3.5" />
                                  {addingKey === key ? "Menyimpan…" : "Tambah"}
                                </span>
                              </button>
                            </li>
                          );
                        }

                        const usage = usageText(usageById.get(period.id));
                        // Hitungan gagal dimuat: semua bisa dicoba dihapus, backend yang memutuskan.
                        const deletable = usage ? !usage.blocked : Boolean(usageError);
                        const pct =
                          usage && max > 0
                            ? Math.max(usage.temuan > 0 ? 3 : 0, Math.round((usage.temuan / max) * 100))
                            : 0;
                        return (
                          <li
                            key={month}
                            id={deletable ? undefined : tileId(year, month)}
                            tabIndex={deletable ? undefined : -1}
                            className={`flex h-[88px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50 min-w-0 flex-col @min-[560px]:h-[104px] justify-between rounded-lg border bg-surface-elevated pb-3 ${isCurrent ? "border-fg3" : "border-border"}`}
                          >
                            <div className="flex min-h-[44px] items-center gap-2 pl-3">
                              <span className="min-w-0 flex-1 truncate text-label font-semibold text-foreground">
                                {MONTHS[i]}
                              </span>
                              {marker}
                              {deletable ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  className="h-[44px] w-[44px] shrink-0 text-fg2 hover:bg-destructive/10 hover:text-destructive-text"
                                  id={tileId(year, month)}
                                  aria-label={`Hapus ${label}`}
                                  onClick={() => setDeleteTarget(period)}
                                >
                                  <Trash2 aria-hidden="true" />
                                </Button>
                              ) : (
                                <span className="w-3 shrink-0" aria-hidden="true" />
                              )}
                            </div>
                            <div className="space-y-2 px-3">
                              <p className="truncate text-caption text-fg2">
                                {usage ? (
                                  usage.temuan > 0 ? (
                                    <>
                                      <span className="font-mono text-body font-medium text-foreground tabular-nums">
                                        {usage.temuan.toLocaleString("id-ID")}
                                      </span>{" "}
                                      temuan
                                    </>
                                  ) : (
                                    usage.label
                                  )
                                ) : usageError ? (
                                  "Jumlah temuan tidak tersedia"
                                ) : (
                                  "Memuat jumlah temuan…"
                                )}
                              </p>
                              <div
                                aria-hidden="true"
                                className="h-1 overflow-hidden rounded-full bg-surface-sunken"
                              >
                                <div
                                  className="h-full rounded-full bg-fg2"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
              <p className="flex items-start gap-2 text-caption text-fg2">
                <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                {usageError
                  ? "Jumlah temuan per periode gagal dimuat. Penghapusan tetap dicek saat dikonfirmasi."
                  : "Bulan tanpa tombol hapus sudah punya temuan atau dipakai versi parameter."}
              </p>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Hapus periode?"
        description={
          deleteTarget
            ? `Periode ${periodLabel(deleteTarget)} akan dihapus dan tidak dapat dibatalkan. Periode yang sudah punya data temuan tidak dapat dihapus.`
            : ""
        }
        confirmLabel="Hapus"
        busy={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
