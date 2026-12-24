import type { ChangeEvent } from "react";
import { SettingsCharacterSection } from "@/components/settings/SettingsCharacterSection";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import { SettingsIdentityFields } from "@/components/settings/SettingsIdentityFields";
import {
  SettingsField,
  SettingsInput,
} from "@/components/settings/SettingsPrimitives";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import {
  ConsumerDifficulty,
  type TelefunAppSettings,
  type TelefunConsumerType,
} from "../../telefunSettings";
import { getVoicesForModel } from "../../telefunVoiceRegistry";

const DIFFICULTY_LABEL: Record<ConsumerDifficulty, string> = {
  [ConsumerDifficulty.Easy]: "Mudah",
  [ConsumerDifficulty.Medium]: "Sedang",
  [ConsumerDifficulty.Hard]: "Sulit",
  [ConsumerDifficulty.Random]: "Acak",
};

const GENDERS = [
  { value: "random", label: "Acak" },
  { value: "male", label: "Laki-laki" },
  { value: "female", label: "Perempuan" },
] as const;

/** Suara kosong berarti acak; Base UI memakai nilai kosong untuk "belum dipilih". */
const RANDOM_VOICE = "__acak__";

interface TelefunConsumersTabProps {
  draft: TelefunAppSettings;
  onChange: (patch: Partial<TelefunAppSettings>) => void;
  onAddConsumer: () => void;
  onEditConsumer: (consumer: TelefunConsumerType) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

export function TelefunConsumersTab({
  draft,
  onChange,
  onAddConsumer,
  onEditConsumer,
  container,
}: TelefunConsumersTabProps) {
  const identity = draft.identitySettings;
  const { displayName, phoneNumber, city, gender } = identity;
  const updateIdentity = (patch: Partial<typeof identity>) =>
    onChange({ identitySettings: { ...identity, ...patch } });

  const field = (key: "displayName" | "phoneNumber" | "city") => ({
    className: "min-h-[44px]",
    value: identity[key],
    onChange: (event: ChangeEvent<HTMLInputElement>) =>
      updateIdentity({ [key]: event.target.value }),
  });

  return (
    <div className="flex flex-col gap-7">
      <SettingsCharacterSection
        name="telefun-consumer"
        description="Sifat dan gaya bicara konsumen di telepon, berlaku untuk semua skenario."
        randomDescription="Berganti tiap panggilan, jadi peserta tidak bisa menebak."
        characters={draft.consumerTypes}
        difficultyLabel={(consumer) =>
          DIFFICULTY_LABEL[consumer.difficulty ?? ConsumerDifficulty.Medium]
        }
        selectedId={draft.preferredConsumerTypeId}
        onSelect={(preferredConsumerTypeId) =>
          onChange({ preferredConsumerTypeId })
        }
        onAdd={onAddConsumer}
        onEdit={onEditConsumer}
      />
      <SettingsDivider />
      <SettingsSection
        id="telefun-voice-heading"
        title="Suara"
        description="Pilih jenis kelamin dulu untuk menentukan suaranya."
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <SettingsField label="Jenis kelamin" id="telefun-identity-gender">
            <SettingsDropdown
              id="telefun-identity-gender"
              label="Jenis kelamin"
              container={container}
              value={gender}
              options={GENDERS}
              // Suara terikat jenis kelamin, jadi pilihannya diulang.
              onValueChange={(next) =>
                updateIdentity({ gender: next, voiceName: "" })
              }
            />
          </SettingsField>
          {gender !== "random" && (
            <SettingsField label="Suara" id="telefun-identity-voice">
              <SettingsDropdown
                id="telefun-identity-voice"
                label="Suara"
                container={container}
                value={identity.voiceName || RANDOM_VOICE}
                options={[
                  { value: RANDOM_VOICE, label: "Acak sesuai jenis kelamin" },
                  ...getVoicesForModel(draft.telefunModelId, gender).map(
                    (voice) => ({ value: voice, label: voice }),
                  ),
                ]}
                onValueChange={(voice) =>
                  updateIdentity({
                    voiceName: voice === RANDOM_VOICE ? "" : voice,
                  })
                }
              />
            </SettingsField>
          )}
        </div>
      </SettingsSection>
      <SettingsDivider />
      <SettingsSection
        id="telefun-identity-heading"
        title="Nama dan identitas"
        description="Data yang disebut konsumen saat ditanya. Isian yang dikosongkan tetap diacak."
      >
        <SettingsIdentityFields
          id="telefun-identity-mode"
          label="Identitas konsumen"
          identity={{ displayName, phoneNumber, city }}
          onChange={updateIdentity}
          container={container}
        >
          <SettingsField
            label="Nama konsumen"
            id="telefun-identity-display-name"
          >
            <SettingsInput
              id="telefun-identity-display-name"
              placeholder="Contoh: Agus Setiawan"
              {...field("displayName")}
            />
          </SettingsField>
          <SettingsField label="Nomor telepon" id="telefun-identity-phone">
            <SettingsInput
              id="telefun-identity-phone"
              type="tel"
              placeholder="Contoh: 0812..."
              {...field("phoneNumber")}
            />
          </SettingsField>
          <SettingsField label="Kota asal" id="telefun-identity-city">
            <SettingsInput
              id="telefun-identity-city"
              placeholder="Contoh: Jakarta"
              {...field("city")}
            />
          </SettingsField>
        </SettingsIdentityFields>
      </SettingsSection>
    </div>
  );
}
