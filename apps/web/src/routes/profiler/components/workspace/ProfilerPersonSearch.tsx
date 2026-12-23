import { useRef, useState } from "react";
import { Search } from "lucide-react";
import type {
  ProfilerFolder,
  ProfilerPesertaSearchItem,
} from "@trainers/types";
import { labelJabatan } from "@trainers/types";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

import {
  MIN_PERSON_QUERY as MIN_QUERY,
  useFolderPath,
  useProfilerPersonSearch,
} from "./useProfilerPersonSearch";

const NO_SELECTION = null as ProfilerPesertaSearchItem | null;

interface ProfilerPersonSearchProps {
  employment?: string;
  yearLabel: string | null;
  selectedYearId: string | null;
  folders: ProfilerFolder[];
  /** Membuka folder peserta dan menandai peserta di URL. */
  onOpenPeserta: (batchName: string, pesertaId: string) => void;
}

/**
 * Cari nama peserta di semua folder tahun aktif.
 *
 * Pencarian berjalan di backend (`GET /profiler/peserta/search?q=&year_id=`),
 * yang membatasi hasil ke folder tahun itu dan ke scope pengguna (leader hanya
 * melihat timnya), dan hanya mengirim id, nama, jabatan, dan folder.
 */
export default function ProfilerPersonSearch({
  employment,
  yearLabel,
  selectedYearId,
  folders,
  onOpenPeserta,
}: ProfilerPersonSearchProps) {
  const [query, setQuery] = useState("");
  // Nilai input terbaru, dibaca handler yang dipanggil sebelum render ulang.
  const queryRef = useRef("");
  const [open, setOpen] = useState(false);
  // Naik saat popup dibuka lagi setelah gagal, supaya "Coba lagi" benar-benar mengulang.
  const [retryKey, setRetryKey] = useState(0);
  const state = useProfilerPersonSearch(
    query,
    selectedYearId,
    retryKey,
    employment,
  );
  const pathOf = useFolderPath(folders);
  const term = query.trim();

  const items = state.status === "done" ? state.items : [];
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
      itemToStringLabel={(peserta: ProfilerPesertaSearchItem | null) =>
        peserta?.nama ?? ""
      }
      itemToStringValue={(peserta: ProfilerPesertaSearchItem | null) =>
        peserta?.id ?? ""
      }
      onValueChange={(peserta: ProfilerPesertaSearchItem | null) => {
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
          className="h-[48px] rounded-lg bg-surface-elevated pl-11 text-body"
        />
      </div>
      <ComboboxContent
        align="start"
        className="group/combobox-content min-w-[min(28rem,calc(100vw-2rem))]"
      >
        <ComboboxEmpty>{message}</ComboboxEmpty>
        <ComboboxList>
          {(peserta: ProfilerPesertaSearchItem) => (
            <ComboboxItem
              key={peserta.id}
              value={peserta}
              className="min-h-12 items-start py-2"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">
                  {peserta.nama}
                </span>
                <span className="mt-0.5 block truncate text-caption text-fg2">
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
            className="border-t border-border px-3 py-2 text-caption text-fg2"
          >
            {message}
          </p>
        ) : null}
      </ComboboxContent>
    </Combobox>
  );
}
