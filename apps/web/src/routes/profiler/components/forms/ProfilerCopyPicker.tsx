import { useEffect, useMemo, useReducer, useState } from "react";
import { Loader2, Search } from "lucide-react";
import {
  labelJabatan,
  type ProfilerFolder,
  type ProfilerPeserta,
  type ProfilerYear,
} from "@trainers/types";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { profilerApi } from "../../../../lib/profilerService";
import { locateFolder } from "../locate";

/** Baris yang dirender sekaligus; sisanya diminta lewat pencarian. */
const ROW_LIMIT = 100;
const ALL_YEARS = "semua";

type PoolState =
  | { status: "loading" }
  | { status: "ready"; pool: ProfilerPeserta[] }
  | { status: "failed" };

type PoolEvent =
  | { type: "load" }
  | { type: "loaded"; pool: ProfilerPeserta[] }
  | { type: "fail" };

function poolReducer(state: PoolState, event: PoolEvent): PoolState {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "loaded":
      return state.status === "loading"
        ? { status: "ready", pool: event.pool }
        : state;
    case "fail":
      return state.status === "loading" ? { status: "failed" } : state;
  }
}

type CopyState =
  | { status: "idle" }
  | { status: "copying" }
  | { status: "failed"; message: string };

type CopyEvent =
  { type: "start" } | { type: "fail"; message: string } | { type: "reset" };

function copyReducer(state: CopyState, event: CopyEvent): CopyState {
  switch (event.type) {
    case "start":
      return state.status === "copying" ? state : { status: "copying" };
    case "fail":
      return state.status === "copying"
        ? { status: "failed", message: event.message }
        : state;
    case "reset":
      return state.status === "copying" ? state : { status: "idle" };
  }
}

const normalize = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Sudah ada di folder tujuan: NIK OJK sama, atau nama sama bila salah satu
 * belum punya NIK OJK.
 */
function sameAs(candidate: ProfilerPeserta, member: ProfilerPeserta) {
  const a = normalize(candidate.nik_ojk);
  const b = normalize(member.nik_ojk);
  if (a && b) return a === b;
  return normalize(candidate.nama) === normalize(member.nama);
}

const initials = (nama: string) =>
  nama
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase() || "?";

function Highlight({ text, query }: { text: string; query: string }) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-[3px] bg-primary/15 text-inherit">
        {text.slice(at, at + query.length)}
      </mark>
      {text.slice(at + query.length)}
    </>
  );
}

interface ProfilerCopyPickerProps {
  batchName: string;
  /** Peserta folder tujuan; `undefined` selama masih dimuat. */
  members: ProfilerPeserta[] | undefined;
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  onCancel: () => void;
  onCopied: (created: ProfilerPeserta[]) => void;
}

/**
 * Salin peserta yang sudah ada (termasuk dari tahun lalu) ke folder tujuan.
 * Data di folder asal tetap ada.
 */
export default function ProfilerCopyPicker({
  batchName,
  members,
  folders,
  years,
  onCancel,
  onCopied,
}: ProfilerCopyPickerProps) {
  const [pool, dispatchPool] = useReducer(poolReducer, { status: "loading" });
  const [copy, dispatchCopy] = useReducer(copyReducer, { status: "idle" });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const targetYearId = locateFolder(batchName, folders, years).yearId;
  const [yearFilter, setYearFilter] = useState(targetYearId ?? ALL_YEARS);

  useEffect(() => {
    let cancelled = false;
    dispatchPool({ type: "load" });
    profilerApi
      .getGlobalPesertaPool(batchName)
      .then((data) => {
        if (!cancelled) dispatchPool({ type: "loaded", pool: data ?? [] });
      })
      .catch(() => {
        if (!cancelled) dispatchPool({ type: "fail" });
      });
    return () => {
      cancelled = true;
    };
  }, [batchName, reloadKey]);

  const folderByName = useMemo(
    () => new Map(folders.map((folder) => [folder.name, folder])),
    [folders],
  );
  const sortedYears = useMemo(
    () => [...years].sort((a, b) => b.year - a.year),
    [years],
  );
  const yearLabel =
    yearFilter === ALL_YEARS
      ? "semua tahun"
      : (years.find((year) => year.id === yearFilter)?.label ?? "tahun ini");

  const query = normalize(search);
  const rows = useMemo(() => {
    if (pool.status !== "ready") return [];
    return pool.pool.filter((p) => {
      if (
        yearFilter !== ALL_YEARS &&
        folderByName.get(p.batch_name)?.year_id !== yearFilter
      )
        return false;
      if (!query) return true;
      return (
        normalize(p.nama).includes(query) ||
        normalize(p.nik_ojk).includes(query) ||
        normalize(p.batch_name).includes(query)
      );
    });
  }, [pool, yearFilter, folderByName, query]);

  const ready = pool.status === "ready" && members !== undefined;
  const copying = copy.status === "copying";
  const count = selected.length;

  const toggle = (id: string) => {
    dispatchCopy({ type: "reset" });
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleCopy = async () => {
    if (count === 0) return;
    dispatchCopy({ type: "start" });
    try {
      const created = await profilerApi.copyPesertaToFolder(
        selected,
        batchName,
      );
      onCopied(created);
    } catch (error) {
      dispatchCopy({
        type: "fail",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Peserta belum tersalin. Coba lagi.",
      });
    }
  };

  return (
    <section
      aria-labelledby="profiler-copy-title"
      className="overflow-hidden rounded-xl border border-border bg-card"
    >
      <div className="flex flex-col gap-3 p-5 pb-4">
        <h2
          id="profiler-copy-title"
          className="font-outfit text-lg font-semibold tracking-tight"
        >
          Pilih dari folder lain
        </h2>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-[1_1_18rem]">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Cari peserta"
              placeholder="Cari nama, NIK OJK, atau folder"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-11 pl-10"
            />
          </div>
          <div
            role="group"
            aria-label="Tahun"
            className="flex flex-wrap gap-0.5 rounded-lg border border-border p-0.5"
          >
            {[
              ...sortedYears.map((year) => ({
                id: year.id,
                label: year.label,
              })),
              { id: ALL_YEARS, label: "Semua tahun" },
            ].map((option) => {
              const active = option.id === yearFilter;
              return (
                <button
                  key={option.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setYearFilter(option.id)}
                  className={cn(
                    "min-h-[40px] rounded-md px-3 text-[0.875rem] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-muted text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
        <p
          role="status"
          className="text-[0.875rem] text-muted-foreground tabular-nums"
        >
          {pool.status === "failed"
            ? ""
            : !ready
              ? "Memuat peserta…"
              : query
                ? `${rows.length} peserta cocok dengan “${search.trim()}” di ${yearLabel}`
                : `${rows.length} peserta di ${yearLabel}`}
        </p>
      </div>

      {pool.status === "failed" ? (
        <div className="border-t border-border p-5">
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
              <span>Daftar peserta belum termuat.</span>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Coba lagi
              </Button>
            </AlertDescription>
          </Alert>
        </div>
      ) : !ready ? (
        <div
          aria-hidden="true"
          className="flex flex-col gap-2 border-t border-border p-5"
        >
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-12 rounded-lg" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="border-t border-border p-5 text-sm text-muted-foreground">
          {query
            ? "Tidak ada peserta yang cocok. Coba kata lain atau tahun lain."
            : "Belum ada peserta di folder lain untuk tahun ini."}
        </p>
      ) : (
        <ul className="border-t border-border">
          {rows.slice(0, ROW_LIMIT).map((p) => {
            const location = locateFolder(p.batch_name, folders, years);
            const duplicate = members.some((member) => sameAs(p, member));
            const role = p.jabatan
              ? labelJabatan[p.jabatan] || p.jabatan
              : null;
            const meta = [role, p.tim].filter(Boolean).join(" · ");
            const isSelected = selected.includes(p.id);
            return (
              <li
                key={p.id}
                className="border-t border-border/60 first:border-t-0"
              >
                <label
                  className={cn(
                    "flex min-h-14 items-center gap-3 px-5 py-2",
                    duplicate
                      ? "text-muted-foreground"
                      : "cursor-pointer hover:bg-muted/40",
                    isSelected && "bg-primary/5",
                  )}
                >
                  <input
                    type="checkbox"
                    className="size-[18px] shrink-0 accent-foreground"
                    checked={isSelected}
                    disabled={duplicate || copying}
                    onChange={() => toggle(p.id)}
                    aria-label={
                      duplicate
                        ? `${p.nama} sudah ada di ${batchName}`
                        : `${p.nama}, ${location.folderPath}`
                    }
                  />
                  <span
                    aria-hidden="true"
                    className="inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold text-fg2"
                  >
                    {initials(p.nama)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col leading-tight">
                    <span className="truncate font-medium text-foreground">
                      <Highlight text={p.nama} query={query} />
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      {duplicate ? (
                        `Sudah ada di ${batchName}`
                      ) : (
                        <>
                          {meta}
                          {p.nik_ojk ? (
                            <>
                              {meta ? " · " : ""}
                              <span className="font-mono">{p.nik_ojk}</span>
                            </>
                          ) : null}
                        </>
                      )}
                    </span>
                  </span>
                  <span className="hidden max-w-[40%] truncate text-[0.875rem] text-muted-foreground sm:block">
                    {location.folderPath}
                  </span>
                </label>
              </li>
            );
          })}
          {rows.length > ROW_LIMIT ? (
            <li className="border-t border-border/60 px-5 py-3 text-[0.875rem] text-muted-foreground">
              Menampilkan {ROW_LIMIT} dari {rows.length}. Persempit pencarian
              untuk melihat sisanya.
            </li>
          ) : null}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-5 py-4">
        <span className="text-[0.875rem] text-muted-foreground">
          {count > 0
            ? `${count} dipilih. Peserta disalin ke folder ini; data di folder asal tetap ada.`
            : "Pilih peserta yang akan disalin ke folder ini."}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={onCancel}
            disabled={copying}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="min-h-[44px]"
            onClick={() => void handleCopy()}
            disabled={count === 0 || copying}
          >
            {copying ? (
              <Loader2
                data-icon="inline-start"
                aria-hidden="true"
                className="animate-spin motion-reduce:animate-none"
              />
            ) : null}
            {copying
              ? "Menyalin…"
              : count > 0
                ? `Salin ${count} peserta ke ${batchName}`
                : "Salin peserta"}
          </Button>
        </div>
        {copy.status === "failed" ? (
          <p role="alert" className="basis-full text-sm text-destructive-text">
            Peserta belum tersalin: {copy.message}
          </p>
        ) : null}
      </div>
    </section>
  );
}
