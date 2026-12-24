import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SettingsDropdown } from "./SettingsDropdown";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "./SettingsPrimitives";
import { SettingsSwitch } from "./SettingsSwitch";

const NEW_CATEGORY = "__baru__";

/** Kategori skenario: pilih yang ada, atau tulis kategori baru. */
export function SettingsCategoryField({
  id,
  value,
  categories,
  onChange,
  error,
  container,
}: {
  id: string;
  value: string;
  categories: string[];
  onChange: (value: string) => void;
  error?: string;
  container?: HTMLElement | null;
}) {
  const [isNew, setIsNew] = useState(
    () => Boolean(value) && !categories.includes(value),
  );
  const errorId = error ? `${id}-error` : undefined;

  const changeMode = (next: boolean) => {
    setIsNew(next);
    onChange("");
  };

  return (
    <SettingsField label="Kategori" id={id} required error={error}>
      {isNew ? (
        <div className="flex gap-2">
          <SettingsInput
            className="min-h-[44px]"
            id={id}
            required
            autoFocus={!value}
            value={value}
            placeholder="Nama kategori baru"
            aria-invalid={Boolean(error)}
            aria-describedby={errorId}
            onChange={(event) => onChange(event.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => changeMode(false)}
            aria-label="Batal menambah kategori"
            className="min-h-[44px] px-3 text-caption"
          >
            Batal
          </Button>
        </div>
      ) : (
        <SettingsDropdown
          id={id}
          label="Kategori"
          container={container}
          required
          value={value || null}
          placeholder="Pilih kategori"
          options={[
            ...categories.map((item) => ({ value: item, label: item })),
            { value: NEW_CATEGORY, label: "+ Kategori baru" },
          ]}
          invalid={Boolean(error)}
          describedBy={errorId}
          onValueChange={(next) => {
            if (next === NEW_CATEGORY) changeMode(true);
            else onChange(next);
          }}
        />
      )}
    </SettingsField>
  );
}

/** Saklar "Ikuti skrip" dan kotak alur yang tampil saat saklar menyala. */
export function SettingsScriptField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const [enabled, setEnabled] = useState(() => Boolean(value.trim()));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-4">
        <span className="flex max-w-[60ch] flex-col gap-0.5">
          <span className="text-label font-semibold text-foreground">
            Ikuti skrip
          </span>
          <span className="text-caption leading-[18px] text-fg2">
            Aktifkan bila konsumen harus mengikuti alur yang Anda tulis. Bila
            mati, konsumen bebas menanggapi sesuai konteks skenario.
          </span>
        </span>
        <SettingsSwitch
          label="Ikuti skrip"
          checked={enabled}
          onCheckedChange={(checked) => {
            if (!checked) onChange("");
            setEnabled(checked);
          }}
        />
      </div>
      {enabled && (
        <SettingsField label={label} id={id}>
          <SettingsTextarea
            id={id}
            className="min-h-40 resize-y"
            rows={8}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder}
          />
        </SettingsField>
      )}
    </div>
  );
}
