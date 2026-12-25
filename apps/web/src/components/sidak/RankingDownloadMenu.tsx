import { useId, useState } from "react";
import { ChevronDown, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { notify } from "../../lib/toast";
import {
  TABLE_ROWS_PER_SLIDE,
  generateRankingPdf,
  generateRankingPptx,
  rankingSlideCount,
  type RankingSlidesInput,
} from "../../utils/rankingSlides";

type SlideFormat = "PowerPoint" | "PDF";

const OPTIONS: Array<{ format: "Excel" | SlideFormat; description: string }> = [
  { format: "Excel", description: "Tabel ranking (.xlsx)" },
  { format: "PowerPoint", description: "Slide matriks, landscape (.pptx)" },
  { format: "PDF", description: "Isi sama dengan PowerPoint" },
];

function saveFile(content: ArrayBuffer, type: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Beri waktu browser memulai unduhan sebelum URL dilepas.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Props = {
  disabled: boolean;
  /** Nama file tanpa ekstensi, mis. "ranking-sidak-call-2026-01-11". */
  fileBase: string;
  onExcel: () => Promise<void>;
  slidesInput: () => Omit<RankingSlidesInput, "includeTable">;
};

/** Tombol Unduh Ranking: Excel langsung; PowerPoint/PDF lewat pilihan isi. */
export function RankingDownloadMenu({
  disabled,
  fileBase,
  onExcel,
  slidesInput,
}: Props) {
  const [format, setFormat] = useState<SlideFormat | null>(null);
  const [includeTable, setIncludeTable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [slides, setSlides] = useState({ matrix: 1, table: 0 });
  const groupId = useId();

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (error) {
      console.error("[sidak] gagal membuat unduhan ranking", error);
      notify.error("File gagal dibuat. Coba lagi.");
    } finally {
      setBusy(false);
    }
  };

  const downloadSlides = (chosen: SlideFormat) =>
    run(async () => {
      const input = { ...slidesInput(), includeTable };
      if (chosen === "PowerPoint") {
        saveFile(
          await generateRankingPptx(input),
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
          `${fileBase}.pptx`,
        );
      } else {
        saveFile(
          await generateRankingPdf(input),
          "application/pdf",
          `${fileBase}.pdf`,
        );
      }
      setFormat(null);
    });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled || busy}
          render={
            <Button type="button" variant="outline" className="min-h-[44px]" />
          }
        >
          <Download data-icon="inline-start" aria-hidden="true" />
          {busy ? "Menyiapkan…" : "Unduh"}
          <ChevronDown data-icon="inline-end" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuLabel>Pilih format</DropdownMenuLabel>
            {OPTIONS.map((option) => (
              <DropdownMenuItem
                key={option.format}
                onClick={() => {
                  if (option.format === "Excel") void run(onExcel);
                  else {
                    setIncludeTable(false);
                    setSlides(
                      rankingSlideCount({ ...slidesInput(), includeTable: true }),
                    );
                    setFormat(option.format);
                  }
                }}
                className="min-h-[44px] flex-col items-start gap-0.5 py-2"
              >
                <span className="font-semibold leading-tight">{option.format}</span>
                <span className="text-caption text-muted-foreground">
                  {option.description}
                </span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={format !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setFormat(null);
        }}
      >
        {format ? (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Unduh {format}</DialogTitle>
              <DialogDescription>
                Slide matriks memakai pilihan terakhir di tab Matriks, dan semua
                nama agen tampil di grafik.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void downloadSlides(format);
              }}
              className="flex flex-col gap-4"
            >
              <fieldset className="flex flex-col gap-1" aria-labelledby={groupId}>
                <legend id={groupId} className="mb-1 text-label font-medium text-fg2">
                  Isi file
                </legend>
                {(
                  [
                    [false, "Hanya matriks", `${slides.matrix} slide`],
                    [
                      true,
                      "Matriks dan tabel ranking",
                      `${slides.matrix + slides.table} slide, ${TABLE_ROWS_PER_SLIDE} agen per slide tabel`,
                    ],
                  ] as const
                ).map(([value, title, note]) => (
                  <label
                    key={title}
                    className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-muted"
                  >
                    <input
                      type="radio"
                      name="includeTable"
                      checked={includeTable === value}
                      onChange={() => setIncludeTable(value)}
                      className="mt-0.5 size-[18px] accent-foreground"
                    />
                    <span>
                      <span className="block text-body font-medium text-foreground">
                        {title}
                      </span>
                      <span className="block text-caption text-muted-foreground">
                        {note}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <DialogFooter>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => setFormat(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy ? "Menyiapkan…" : "Unduh"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        ) : null}
      </Dialog>
    </>
  );
}
