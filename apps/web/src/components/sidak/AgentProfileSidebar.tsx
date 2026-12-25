import {
  ChevronDown,
  Code,
  Download,
  FileDown,
  Plus,
  RefreshCw,
  Table,
} from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PersonPhoto } from "@/components/ui/person-photo";
import { LG_MEDIA_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import type { PhotoFrameValue } from "@trainers/types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type {
  AgentReportFormat,
  AgentSlideReportFormat,
} from "../../utils/exportAgentReport";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Props {
  nama: string;
  tim: string;
  batchName: string;
  jabatan: string | null;
  bergabungDate: string | null;
  fotoUrl: string | null;
  /** Id peserta dan posisi foto dari Profiler. */
  pesertaId?: string | null;
  photoFrame?: PhotoFrameValue | null;
  role: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  onExport: (format: AgentReportFormat, teamLabel?: string) => void;
  onInputAudit: () => void;
  /** Tombol kembali ke direktori agen, sebaris dengan pemilih agen. */
  backAction?: ReactNode;
  /** Pemilih agen (hanya untuk staf). */
  switcher?: ReactNode;
  /** Posisi agen dan pelatihan; hanya diisi di desktop (lihat halaman). */
  details?: ReactNode;
  /** Tiga angka ringkas; hanya diisi di layar HP (lihat halaman). */
  stats?: ReactNode;
}

function computeTenure(bergabungDate: string | null): string {
  if (!bergabungDate) return "-";
  const start = new Date(bergabungDate);
  const now = new Date();
  let years = now.getFullYear() - start.getFullYear();
  let months = now.getMonth() - start.getMonth();
  if (months < 0) {
    years--;
    months += 12;
  }
  return years > 0 ? years + " tahun " + months + " bulan" : months + " bulan";
}

const slideLabels: Record<AgentSlideReportFormat, string> = {
  "slide-pptx": "Slide (PPTX)",
  "slide-pdf": "Slide (PDF 16:9)",
};

const exportOptions: Array<{
  format: AgentReportFormat;
  label: string;
  icon: ReactNode;
  description: string;
}> = [
  {
    format: "xlsx",
    label: "Excel (.xlsx)",
    icon: <Table aria-hidden="true" />,
    description: "Sheet per bagian laporan",
  },
  {
    format: "html-interactive",
    label: "HTML Interaktif",
    icon: <Code aria-hidden="true" />,
    description: "Tab untuk setiap bagian",
  },
  {
    format: "html-static",
    label: "HTML Statis",
    icon: <Code aria-hidden="true" />,
    description: "Halaman web siap cetak",
  },
  {
    format: "slide-pptx",
    label: slideLabels["slide-pptx"],
    icon: <FileDown aria-hidden="true" />,
    description: "Presentasi yang bisa diedit",
  },
  {
    format: "slide-pdf",
    label: slideLabels["slide-pdf"],
    icon: <FileDown aria-hidden="true" />,
    description: "Teks bisa dicari dan disalin",
  },
];

/** Jarak sidebar dari tepi atas area scroll saat menempel (`top-6`). */
const STICKY_TOP_PX = 24;

function scrollParentOf(el: HTMLElement): HTMLElement | null {
  let node = el.parentElement;
  while (node) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === "auto" || overflowY === "scroll") return node;
    node = node.parentElement;
  }
  return null;
}

/**
 * Sidebar hanya menempel bila seluruh isinya muat di area scroll. Bila tidak
 * muat, sidebar ikut scroll halaman biasa supaya tidak ada isi yang terpotong
 * atau butuh scroll terpisah.
 */
function useStickyWhenFits() {
  const ref = useRef<HTMLElement>(null);
  const [fits, setFits] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const viewport = scrollParentOf(el);
    const measure = () => {
      const available = viewport ? viewport.clientHeight : window.innerHeight;
      setFits(el.offsetHeight + STICKY_TOP_PX * 2 <= available);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (viewport) observer.observe(viewport);
    window.addEventListener("resize", measure);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  return { ref, fits };
}

export default function AgentProfileSidebar({
  nama,
  tim,
  batchName,
  jabatan,
  bergabungDate,
  fotoUrl,
  pesertaId,
  photoFrame,
  role,
  onRefresh,
  refreshing = false,
  onExport,
  onInputAudit,
  backAction,
  switcher,
  details,
  stats,
}: Props) {
  const [slideFormat, setSlideFormat] = useState<AgentSlideReportFormat | null>(
    null,
  );
  const teamLabelId = useId();
  const isStaff = role === "trainer" || role === "admin" || role === "leader";
  const masaKerja = computeTenure(bergabungDate);
  const { ref, fits } = useStickyWhenFits();
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const roleLine = [jabatan || "Agen", tim].filter(Boolean).join(" · ");
  // Nama batch di data kadang sudah diawali "Batch".
  const batchText = batchName
    ? /^batch\b/i.test(batchName.trim())
      ? batchName.trim()
      : `Batch ${batchName.trim()}`
    : null;
  const batchLine = [batchText, masaKerja === "-" ? null : masaKerja]
    .filter(Boolean)
    .join(" · ");

  const compact = !isDesktop;
  const touchSize = "size-10 shrink-0 any-pointer-coarse:size-[44px]";

  const exportMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          compact ? (
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              aria-label="Unduh laporan"
              title="Unduh laporan"
              className={touchSize}
            />
          ) : (
            <Button
              type="button"
              variant="outline"
              className="h-10 min-w-0 flex-1 px-3 any-pointer-coarse:min-h-[44px]"
            />
          )
        }
      >
        {compact ? (
          <Download aria-hidden="true" />
        ) : (
          <>
            <span className="truncate">Unduh laporan</span>
            <ChevronDown data-icon="inline-end" aria-hidden="true" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align={compact ? "end" : "start"} className="w-72">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Pilih format laporan</DropdownMenuLabel>
          {exportOptions.map((option) => (
            <DropdownMenuItem
              key={option.format}
              onClick={() => {
                if (
                  option.format === "slide-pptx" ||
                  option.format === "slide-pdf"
                ) {
                  setSlideFormat(option.format);
                } else {
                  onExport(option.format);
                }
              }}
              className="min-h-[44px] items-start gap-3 py-2"
            >
              <span className="mt-0.5 text-muted-foreground">
                {option.icon}
              </span>
              <span className="min-w-0">
                <span className="block text-label font-semibold leading-tight">
                  {option.label}
                </span>
                <span className="mt-0.5 block whitespace-normal text-caption text-muted-foreground">
                  {option.description}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const refreshButton = onRefresh ? (
    <Button
      type="button"
      variant="outline"
      size="icon-lg"
      onClick={onRefresh}
      disabled={refreshing}
      aria-label={
        refreshing ? "Memuat ulang profil agen" : "Muat ulang profil agen"
      }
      title="Muat ulang"
      className={touchSize}
    >
      <RefreshCw
        className={
          refreshing ? "animate-spin motion-reduce:animate-none" : undefined
        }
        aria-hidden="true"
      />
    </Button>
  ) : null;

  return (
    <aside
      ref={ref}
      aria-label="Profil agen"
      data-sticky={fits ? "true" : "false"}
      className={`flex min-w-0 flex-col gap-4 lg:gap-5 ${fits ? "lg:sticky lg:top-6" : ""}`}
    >
      <div className="flex items-center gap-2">
        {backAction}
        {isStaff && switcher ? (
          <div className="min-w-0 flex-1">{switcher}</div>
        ) : null}
        {compact ? (
          <div className="ml-auto flex shrink-0 gap-2">
            {isStaff ? (
              <Button
                type="button"
                size="icon-lg"
                onClick={onInputAudit}
                aria-label="Input audit"
                title="Input audit"
                className={touchSize}
              >
                <Plus aria-hidden="true" />
              </Button>
            ) : null}
            {exportMenu}
            {refreshButton}
          </div>
        ) : null}
      </div>

      <div className="flex min-w-0 items-center gap-3.5 lg:flex-col lg:items-start">
        {/* Nama tertulis di sebelah foto, jadi foto tidak perlu teks alternatif. */}
        <PersonPhoto
          size={isDesktop ? "3xl" : "xl"}
          name={nama}
          src={fotoUrl}
          personId={pesertaId}
          frame={photoFrame}
          alt=""
        />

        <div className="min-w-0 flex-1">
          <h1 className="break-words font-display text-h2 font-extrabold leading-tight tracking-tight text-balance text-foreground lg:text-h1">
            {nama}
          </h1>
          <p className="mt-1.5 text-label leading-normal text-fg2">
            <span className="block">{roleLine}</span>
            {batchLine ? <span className="block">{batchLine}</span> : null}
          </p>
        </div>
      </div>

      {compact ? null : (
        <div className="flex flex-wrap gap-2">
          {isStaff ? (
            <Button
              type="button"
              onClick={onInputAudit}
              className="h-10 min-w-0 flex-1 px-3 lg:basis-full any-pointer-coarse:min-h-[44px]"
            >
              <Plus data-icon="inline-start" aria-hidden="true" />
              <span>Input audit</span>
            </Button>
          ) : null}
          <div className="flex min-w-0 flex-[1.5] gap-2 lg:flex-1">
            {exportMenu}
            {refreshButton}
          </div>
        </div>
      )}

      {stats}

      {details}

      <Dialog
        open={slideFormat !== null}
        onOpenChange={(open) => {
          if (!open) setSlideFormat(null);
        }}
      >
        {slideFormat && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{slideLabels[slideFormat]}</DialogTitle>
              <DialogDescription>
                Sebutan ini tampil di perbandingan tim.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                const teamLabel = new FormData(event.currentTarget).get(
                  "teamLabel",
                );
                onExport(
                  slideFormat,
                  typeof teamLabel === "string" ? teamLabel.trim() : undefined,
                );
                setSlideFormat(null);
              }}
              className="flex flex-col gap-4"
            >
              <div className="grid gap-2">
                <Label htmlFor={teamLabelId}>Sebutan tim (opsional)</Label>
                <Input
                  id={teamLabelId}
                  name="teamLabel"
                  maxLength={48}
                  placeholder={`tim ${batchName || tim || "agen"}`}
                />
              </div>
              <DialogFooter>
                <Button type="submit">Unduh slide</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </aside>
  );
}
