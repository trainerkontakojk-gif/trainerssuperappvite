import { Dialog } from "@base-ui/react/dialog";
import { ArrowUpDown, Check, ChevronDown, X } from "lucide-react";
import type { RankingSort } from "../../utils/sidakRanking";

const OPTIONS: { value: RankingSort; label: string; hint?: string }[] = [
  {
    value: "most_findings",
    label: "Prioritas coaching",
    hint: "Temuan terbanyak di atas",
  },
  { value: "least_findings", label: "Temuan paling sedikit" },
  { value: "highest_score", label: "Skor QA tertinggi" },
  { value: "lowest_score", label: "Skor QA terendah" },
  { value: "name_asc", label: "Nama A–Z" },
];

/**
 * Tombol Urutkan untuk Ranking di HP (<1024px), tempat judul kolom tabel tidak
 * tampil. Di layar lebar urutan dipilih lewat judul kolom.
 */
export function RankingSortSheet({
  sort,
  onSortChange,
}: {
  sort: RankingSort;
  onSortChange: (sort: RankingSort) => void;
}) {
  // "Nama Z–A" hanya bisa dipilih di laptop, tetapi tetap disebut di sini.
  const current =
    OPTIONS.find((option) => option.value === sort)?.label ?? "Nama Z–A";
  return (
    <Dialog.Root>
      <Dialog.Trigger className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 rounded-lg border border-border bg-surface-elevated px-3 text-left text-body text-foreground hover:border-foreground/30 lg:hidden">
        <ArrowUpDown className="size-[16px] shrink-0 text-fg2" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          Urutkan: <span className="font-semibold">{current}</span>
        </span>
        <ChevronDown className="size-[16px] shrink-0 text-fg2" aria-hidden="true" />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="filter-sheet-backdrop fixed inset-0 z-50 bg-scrim" />
        <Dialog.Popup
          className="filter-sheet fixed inset-x-0 bottom-0 z-50 max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-surface-elevated shadow-lg outline-none"
          style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
        >
          <div className="flex justify-center pt-2" aria-hidden="true">
            <span className="h-[5px] w-10 rounded-full bg-border" />
          </div>
          <div className="flex items-center justify-between pl-4 pr-2">
            <Dialog.Title className="font-display text-h2 font-extrabold text-foreground">
              Urutkan
            </Dialog.Title>
            <Dialog.Close
              aria-label="Tutup urutan"
              className="flex size-[44px] cursor-pointer items-center justify-center rounded-md text-fg2 hover:bg-foreground/5"
            >
              <X className="size-[20px]" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <div className="px-2 pb-4 pt-1">
            {OPTIONS.map((option) => {
              const active = option.value === sort;
              return (
                <Dialog.Close
                  key={option.value}
                  aria-pressed={active}
                  onClick={() => onSortChange(option.value)}
                  className={`flex min-h-[48px] w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left text-body text-foreground ${
                    active ? "bg-foreground/5 font-semibold" : "hover:bg-foreground/5"
                  }`}
                >
                  <span className="min-w-0 flex-1">
                    {option.label}
                    {option.hint ? (
                      <span className="block text-caption font-normal text-fg2">
                        {option.hint}
                      </span>
                    ) : null}
                  </span>
                  {active ? (
                    <Check className="size-[18px] shrink-0" aria-hidden="true" />
                  ) : null}
                </Dialog.Close>
              );
            })}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
