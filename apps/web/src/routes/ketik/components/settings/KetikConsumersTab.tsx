import type { KetikConsumerType } from "@trainers/types";
import { SettingsCharacterSection } from "@/components/settings/SettingsCharacterSection";
import { SettingsDivider } from "@/components/settings/SettingsSection";
import { KetikIdentitySection } from "./KetikIdentitySection";
import type { KetikSettingsDraft } from "./useKetikSettingsDraft";

interface KetikConsumersTabProps {
  draft: KetikSettingsDraft;
  onChange: (patch: Partial<KetikSettingsDraft>) => void;
  onAddConsumer: () => void;
  onEditConsumer: (consumer: KetikConsumerType) => void;
  container?: HTMLElement | null;
}

export function KetikConsumersTab({
  draft,
  onChange,
  onAddConsumer,
  onEditConsumer,
  container,
}: KetikConsumersTabProps) {
  return (
    <div className="flex flex-col gap-7">
      <SettingsCharacterSection
        name="ketik-consumer"
        description="Sifat dan gaya bicara konsumen di chat, berlaku untuk semua skenario."
        randomDescription="Berganti tiap sesi, jadi peserta tidak bisa menebak."
        characters={draft.consumerTypes}
        difficultyLabel={(consumer) => consumer.difficulty}
        selectedId={draft.activeConsumerTypeId}
        onSelect={(activeConsumerTypeId) => onChange({ activeConsumerTypeId })}
        onAdd={onAddConsumer}
        onEdit={onEditConsumer}
      />
      <SettingsDivider />
      <KetikIdentitySection
        identity={draft.identitySettings}
        onChange={(identitySettings) => onChange({ identitySettings })}
        container={container}
      />
    </div>
  );
}
