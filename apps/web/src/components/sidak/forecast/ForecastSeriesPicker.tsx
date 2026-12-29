import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FORECAST_TOTAL_SERIES } from "./useForecastSeries";

const TOTAL_LABEL = "Total temuan";

/** Pemilih satu seri grafik: Total temuan atau satu parameter. */
export default function ForecastSeriesPicker({
  selected,
  parameterLabels,
  onSelect,
  inline,
}: {
  /** Di kepala panel: tanpa label terlihat. */
  inline?: boolean;
  selected: string;
  parameterLabels: string[];
  onSelect: (series: string) => void;
}) {
  const items = [
    { value: FORECAST_TOTAL_SERIES, label: TOTAL_LABEL },
    ...parameterLabels.map((label) => ({ value: label, label })),
  ];

  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
      <div className="flex min-w-0 flex-col sm:w-96">
        <Label
          htmlFor="sidak-forecast-series"
          className={inline ? "sr-only" : "mb-1.5 text-caption font-semibold text-muted-foreground"}
        >
          Tampilkan
        </Label>
        <Select
          items={items}
          value={selected}
          onValueChange={(value) => {
            if (value !== null) onSelect(value);
          }}
        >
          <SelectTrigger
            id="sidak-forecast-series"
            aria-label="Tampilkan"
            className="min-h-[44px] w-full rounded-lg border-border bg-background px-3 text-label data-[size=default]:h-auto font-medium hover:bg-muted focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <SelectValue placeholder="Pilih seri" />
          </SelectTrigger>
          <SelectContent
            align="start"
            alignItemWithTrigger={false}
            className="max-h-[min(24rem,var(--available-height))] w-auto min-w-(--anchor-width) max-w-[min(32rem,calc(100vw-2rem))]"
          >
            <SelectGroup>
              {items.map((item) => (
                <SelectItem
                  key={item.value}
                  value={item.value}
                  className="min-h-[36px] pl-2 any-pointer-coarse:min-h-[44px]"
                >
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </div>
      {selected !== FORECAST_TOTAL_SERIES ? (
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => onSelect(FORECAST_TOTAL_SERIES)}
          className="h-[44px] w-fit"
        >
          Kembali ke total
        </Button>
      ) : null}
    </div>
  );
}
