import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface SettingsDropdownOption<T extends string> {
  value: T;
  label: string;
}

interface SettingsDropdownProps<T extends string> {
  id: string;
  /** Nama untuk pembaca layar; label yang terlihat ditulis pemanggil. */
  label: string;
  value: T | null;
  options: readonly SettingsDropdownOption<T>[];
  onValueChange: (value: T) => void;
  /** Tempat daftar dirender, supaya tidak tertutup dialog Pengaturan. */
  container?: HTMLElement | null;
  placeholder?: string;
  required?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}

/** Dropdown design system (`ui/select`) setinggi 44px untuk dialog Pengaturan. */
export function SettingsDropdown<T extends string>({
  id,
  label,
  value,
  options,
  onValueChange,
  container,
  placeholder,
  required,
  invalid,
  disabled,
  describedBy,
  className,
}: SettingsDropdownProps<T>) {
  return (
    <Select
      items={options}
      value={value}
      required={required}
      disabled={disabled}
      onValueChange={(next, details) => {
        // Base UI juga memanggil ini tanpa aksi pengguna (reason "none") saat
        // daftar opsi berubah; nilai tetap milik pemanggil.
        if (next === null || details.reason === "none") return;
        onValueChange(next as T);
      }}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          "h-[44px]! w-full min-w-0 bg-background px-3 text-label",
          className,
        )}
      >
        <SelectValue placeholder={placeholder} className="truncate" />
      </SelectTrigger>
      <SelectContent
        container={container}
        align="start"
        alignItemWithTrigger={false}
        className="w-auto min-w-(--anchor-width) max-w-[min(32rem,calc(100vw-2rem))] p-1"
      >
        {options.map((option) => (
          <SelectItem
            key={option.value}
            value={option.value}
            className="min-h-[36px] pl-2 any-pointer-coarse:min-h-[44px]"
          >
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
