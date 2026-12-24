import { useState } from "react";
import { Info, RefreshCw } from "lucide-react";
import {
  detectKetikIdentityAnomalies,
  KETIK_CONSUMER_POOL,
  type KetikIdentityAnomaly,
  type KetikIdentityAnomalyField,
  type KetikIdentitySettings,
} from "@trainers/types";
import { SettingsIdentityFields } from "@/components/settings/SettingsIdentityFields";
import {
  SettingsField,
  SettingsInput,
} from "@/components/settings/SettingsPrimitives";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";

const NOTE_SUFFIX: Record<KetikIdentityAnomalyField, string> = {
  nik: "Agen akan dinilai apakah mengonfirmasi data ini.",
  email: "Agen akan dinilai apakah mengonfirmasi data ini.",
  city: "Agen akan dinilai apakah memastikan kota/kabupatennya.",
};

const BIRTH_DATE = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Neutral note under a deliberately malformed value; saving stays allowed. */
function AnomalyNote({
  id,
  anomaly,
}: {
  id: string;
  anomaly: KetikIdentityAnomaly | undefined;
}) {
  if (!anomaly) return null;
  return (
    <p id={id} className="flex gap-1.5 text-caption leading-[18px] text-fg2">
      <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>
        {anomaly.reason}. {NOTE_SUFFIX[anomaly.field]}
      </span>
    </p>
  );
}

/** Contoh data konsumen latihan yang dipakai selama identitas acak. */
function RandomIdentityExample() {
  const [exampleIndex, setExampleIndex] = useState(() =>
    Math.floor(Math.random() * KETIK_CONSUMER_POOL.length),
  );
  const example = KETIK_CONSUMER_POOL[exampleIndex];
  return (
    <section
      aria-labelledby="ketik-identity-example-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <h4
            id="ketik-identity-example-title"
            className="text-label font-semibold text-foreground"
          >
            Contoh identitas acak
          </h4>
          <p className="text-caption leading-[18px] text-fg2">
            Diambil dari {KETIK_CONSUMER_POOL.length} konsumen latihan. NIK
            berakhiran 0000 sehingga tidak pernah sama dengan NIK orang
            sungguhan.
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          onClick={() =>
            setExampleIndex(
              (index) =>
                (index + 1 + Math.floor(Math.random() * 20)) %
                KETIK_CONSUMER_POOL.length,
            )
          }
          className="min-h-[44px]"
        >
          <RefreshCw data-icon="inline-start" />
          Contoh lain
        </Button>
      </div>
      <dl
        aria-live="polite"
        className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-border bg-surface-sunken/50 p-4 sm:grid-cols-2 lg:grid-cols-3"
      >
        {[
          ["Nama", example.name, false],
          ["Kota", example.city, false],
          ["Nomor telepon", example.phone, true],
          ["NIK", example.nik, true],
          ["Email", example.email, false],
          [
            "Tanggal lahir",
            BIRTH_DATE.format(new Date(`${example.birthDate}T00:00:00Z`)),
            false,
          ],
        ].map(([label, value, mono]) => (
          <div key={String(label)} className="flex min-w-0 flex-col gap-0.5">
            <dt className="text-caption text-muted-foreground">{label}</dt>
            <dd
              className={
                mono
                  ? "font-mono text-label font-medium break-all text-foreground"
                  : "text-label font-medium break-words text-foreground"
              }
            >
              {value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface KetikIdentitySectionProps {
  identity: KetikIdentitySettings;
  onChange: (identity: KetikIdentitySettings) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

export function KetikIdentitySection({
  identity,
  onChange,
  container,
}: KetikIdentitySectionProps) {
  const { signatureName, ...consumer } = identity;
  const anomalies = detectKetikIdentityAnomalies(identity);

  const field = (key: keyof typeof consumer) => ({
    className: "min-h-[44px]",
    value: consumer[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({ ...identity, [key]: event.target.value }),
  });
  const note = (key: KetikIdentityAnomalyField) => {
    const anomaly = anomalies.find((item) => item.field === key);
    const id = `ketik-identity-${key}-note`;
    return {
      describedBy: anomaly ? id : undefined,
      element: <AnomalyNote id={id} anomaly={anomaly} />,
    };
  };
  const notes = { city: note("city"), nik: note("nik"), email: note("email") };

  return (
    <SettingsSection
      id="ketik-identity-heading"
      title="Nama dan identitas"
      description="Data yang disebut konsumen di chat, dan nama agen di salam pembuka."
    >
      <SettingsIdentityFields
        id="ketik-identity-mode"
        label="Identitas konsumen"
        identity={consumer}
        onChange={(next) => onChange({ ...next, signatureName })}
        container={container}
        aside={
          <SettingsField
            label="Nama agen di salam pembuka"
            id="ketik-identity-signature-name"
          >
            <SettingsInput
              className="min-h-[44px]"
              id="ketik-identity-signature-name"
              placeholder="Contoh: Fajar"
              value={signatureName}
              onChange={(event) =>
                onChange({ ...identity, signatureName: event.target.value })
              }
            />
          </SettingsField>
        }
        randomPreview={<RandomIdentityExample />}
      >
        <p className="max-w-[60ch] text-label leading-5 text-fg2 md:col-span-2">
          Isian yang dikosongkan tetap diacak. Isi NIK atau email yang sengaja
          salah, atau domisili yang belum spesifik (mis. Jakarta, Lampung),
          untuk melatih agen memverifikasi data.
        </p>
        <SettingsField label="Nama konsumen" id="ketik-identity-display-name">
          <SettingsInput
            id="ketik-identity-display-name"
            placeholder="Contoh: Agus Setiawan"
            {...field("displayName")}
          />
        </SettingsField>
        <SettingsField label="Nomor telepon" id="ketik-identity-phone">
          <SettingsInput
            id="ketik-identity-phone"
            type="tel"
            placeholder="Contoh: 0812..."
            {...field("phoneNumber")}
          />
        </SettingsField>
        <SettingsField label="Kota asal" id="ketik-identity-city">
          <SettingsInput
            id="ketik-identity-city"
            placeholder="Contoh: Jakarta Selatan"
            aria-describedby={notes.city.describedBy}
            {...field("city")}
          />
          {notes.city.element}
        </SettingsField>
        <SettingsField label="NIK" id="ketik-identity-nik">
          <SettingsInput
            id="ketik-identity-nik"
            inputMode="numeric"
            autoComplete="off"
            placeholder="16 digit"
            aria-describedby={notes.nik.describedBy}
            {...field("nik")}
            className="min-h-[44px] font-mono"
          />
          {notes.nik.element}
        </SettingsField>
        <SettingsField label="Alamat email" id="ketik-identity-email">
          <SettingsInput
            id="ketik-identity-email"
            // Bukan type="email": domain yang sengaja salah harus bisa disimpan.
            inputMode="email"
            autoComplete="off"
            placeholder="Contoh: agus.setiawan90@gmail.com"
            aria-describedby={notes.email.describedBy}
            {...field("email")}
          />
          {notes.email.element}
        </SettingsField>
      </SettingsIdentityFields>
    </SettingsSection>
  );
}
