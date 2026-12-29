import {
  INDONESIA_REGIONS,
  KLASIK_ADDRESS_STYLES,
  KLASIK_GENDERS,
  KLASIK_REQUESTED_FINGERS,
} from "@trainers/types";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import { SettingsInput } from "@/components/settings/SettingsPrimitives";
import { SettingsRadioCard } from "@/components/settings/SettingsRadioCard";
import {
  ADDRESS_FIELDS,
  CASE_FIELDS,
  CONTACT_FIELDS,
  errorIdOf,
  fieldId,
  type CaseDraft,
  type CaseField,
  type DraftErrors,
} from "./caseDraft";
import { KlasikField } from "./KlasikField";

const PROVINCES = Object.keys(INDONESIA_REGIONS).map((name) => ({
  value: name,
  label: name,
}));
const GENDERS = KLASIK_GENDERS.map((value) => ({
  value,
  label: value === "PEREMPUAN" ? "Perempuan" : "Laki-laki",
}));
const PLACEHOLDERS: Partial<Record<string, string>> = {
  rtRw: "002/004",
  npwp: "99.000.000.0-000.000",
  phone: "0800…",
  email: "nama@example.com",
};
const ADDRESS_STYLE_NOTES = {
  ktp: "Nilai alamat di Dukcapil 100.",
  lengkap:
    "RT/RW, kelurahan, kecamatan, dan kabupaten ikut ditulis di satu baris, jadi nilainya 60-80.",
} as const;

interface CaseDataFieldsProps {
  draft: CaseDraft;
  errors: DraftErrors;
  onChange: (data: Record<string, string>) => void;
  container: HTMLElement | null;
}

/** Semua isian data untuk jenis debitur yang dipilih. */
export function CaseDataFields({
  draft,
  errors,
  onChange,
  container,
}: CaseDataFieldsProps) {
  const { data, debtorType } = draft;
  const regencies = INDONESIA_REGIONS[data.province] ?? [];

  const control = ({ key, label, kind = "text" }: CaseField) => {
    const id = fieldId(`data.${key}`);
    const error = errors[`data.${key}`];
    const describedBy = error ? errorIdOf(id) : undefined;
    return (
      <KlasikField key={key} id={id} label={label} error={error}>
        {kind === "gender" ? (
          <SettingsDropdown
            id={id}
            label={label}
            container={container}
            value={data[key] || null}
            options={GENDERS}
            placeholder="Pilih jenis kelamin"
            invalid={Boolean(error)}
            describedBy={describedBy}
            onValueChange={(value) => onChange({ [key]: value })}
          />
        ) : (
          <SettingsInput
            id={id}
            type={kind === "number" ? "text" : kind}
            inputMode={kind === "number" ? "numeric" : undefined}
            autoComplete="off"
            placeholder={PLACEHOLDERS[key]}
            value={data[key] ?? ""}
            aria-invalid={Boolean(error)}
            aria-describedby={describedBy}
            onChange={(event) => onChange({ [key]: event.target.value })}
          />
        )}
      </KlasikField>
    );
  };
  const region = (
    key: "province" | "regency",
    label: string,
    options: { value: string; label: string }[],
    placeholder: string,
  ) => {
    const id = fieldId(`data.${key}`);
    const error = errors[`data.${key}`];
    return (
      <KlasikField id={id} label={label} error={error}>
        <SettingsDropdown
          id={id}
          label={label}
          container={container}
          value={data[key] || null}
          options={options}
          disabled={options.length === 0}
          placeholder={placeholder}
          invalid={Boolean(error)}
          describedBy={error ? errorIdOf(id) : undefined}
          onValueChange={(value) =>
            onChange(
              key === "province"
                ? { province: value, regency: "" }
                : { regency: value },
            )
          }
        />
      </KlasikField>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      {CASE_FIELDS[debtorType].map((group) => (
        <fieldset key={group.title} className="min-w-0">
          <legend className="mb-3 text-label font-semibold">
            {group.title}
          </legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {group.fields.map(control)}
          </div>
        </fieldset>
      ))}
      <fieldset className="min-w-0">
        <legend className="mb-3 text-label font-semibold">
          Alamat dan kontak
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          {ADDRESS_FIELDS.map(control)}
          {region("province", "Provinsi", PROVINCES, "Pilih provinsi")}
          {region(
            "regency",
            "Kabupaten/Kota",
            regencies.map((name) => ({ value: name, label: name })),
            regencies.length > 0
              ? "Pilih kabupaten/kota"
              : "Tentukan provinsi dulu",
          )}
          {CONTACT_FIELDS.map(control)}
        </div>
      </fieldset>
      {debtorType === "PS" && (
        <fieldset className="min-w-0">
          <legend className="mb-3 text-label font-semibold">
            Cara pemohon menulis alamat di formulir
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(["ktp", "lengkap"] as const).map((style) => (
              <SettingsRadioCard
                key={style}
                name="klasik-address-style"
                title={KLASIK_ADDRESS_STYLES[style]}
                description={ADDRESS_STYLE_NOTES[style]}
                selected={data.addressStyle === style}
                onSelect={() => onChange({ addressStyle: style })}
              />
            ))}
          </div>
        </fieldset>
      )}
      <fieldset className="min-w-0">
        <legend className="mb-3 text-label font-semibold">
          Angka yang diminta di foto diri
        </legend>
        <div className="grid grid-cols-2 gap-2">
          {KLASIK_REQUESTED_FINGERS.map((count) => (
            <SettingsRadioCard
              key={count}
              name="klasik-fingers"
              title={`${count} jari`}
              selected={data.requestedFingers === String(count)}
              onSelect={() => onChange({ requestedFingers: String(count) })}
            />
          ))}
        </div>
      </fieldset>
    </div>
  );
}
