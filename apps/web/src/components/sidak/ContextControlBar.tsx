import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { MonthRangePicker } from "../ui/MonthRangePicker";

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const SERVICE_LABELS: Record<string, string> = {
  all: "Semua",
  call: "Call",
  chat: "Chat",
  email: "Email",
  cso: "CSO",
  pencatatan: "Pencatatan",
  bko: "BKO",
  slik: "SLIK",
};

/** Satu tinggi untuk semua kontrol filter halaman ini: 36 px, 44 px di layar sentuh. */
const controlClassName =
  "!h-9 min-w-0 rounded-lg border-border bg-background px-3 text-label font-medium text-foreground focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 any-pointer-coarse:!h-[44px]";

interface FilterSelectProps {
  ariaLabel: string;
  value: string;
  placeholder: string;
  onValueChange: (value: string) => void;
  items: Array<{ value: string; label: string }>;
  className?: string;
}

function FilterSelect({
  ariaLabel,
  value,
  placeholder,
  onValueChange,
  items,
  className,
}: FilterSelectProps) {
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next);
      }}
    >
      <SelectTrigger
        aria-label={ariaLabel}
        className={cn(controlClassName, "hover:bg-muted/60", className)}
      >
        <SelectValue placeholder={placeholder} />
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
  );
}

interface ScopeProps {
  selectedYear: number;
  availableYears: number[];
  onYearChange: (year: number) => void;
  selectedService: string;
  availableServices: string[];
  onServiceChange: (service: string) => void;
}

/**
 * Cakupan data seluruh halaman (tahun dan layanan audit). Tampil sebaris
 * dengan tab di desktop dan di atas tab di layar sempit.
 */
export default function ContextControlBar({
  selectedYear,
  availableYears,
  onYearChange,
  selectedService,
  availableServices,
  onServiceChange,
}: ScopeProps) {
  return (
    <div className="flex min-w-0 gap-2">
      <FilterSelect
        ariaLabel="Tahun audit"
        value={String(selectedYear)}
        placeholder="Pilih tahun"
        className="flex-1 lg:w-24 lg:flex-none"
        items={availableYears.map((year) => ({
          value: String(year),
          label: String(year),
        }))}
        onValueChange={(value) => onYearChange(Number(value))}
      />
      <FilterSelect
        ariaLabel="Pilihan layanan audit"
        value={selectedService}
        placeholder="Pilih layanan"
        className="flex-1 lg:w-32 lg:flex-none"
        items={availableServices.map((service) => ({
          value: service,
          label: SERVICE_LABELS[service] || service,
        }))}
        onValueChange={onServiceChange}
      />
    </div>
  );
}

interface TrendRangeProps {
  selectedYear: number;
  startMonth: number;
  endMonth: number;
  onRangeChange: (start: number, end: number) => void;
  /** Id dan nama unik bila filter ini tampil di lebih dari satu tab. */
  id?: string;
  ariaLabel?: string;
}

/** Rentang bulan untuk tab Tren dan Matriks (state yang sama). */
export function TrendRangeFilter({
  selectedYear,
  startMonth,
  endMonth,
  onRangeChange,
  id = "sidak-trend-range",
  ariaLabel = "Rentang bulan tren",
}: TrendRangeProps) {
  return (
    <div className="flex min-w-0">
      <MonthRangePicker
        id={id}
        ariaLabel={ariaLabel}
        selectedYear={selectedYear}
        startMonth={startMonth}
        endMonth={endMonth}
        className={cn(controlClassName, "min-h-0 w-full justify-between sm:w-52")}
        onRangeChange={(start, end) => onRangeChange(start ?? 1, end ?? 12)}
      />
    </div>
  );
}

interface TemuanFilterProps {
  /** `null` = semua bulan. */
  month: number | null;
  /** Bulan yang punya temuan, terbaru dulu. */
  months: number[];
  onMonthChange: (month: number | null) => void;
  query: string;
  onQueryChange: (query: string) => void;
}

/** Saringan bulan dan pencarian, khusus tab Temuan. */
export function TemuanFilters({
  month,
  months,
  onMonthChange,
  query,
  onQueryChange,
}: TemuanFilterProps) {
  const monthItems = [
    { value: "all", label: "Semua bulan" },
    ...months.map((value) => ({
      value: String(value),
      label: MONTHS[value - 1]!,
    })),
  ];

  return (
    <div className="flex min-w-0 flex-wrap gap-2">
      <FilterSelect
        ariaLabel="Bulan temuan"
        value={month === null ? "all" : String(month)}
        placeholder="Semua bulan"
        className="w-40"
        items={monthItems}
        onValueChange={(value) =>
          onMonthChange(value === "all" ? null : Number(value))
        }
      />
      <Input
        id="sidak-temuan-search"
        type="search"
        aria-label="Cari temuan"
        placeholder="No. tiket atau parameter"
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
        className="h-9 min-w-0 flex-[1_1_14rem] rounded-lg any-pointer-coarse:h-[44px] sm:max-w-80"
      />
    </div>
  );
}
