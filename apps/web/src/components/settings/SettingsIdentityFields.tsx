import { useRef, useState, type ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { SettingsDropdown } from "./SettingsDropdown";

const IDENTITY_MODES = [
  { value: "random", label: "Acak tiap sesi" },
  { value: "custom", label: "Tentukan sendiri" },
] as const;

type IdentityMode = (typeof IDENTITY_MODES)[number]["value"];

interface SettingsIdentityFieldsProps<T extends object> {
  id: string;
  label: string;
  /** Hanya isian yang diacak bila kosong. */
  identity: T;
  onChange: (identity: T) => void;
  container?: HTMLElement | null;
  /** Kolom di samping dropdown; selalu tampil. */
  aside?: ReactNode;
  /** Tampil di bawah selama "Acak tiap sesi". */
  randomPreview?: ReactNode;
  /** Isian identitas; tampil bila "Tentukan sendiri". */
  children: ReactNode;
}

const blank = <T extends object>(identity: T): T =>
  Object.fromEntries(Object.keys(identity).map((key) => [key, ""])) as T;

/**
 * Identitas konsumen: acak, atau ditentukan sendiri. Tidak ada setelan
 * tersimpan untuk mode ini; semua isian kosong berarti acak.
 */
export function SettingsIdentityFields<T extends object>({
  id,
  label,
  identity,
  onChange,
  container,
  aside,
  randomPreview,
  children,
}: SettingsIdentityFieldsProps<T>) {
  const [mode, setMode] = useState<IdentityMode>(() =>
    Object.values(identity).some(Boolean) ? "custom" : "random",
  );
  // Isian dipulihkan bila "Acak tiap sesi" terpilih tanpa sengaja.
  const lastIdentity = useRef(identity);

  const changeMode = (next: IdentityMode) => {
    if (next === mode) return;
    if (next === "random") lastIdentity.current = identity;
    setMode(next);
    onChange(next === "random" ? blank(identity) : lastIdentity.current);
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label
          htmlFor={id}
          className="text-caption font-medium text-muted-foreground"
        >
          {label}
        </Label>
        <SettingsDropdown
          id={id}
          label={label}
          container={container}
          value={mode}
          options={IDENTITY_MODES}
          onValueChange={changeMode}
        />
      </div>
      {aside}
      {mode === "custom"
        ? children
        : randomPreview && <div className="md:col-span-2">{randomPreview}</div>}
    </div>
  );
}
