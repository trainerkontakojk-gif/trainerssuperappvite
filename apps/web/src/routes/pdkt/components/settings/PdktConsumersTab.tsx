import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import type { PdktConsumerType } from "@trainers/types";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import {
  SettingsField,
  SettingsInput,
} from "@/components/settings/SettingsPrimitives";
import { SettingsRadioCard } from "./SettingsRadioCard";
import type { PdktSettingsDraft } from "./usePdktSettingsDraft";

interface PdktConsumersTabProps {
  draft: PdktSettingsDraft;
  onChange: (patch: Partial<PdktSettingsDraft>) => void;
  onAddConsumer: () => void;
  onEditConsumer: (consumer: PdktConsumerType) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  dropdownContainer?: HTMLElement | null;
}

/** Nilai `difficulty` tersimpan dalam bahasa Inggris; tampilannya satu peta ini. */
const DIFFICULTY_LABELS: Record<string, string> = {
  Easy: "Mudah",
  Medium: "Sedang",
  Hard: "Sulit",
};

const WRITING_STYLES = [
  {
    id: "realistic",
    label: "Realistis",
    description:
      "Seperti email sungguhan: ada salah ketik, huruf kapital, dan bahasa tidak baku.",
    sample: "sy udh LUNAS dr tgl 2 tp msh d tagih trs!!",
  },
  {
    id: "training",
    label: "Rapi",
    description:
      "Bahasa baku dan tertata. Cocok untuk peserta yang baru mulai.",
    sample: "Saya sudah melunasi pinjaman sejak 2 September.",
  },
] as const;

const IDENTITY_MODES = [
  { value: "random", label: "Acak tiap sesi" },
  { value: "custom", label: "Tentukan sendiri" },
] as const;

const MENTION_PATTERNS = [
  { value: "random", label: "Acak" },
  { value: "upfront", label: "Di awal" },
  { value: "middle", label: "Di tengah" },
  { value: "late", label: "Di akhir" },
  { value: "none", label: "Tidak disebut" },
] as const;

const EMPTY_IDENTITY = { senderName: "", bodyName: "", email: "", city: "" };

export function PdktConsumersTab({
  draft,
  onChange,
  onAddConsumer,
  onEditConsumer,
  dropdownContainer,
}: PdktConsumersTabProps) {
  const identity = draft.customIdentity;
  const [identityMode, setIdentityMode] = useState<"random" | "custom">(() =>
    Object.values(identity).some(Boolean) ? "custom" : "random",
  );
  // Isian dipulihkan bila "Acak tiap sesi" terpilih tanpa sengaja.
  const lastIdentity = useRef(identity);

  const changeIdentityMode = (mode: "random" | "custom") => {
    if (mode === identityMode) return;
    if (mode === "random") lastIdentity.current = identity;
    setIdentityMode(mode);
    onChange({
      customIdentity: mode === "random" ? EMPTY_IDENTITY : lastIdentity.current,
    });
  };

  const identityField = (key: keyof typeof identity) => ({
    value: identity[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({ customIdentity: { ...identity, [key]: event.target.value } }),
  });

  return (
    <div className="flex flex-col gap-7">
      <section
        aria-labelledby="pdkt-consumer-heading"
        className="flex flex-col gap-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex max-w-[60ch] flex-col gap-1">
            <h3
              id="pdkt-consumer-heading"
              className="text-h3 font-semibold text-foreground"
            >
              Karakter
            </h3>
            <p className="text-label leading-5 text-fg2">
              Sifat konsumen yang menulis email, berlaku untuk semua skenario.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={onAddConsumer}
            className="min-h-[44px] shrink-0"
          >
            <Plus data-icon="inline-start" />
            Karakter baru
          </Button>
        </div>
        <div
          role="radiogroup"
          aria-labelledby="pdkt-consumer-heading"
          className="grid grid-cols-1 gap-2.5 md:grid-cols-2"
        >
          <SettingsRadioCard
            name="pdkt-consumer"
            title="Acak"
            description="Berganti tiap sesi, jadi peserta tidak bisa menebak."
            selected={draft.globalConsumerTypeId === "random"}
            onSelect={() => onChange({ globalConsumerTypeId: "random" })}
          />
          {draft.consumerTypes.map((consumer) => (
            <SettingsRadioCard
              key={consumer.id}
              name="pdkt-consumer"
              title={consumer.name}
              meta={
                DIFFICULTY_LABELS[consumer.difficulty || "Medium"] ??
                DIFFICULTY_LABELS.Medium
              }
              description={consumer.description}
              selected={draft.globalConsumerTypeId === consumer.id}
              onSelect={() => onChange({ globalConsumerTypeId: consumer.id })}
              action={
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => onEditConsumer(consumer)}
                  aria-label={`Ubah ${consumer.name}`}
                  className="min-h-[44px] min-w-[44px]"
                >
                  Ubah
                </Button>
              }
            />
          ))}
        </div>
      </section>

      <div aria-hidden="true" className="h-px bg-border" />

      <section
        aria-labelledby="pdkt-style-heading"
        className="flex flex-col gap-3"
      >
        <h3
          id="pdkt-style-heading"
          className="text-h3 font-semibold text-foreground"
        >
          Gaya tulisan
        </h3>
        <div
          role="radiogroup"
          aria-labelledby="pdkt-style-heading"
          className="grid grid-cols-1 gap-2.5 md:grid-cols-2"
        >
          {WRITING_STYLES.map((style) => (
            <SettingsRadioCard
              key={style.id}
              name="pdkt-writing-style"
              title={style.label}
              description={style.description}
              selected={draft.writingStyleMode === style.id}
              onSelect={() => onChange({ writingStyleMode: style.id })}
            >
              <span className="mt-1.5 text-caption leading-[18px] text-fg2 italic">
                “{style.sample}”
              </span>
            </SettingsRadioCard>
          ))}
        </div>
      </section>

      <div aria-hidden="true" className="h-px bg-border" />

      <section className="flex flex-col gap-4">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <h3 className="text-h3 font-semibold text-foreground">
            Nama dan identitas
          </h3>
          <p className="text-label leading-5 text-fg2">
            Skenario dengan email tetap tidak memakai karakter dan gaya tulisan,
            hanya nama dan identitas.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="pdkt-identity-mode"
              className="text-caption font-medium text-muted-foreground"
            >
              Identitas pengirim
            </Label>
            <SettingsDropdown
              id="pdkt-identity-mode"
              label="Identitas pengirim"
              container={dropdownContainer}
              value={identityMode}
              options={IDENTITY_MODES}
              onValueChange={changeIdentityMode}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label
              htmlFor="consumer-mention-pattern"
              className="text-caption font-medium text-muted-foreground"
            >
              Nama disebut di email
            </Label>
            <SettingsDropdown
              id="consumer-mention-pattern"
              label="Nama disebut di email"
              container={dropdownContainer}
              value={draft.consumerNameMentionPattern}
              options={MENTION_PATTERNS}
              onValueChange={(consumerNameMentionPattern) =>
                onChange({ consumerNameMentionPattern })
              }
            />
          </div>
          {identityMode === "custom" && (
            <>
              <SettingsField
                label="Nama lengkap"
                id="custom-sender-name"
                helperText="Tampil sebagai nama pengirim email."
              >
                <SettingsInput
                  className="min-h-[44px]"
                  id="custom-sender-name"
                  placeholder="Contoh: Ahmad Fauzi"
                  {...identityField("senderName")}
                />
              </SettingsField>
              <SettingsField
                label="Nama panggilan"
                id="custom-body-name"
                helperText="Dipakai konsumen saat menyebut dirinya."
              >
                <SettingsInput
                  className="min-h-[44px]"
                  id="custom-body-name"
                  placeholder="Contoh: Fauzi"
                  {...identityField("bodyName")}
                />
              </SettingsField>
              <SettingsField label="Alamat email" id="custom-email">
                <SettingsInput
                  className="min-h-[44px]"
                  id="custom-email"
                  type="email"
                  placeholder="nama@email.com"
                  {...identityField("email")}
                />
              </SettingsField>
              <SettingsField label="Kota" id="custom-city">
                <SettingsInput
                  className="min-h-[44px]"
                  id="custom-city"
                  placeholder="Contoh: Jakarta"
                  {...identityField("city")}
                />
              </SettingsField>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
