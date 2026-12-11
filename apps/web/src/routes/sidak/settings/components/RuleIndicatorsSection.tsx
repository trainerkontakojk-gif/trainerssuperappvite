import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { Category, QARuleIndicator, RuleVersion } from "@trainers/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CAT_DOT, CAT_LABEL } from "../constants";
import {
  computeScoreShares,
  formatPercent,
  type RuleIndicatorChange,
  type RuleVersionDiff,
} from "../utils";

interface RuleIndicatorsSectionProps {
  version: RuleVersion;
  indicators: QARuleIndicator[];
  loading: boolean;
  isDraft: boolean;
  /** Perbandingan draft dengan versi berlaku; null di luar draft. */
  comparison: { baseNumber: number; diff: RuleVersionDiff } | null;
  /** Versi berlaku yang dapat dijadikan dasar revisi saat draft masih kosong. */
  publishedForRevision: RuleVersion | null;
  onAdd: () => void;
  onEdit: (indicator: QARuleIndicator) => void;
  onDelete: (indicator: QARuleIndicator) => void;
  /** Simpan bobot baru (persen 0-100) yang diketik di tabel. Gagal = lempar galat. */
  onBobotCommit: (indicator: QARuleIndicator, percent: number) => Promise<void>;
  onCreateRevision: (sourceId: string) => void;
}

const CHANGE_FIELD_LABEL: Record<RuleIndicatorChange["fields"][number], string> = {
  name: "Nama",
  bobot: "Bobot",
  category: "Kategori",
  has_na: "N/A",
  threshold: "Ambang",
};

const SUM_LABEL: Record<Category, string> = {
  non_critical: "Non-critical",
  critical: "Critical",
  none: "semua parameter",
};

const bobotPercent = (bobot: number) => Math.round(bobot * 100);

/* Di bawah ±588px lebar tabel (container `2xl`), tiap baris parameter menjadi
   dua baris: nama + tanda (+ aksi di draft) di atas, bobot + porsi skor di bawah. */
const rowGrid =
  "@max-2xl:grid @max-2xl:grid-cols-[auto_minmax(0,1fr)_auto] @max-2xl:items-center @max-2xl:gap-x-3 @max-2xl:gap-y-1.5 @max-2xl:border-b @max-2xl:border-border @max-2xl:py-2.5";
const cell = "border-b border-border px-2 py-2 align-middle @max-2xl:border-0 @max-2xl:p-0";
const blockRow = "@max-2xl:block";
const blockCell = "@max-2xl:block";

function changeNote(change: RuleIndicatorChange | undefined): string | null {
  if (!change) return null;
  const parts: string[] = [];
  if (change.fields.includes("bobot")) {
    parts.push(
      `Bobot ${bobotPercent(change.before.bobot)}% → ${bobotPercent(change.after.bobot)}%`,
    );
  }
  const others = change.fields.filter((field) => field !== "bobot");
  if (others.length > 0) {
    parts.push(`Diubah: ${others.map((field) => CHANGE_FIELD_LABEL[field]).join(", ")}`);
  }
  return parts.join(" · ");
}

/** Bobot yang diketik langsung di tabel; disimpan sekali saat Enter atau keluar kolom. */
function BobotInput({
  indicator,
  onCommit,
}: {
  indicator: QARuleIndicator;
  onCommit: (indicator: QARuleIndicator, percent: number) => Promise<void>;
}) {
  const server = bobotPercent(indicator.bobot);
  const [text, setText] = useState(String(server));
  const submitted = useRef<number | null>(null);

  useEffect(() => {
    setText(String(server));
    submitted.current = null;
  }, [server]);

  const commit = () => {
    const parsed = Number.parseFloat(text);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      setText(String(server));
      return;
    }
    if (parsed === server || parsed === submitted.current) return;
    submitted.current = parsed;
    onCommit(indicator, parsed).catch(() => {
      submitted.current = null;
      setText(String(server));
    });
  };

  return (
    <span className="inline-flex items-center gap-1.5">
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        max={100}
        aria-label={`Bobot ${indicator.name} dalam kategori, persen`}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
        }}
        className="!h-[44px] w-[4.5rem] text-right text-[16px] tabular-nums md:text-body"
      />
      <span className="text-label text-muted-foreground">%</span>
    </span>
  );
}

function ShareCell({
  share,
  max,
  category,
}: {
  share: number;
  max: number;
  category: Category;
}) {
  return (
    <span className="flex items-center justify-end gap-2 @max-2xl:justify-start">
      <span aria-hidden="true" className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-muted">
        <span
          className={cn(
            "block h-full rounded-full transition-[width] duration-150 ease-out motion-reduce:transition-none",
            CAT_DOT[category],
          )}
          style={{ width: `${max > 0 ? Math.min(100, (share / max) * 100) : 0}%` }}
        />
      </span>
      <span className="text-body whitespace-nowrap text-foreground tabular-nums">
        <span className="hidden text-muted-foreground @max-2xl:inline">Porsi skor </span>
        {formatPercent(share)}
      </span>
    </span>
  );
}

export function RuleIndicatorsSection({
  version,
  indicators,
  loading,
  isDraft,
  comparison,
  publishedForRevision,
  onAdd,
  onEdit,
  onDelete,
  onBobotCommit,
  onCreateRevision,
}: RuleIndicatorsSectionProps) {
  const isSlik = version.service_type === "slik";
  const { groups, shareById } = computeScoreShares(version, indicators);
  const maxShare = Math.max(0, ...Array.from(shareById.values()));
  const addedIds = new Set(comparison?.diff.added.map((item) => item.id));
  const changeById = new Map(
    comparison?.diff.changed.map((change) => [change.after.id, change]),
  );
  const removed = comparison?.diff.removed ?? [];
  const columns = isDraft ? 6 : 5;

  const parentCount = new Set(
    indicators.map((item) => item.parameter_group || item.name),
  ).size;

  return (
    <section aria-labelledby="parameter-heading" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3
            id="parameter-heading"
            className="font-display text-h3 font-bold tracking-tight text-foreground"
          >
            Parameter{loading ? "" : ` (${indicators.length})`}
          </h3>
          <p className="max-w-prose text-label text-fg2">
            {isSlik && indicators.length > 0 &&
              `${parentCount} parameter · ${indicators.length} item penilaian. `}
            {version.scoring_mode === "weighted"
              ? "Bobot dihitung di dalam kategorinya. Porsi skor = bagian parameter dari skor akhir 100."
              : "Porsi skor = bagian parameter dari skor akhir 100."}
          </p>
        </div>
        {isDraft && (
          <Button type="button" className="h-[44px] px-4" onClick={onAdd}>
            <Plus aria-hidden="true" />
            Tambah parameter
          </Button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2" aria-busy="true">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-[48px] w-full" />
          ))}
        </div>
      ) : indicators.length === 0 ? (
        <div className="space-y-3 border-t border-border py-6">
          <p className="text-body text-fg2">Belum ada parameter di versi ini.</p>
          {publishedForRevision && (
            <Button
              type="button"
              variant="outline"
              className="h-[44px] px-4"
              onClick={() => onCreateRevision(publishedForRevision.id)}
            >
              Buat revisi dari versi berlaku
            </Button>
          )}
        </div>
      ) : (
        <div className="@container">
          <table
            aria-labelledby="parameter-heading"
            className="w-full border-collapse text-body @max-2xl:block"
          >
            <thead className="@max-2xl:hidden">
              <tr className="text-left text-caption font-medium text-muted-foreground">
                <th scope="col" className="border-b border-border px-2 py-2 font-medium">
                  Parameter
                </th>
                <th scope="col" className="w-28 border-b border-border px-2 py-2 text-right font-medium">
                  Bobot
                </th>
                <th scope="col" className="w-40 border-b border-border px-2 py-2 text-right font-medium">
                  Porsi skor
                </th>
                <th scope="col" className="w-20 border-b border-border py-2 pr-2 pl-5 font-medium">
                  N/A
                </th>
                <th scope="col" className="w-20 border-b border-border px-2 py-2 font-medium">
                  Ambang
                </th>
                {isDraft && (
                  <th scope="col" className="w-28 border-b border-border px-2 py-2">
                    <span className="sr-only">Aksi</span>
                  </th>
                )}
              </tr>
            </thead>
            {groups.map((group) => {
              const groupRemoved = removed.filter(
                (item) => group.key === "none" || item.category === group.key,
              );
              const sumPercent = Math.round(group.bobotTotal * 1000) / 10;
              const sumOk = Math.abs(group.bobotTotal - 1) < 0.0005;
              let lastParent: string | null = null;
              return (
                <tbody key={group.key} className="@max-2xl:block">
                  {version.scoring_mode === "weighted" && (
                    <tr className={blockRow}>
                      <th
                        scope="colgroup"
                        colSpan={columns}
                        className={cn(
                          "border-b border-foreground px-2 pt-5 pb-2 text-left",
                          blockCell,
                        )}
                      >
                        <span className="inline-flex flex-wrap items-baseline gap-x-2">
                          <span className="inline-flex items-center gap-2 font-display text-h3 font-bold tracking-tight text-foreground">
                            <span
                              aria-hidden="true"
                              className={cn("size-2 rounded-full", CAT_DOT[group.key])}
                            />
                            {CAT_LABEL[group.key]}
                          </span>
                          <span className="text-label font-normal text-muted-foreground tabular-nums">
                            {formatPercent(group.weight * 100)} dari skor akhir
                          </span>
                        </span>
                      </th>
                    </tr>
                  )}
                  {group.items.map((item) => {
                    const parent = item.parameter_group || null;
                    const showParent = parent !== null && parent !== lastParent;
                    lastParent = parent;
                    const note = addedIds.has(item.id)
                      ? { text: "Baru di versi ini", className: "text-success" }
                      : changeById.has(item.id)
                        ? { text: changeNote(changeById.get(item.id)), className: "text-warning" }
                        : null;
                    const mobileMeta = [
                      item.has_na ? "N/A boleh" : null,
                      item.threshold != null ? `Ambang ${item.threshold}` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return [
                      showParent ? (
                        <tr key={`grp-${item.id}`} className={blockRow}>
                          <td
                            colSpan={columns}
                            className={cn(
                              "px-2 pt-3 pb-1 text-label font-medium text-muted-foreground",
                              blockCell,
                            )}
                          >
                            {parent}
                          </td>
                        </tr>
                      ) : null,
                      <tr key={item.id} className={cn("hover:bg-muted/50", rowGrid)}>
                        <td
                          className={cn(
                            cell,
                            isDraft ? "@max-2xl:col-span-2" : "@max-2xl:col-span-3",
                          )}
                        >
                          <span className="block font-medium break-words text-foreground">
                            {item.name}
                          </span>
                          {note?.text && (
                            <span className={cn("block text-caption", note.className)}>
                              {note.text}
                            </span>
                          )}
                          {version.scoring_mode === "flat" && (
                            <span className="block text-caption text-muted-foreground">
                              {CAT_LABEL[item.category]}
                            </span>
                          )}
                          {mobileMeta && (
                            <span className="hidden text-caption text-muted-foreground @max-2xl:block">
                              {mobileMeta}
                            </span>
                          )}
                        </td>
                        <td className={cn(cell, "text-right @max-2xl:text-left")}>
                          {isDraft ? (
                            <BobotInput indicator={item} onCommit={onBobotCommit} />
                          ) : (
                            <span className="tabular-nums">{bobotPercent(item.bobot)}%</span>
                          )}
                        </td>
                        <td className={cn(cell, "text-right @max-2xl:col-span-2")}>
                          <ShareCell
                            share={shareById.get(item.id) ?? 0}
                            max={maxShare}
                            category={item.category}
                          />
                        </td>
                        <td className={cn(cell, "pl-5 @max-2xl:hidden")}>
                          {item.has_na ? (
                            "Boleh"
                          ) : (
                            <span className="text-muted-foreground">Tidak</span>
                          )}
                        </td>
                        <td className={cn(cell, "tabular-nums @max-2xl:hidden")}>
                          {item.threshold ?? <span className="text-muted-foreground">–</span>}
                        </td>
                        {isDraft && (
                          <td className={cn(cell, "@max-2xl:col-start-3 @max-2xl:row-start-1")}>
                            <span className="flex justify-end">
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-[44px] w-[44px] text-muted-foreground hover:text-foreground"
                                aria-label={`Edit ${item.name}`}
                                onClick={() => onEdit(item)}
                              >
                                <Pencil aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                className="h-[44px] w-[44px] text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text"
                                aria-label={`Hapus ${item.name}`}
                                onClick={() => onDelete(item)}
                              >
                                <Trash2 aria-hidden="true" />
                              </Button>
                            </span>
                          </td>
                        )}
                      </tr>,
                    ];
                  })}
                  {groupRemoved.map((item) => (
                    <tr key={`removed-${item.id}`} className={cn("text-muted-foreground", rowGrid)}>
                      <td className={cn(cell, "@max-2xl:col-span-3")}>
                        <span className="block break-words line-through">{item.name}</span>
                        <span className="block text-caption">
                          Dihapus dari v{comparison?.baseNumber}
                        </span>
                      </td>
                      <td className={cn(cell, "text-right tabular-nums @max-2xl:text-left")}>
                        {bobotPercent(item.bobot)}%
                      </td>
                      <td className={cn(cell, "text-right @max-2xl:col-span-2 @max-2xl:text-left")}>
                        –
                      </td>
                      <td className={cn(cell, "@max-2xl:hidden")} />
                      <td className={cn(cell, "@max-2xl:hidden")} />
                      {isDraft && <td className={cn(cell, "@max-2xl:hidden")} />}
                    </tr>
                  ))}
                  <tr className={blockRow}>
                    <td
                      colSpan={columns}
                      className={cn("px-2 pt-2 pb-1 text-label text-muted-foreground", blockCell)}
                    >
                      {group.items.length === 0 ? (
                        version.scoring_mode === "weighted" ? (
                          `Belum ada parameter di kategori ini. Selama kosong, porsi ${formatPercent(group.weight * 100)} ini selalu dihitung penuh.`
                        ) : (
                          "Belum ada parameter."
                        )
                      ) : (
                        <>
                          Jumlah bobot {SUM_LABEL[group.key]}:{" "}
                          <span
                            className={cn(
                              "tabular-nums",
                              !sumOk && "font-medium text-warning",
                            )}
                          >
                            {formatPercent(sumPercent)}
                          </span>
                          {!sumOk && (
                            <span className="font-medium text-warning">
                              {" "}
                              · bukan 100%. Skor tetap dihitung dengan menyamakan
                              jumlahnya ke 100%, jadi porsi di atas sudah
                              memperhitungkannya.
                            </span>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      )}
    </section>
  );
}
