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
}: {
  selected: string;
  parameterLabels: string[];
  onSelect: (series: string) => void;
}) {
  const items = [
    { value: FORECAST_TOTAL_SERIES, label: TOTAL_LABEL },
    ...parameterLabels.map((label) => ({ value: label, label })),
  ];

  return (
    <div className="flex flex-col gap-2 border-b border-border pb-3 sm:flex-row sm:items-end">
      <div className="flex min-w-0 flex-col sm:w-72">
        <Label
          htmlFor="sidak-forecast-series"
          className="mb-1.5 text-xs font-semibold text-muted-foreground"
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
            className="min-h-[44px] w-full rounded-lg border-border bg-background text-sm font-medium hover:bg-muted focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
          >
            <SelectValue placeholder="Pilih seri" />
          </SelectTrigger>
          <SelectContent align="start">
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value}>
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
          variant="outline"
          size="lg"
          onClick={() => onSelect(FORECAST_TOTAL_SERIES)}
          className="h-[44px] w-full sm:w-auto"
        >
          Kembali ke total
        </Button>
      ) : null}
    </div>
  );
}
