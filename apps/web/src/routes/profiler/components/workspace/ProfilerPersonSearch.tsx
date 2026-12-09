import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { ProfilerFolder, ProfilerPeserta } from "@trainers/types";
import { labelJabatan } from "@trainers/types";

import { profilerApi } from "../../../../lib/profilerService";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

const MIN_QUERY = 2;
const DEBOUNCE_MS = 250;

/** Batas baris dari backend; lebih dari ini hasilnya terpotong. */
const RESULT_LIMIT = 50;
const NO_SELECTION = null as ProfilerPeserta | null;

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error" }
  | { status: "done"; items: ProfilerPeserta[]; total: number };

/** `%`, `_`, dan `\` bukan karakter pencarian di `ilike`; tanpa ini "__" cocok dengan semua nama. */
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");

interface ProfilerPersonSearchProps {
  yearLabel: string | null;
  selectedYearId: string | null;
  folders: ProfilerFolder[];
  /** Membuka folder peserta dan menandai peserta di URL. */
  onOpenPeserta: (batchName: string, pesertaId: string) => void;
}

/**
 * Cari nama peserta di semua folder tahun aktif.
 *
 * Pencarian berjalan di backend (`GET /profiler/peserta?search=`), yang sudah
 * membatasi hasil sesuai scope pengguna (leader hanya melihat timnya).
 * Hasil di luar tahun aktif disaring di sini karena endpoint tidak mengenal tahun.
 */
export default function ProfilerPersonSearch({
  yearLabel,
  selectedYearId,
  folders,
  onOpenPeserta,
}: ProfilerPersonSearchProps) {
  const [query, setQuery] = useState("");
  // Nilai input terbaru, dibaca handler yang dipanggil sebelum render ulang.
  const queryRef = useRef("");
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<SearchState>({ status: "idle" });
  // Naik saat popup dibuka lagi setelah gagal, supaya "Coba lagi" benar-benar mengulang.
  const [retryKey, setRetryKey] = useState(0);

  const folderByName = useMemo(
    () => new Map(folders.map((folder) => [folder.name, folder])),
    [folders],
  );

  const pathOf = useMemo(() => {
    const byId = new Map(folders.map((folder) => [folder.id, folder]));
    return (batchName: string): string => {
      const folder = folderByName.get(batchName);
      if (!folder) return batchName;
      const parent = folder.parent_id ? byId.get(folder.parent_id) : null;
      return parent ? `${parent.name} › ${folder.name}` : folder.name;
    };
  }, [folders, folderByName]);

  const term = query.trim();
  useEffect(() => {
    if (term.length < MIN_QUERY) {
      setState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    const timer = window.setTimeout(() => {
      profilerApi
        .getPeserta({ search: escapeLike(term), limit: RESULT_LIMIT })
        .then(({ items, total }) => {
          if (!cancelled) setState({ status: "done", items, total });
        })
        .catch(() => {
          if (!cancelled) setState({ status: "error" });
        });
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [term, retryKey]);

  // Endpoint tidak mengenal tahun, jadi hasil tahun lain dibuang di sini,
  // bukan di dalam permintaan (mengubah folder tidak boleh memicu pencarian ulang).
  const items = useMemo(
    () =>
      state.status === "done"
        ? state.items.filter(
            (peserta) =>
              folderByName.get(peserta.batch_name)?.year_id === selectedYearId,
          )
        : [],
    [state, folderByName, selectedYearId],
  );
  // Bila backend memotong hasil, "kosong" belum berarti tidak ada.
  const truncated = state.status === "done" && state.total > state.items.length;
  const message =
    state.status === "idle"
      ? term.length > 0
        ? `Ketik minimal ${MIN_QUERY} huruf`
        : null
      : state.status === "loading"
        ? "Mencari…"
        : state.status === "error"
          ? "Pencarian gagal. Coba lagi."
          : items.length === 0
            ? truncated
              ? "Terlalu banyak hasil. Ketik nama lebih lengkap."
              : "Tidak ada peserta yang cocok"
            : truncated
              ? "Hasil dipotong. Ketik nama lebih lengkap untuk mempersempit."
              : null;

  return (
    <Combobox
      items={items}
      filteredItems={items}
      filter={null}
      value={NO_SELECTION}
      inputValue={query}
      onInputValueChange={(value, details) => {
        // Memilih hasil mengisi input dengan nama; kita kosongkan sendiri.
        if (details.reason === "item-press") return;
        queryRef.current = value;
        setQuery(value);
        setOpen(value.trim().length > 0);
      }}
      open={open}
      onOpenChange={(next, details) => {
        // Daftar kosong saat memuat tidak boleh menutup popup; hanya tutup
        // lewat tindakan pengguna.
        if (next) {
          setOpen(queryRef.current.trim().length > 0);
          if (state.status === "error") setRetryKey((key) => key + 1);
        } else if (
          details.reason === "outside-press" ||
          details.reason === "escape-key" ||
          details.reason === "focus-out"
        )
          setOpen(false);
      }}
      autoHighlight
      itemToStringLabel={(peserta: ProfilerPeserta | null) =>
        peserta?.nama ?? ""
      }
      itemToStringValue={(peserta: ProfilerPeserta | null) => peserta?.id ?? ""}
      onValueChange={(peserta: ProfilerPeserta | null) => {
        if (!peserta?.id) return;
        queryRef.current = "";
        setQuery("");
        setOpen(false);
        onOpenPeserta(peserta.batch_name, peserta.id);
      }}
    >
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg2"
        />
        <ComboboxInput
          aria-label={
            yearLabel
              ? `Cari peserta di semua folder ${yearLabel}`
              : "Cari peserta di semua folder"
          }
          placeholder="Cari nama peserta di semua folder"
          className="h-[48px] rounded-lg bg-surface-elevated pl-11 text-base"
        />
      </div>
      <ComboboxContent
        align="start"
        className="group/combobox-content min-w-[min(28rem,calc(100vw-2rem))]"
      >
        <ComboboxEmpty>{message}</ComboboxEmpty>
        <ComboboxList>
          {(peserta: ProfilerPeserta) => (
            <ComboboxItem
              key={peserta.id}
              value={peserta}
              className="min-h-12 items-start py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">
                  {peserta.nama}
                </span>
                <span className="mt-0.5 block truncate text-xs text-fg2">
                  {labelJabatan[peserta.jabatan ?? ""] ?? "Peserta"} ·{" "}
                  {pathOf(peserta.batch_name)}
                </span>
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
        {items.length > 0 && message ? (
          <p
            role="status"
            className="border-t border-border px-3 py-2 text-xs text-fg2"
          >
            {message}
          </p>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
}
