import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type PdktStage = "pahami" | "tanggapi" | "telaah";

const STAGES: { id: PdktStage; label: string }[] = [
  { id: "pahami", label: "Pahami" },
  { id: "tanggapi", label: "Tanggapi" },
  { id: "telaah", label: "Telaah" },
];

interface Props {
  current: PdktStage;
  /** Tahap yang bisa dibuka dengan klik; Telaah setelah balasan dikirim. */
  onSelect?: Partial<Record<PdktStage, () => void>>;
  completed?: PdktStage[];
  className?: string;
}

const pill =
  "inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-caption font-medium";

/** Navigasi tiga tahap latihan dengan akses sesuai status email. */
export function PdktStageNav({
  current,
  onSelect = {},
  completed = [],
  className,
}: Props) {
  const currentIndex = STAGES.findIndex((stage) => stage.id === current);

  return (
    <nav
      aria-label="Tahap latihan"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-2", className)}
    >
      <ol className="flex flex-wrap items-center gap-2">
        {STAGES.map((stage, index) => {
          const done = index < currentIndex || completed.includes(stage.id);
          const marker = (
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-5 items-center justify-center rounded-full text-caption font-bold",
                index === currentIndex
                  ? "bg-background text-foreground"
                  : "bg-muted text-foreground",
              )}
            >
              {done ? <Check className="size-3" strokeWidth={3} /> : index + 1}
            </span>
          );
          const handler =
            index === currentIndex ? undefined : onSelect[stage.id];

          return (
            <li key={stage.id} className="flex items-center gap-2">
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className="h-px w-5 bg-border max-sm:hidden"
                />
              )}
              {index === currentIndex ? (
                <span
                  aria-current="step"
                  className={cn(
                    pill,
                    "bg-foreground font-semibold text-background",
                  )}
                >
                  {marker}
                  {stage.label}
                </span>
              ) : handler ? (
                <button
                  type="button"
                  onClick={handler}
                  className={cn(
                    pill,
                    "min-h-[44px] border border-border text-fg2 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                  )}
                >
                  {marker}
                  {stage.label}
                  {done && <span className="sr-only"> (selesai)</span>}
                </button>
              ) : (
                <span
                  aria-disabled={done ? undefined : "true"}
                  className={cn(
                    pill,
                    "border border-border text-muted-foreground",
                    !done && "border-dashed",
                  )}
                >
                  {marker}
                  {stage.label}
                  {done && <span className="sr-only"> (selesai)</span>}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {current !== "telaah" && !onSelect.telaah && (
        <span className="text-caption text-muted-foreground max-sm:sr-only">
          Telaah terbuka setelah balasan dikirim
        </span>
      )}
    </nav>
  );
}
