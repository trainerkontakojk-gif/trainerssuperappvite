import type { PdktConsumerType } from "@trainers/types";
import { Label } from "@/components/ui/label";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import {
  SettingsField,
  SettingsInput,
} from "@/components/settings/SettingsPrimitives";
import { SettingsCharacterSection } from "@/components/settings/SettingsCharacterSection";
import { SettingsIdentityFields } from "@/components/settings/SettingsIdentityFields";
import { SettingsRadioCard } from "@/components/settings/SettingsRadioCard";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import type { PdktSettingsDraft } from "./usePdktSettingsDraft";

interface PdktConsumersTabProps {
  draft: PdktSettingsDraft;
  onChange: (patch: Partial<PdktSettingsDraft>) => void;
  onAddConsumer: () => void;
  onEditConsumer: (consumer: PdktConsumerType) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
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

const MENTION_PATTERNS = [
  { value: "random", label: "Acak" },
  { value: "upfront", label: "Di awal" },
  { value: "middle", label: "Di tengah" },
  { value: "late", label: "Di akhir" },
  { value: "none", label: "Tidak disebut" },
] as const;

export function PdktConsumersTab({
  draft,
  onChange,
  onAddConsumer,
  onEditConsumer,
  container,
}: PdktConsumersTabProps) {
  const identity = draft.customIdentity;

  const identityField = (key: keyof typeof identity) => ({
    value: identity[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) =>
      onChange({ customIdentity: { ...identity, [key]: event.target.value } }),
  });

  return (
    <div className="flex flex-col gap-7">
      <SettingsCharacterSection
        name="pdkt-consumer"
        description="Sifat konsumen yang menulis email, berlaku untuk semua skenario."
        randomDescription="Berganti tiap sesi, jadi peserta tidak bisa menebak."
        characters={draft.consumerTypes}
        difficultyLabel={(consumer) =>
          DIFFICULTY_LABELS[consumer.difficulty || "Medium"] ??
          DIFFICULTY_LABELS.Medium
        }
        selectedId={draft.globalConsumerTypeId}
        onSelect={(globalConsumerTypeId) => onChange({ globalConsumerTypeId })}
        onAdd={onAddConsumer}
        onEdit={onEditConsumer}
      />

      <SettingsDivider />

      <SettingsSection id="pdkt-style-heading" title="Gaya tulisan">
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
      </SettingsSection>

      <SettingsDivider />

      <SettingsSection
        id="pdkt-identity-heading"
        title="Nama dan identitas"
        description="Skenario dengan email tetap tidak memakai karakter dan gaya tulisan, hanya nama dan identitas."
      >
        <SettingsIdentityFields
          id="pdkt-identity-mode"
          label="Identitas pengirim"
          identity={identity}
          onChange={(customIdentity) => onChange({ customIdentity })}
          container={container}
          aside={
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
                container={container}
                value={draft.consumerNameMentionPattern}
                options={MENTION_PATTERNS}
                onValueChange={(consumerNameMentionPattern) =>
                  onChange({ consumerNameMentionPattern })
                }
              />
            </div>
          }
        >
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
        </SettingsIdentityFields>
      </SettingsSection>
    </div>
  );
}
