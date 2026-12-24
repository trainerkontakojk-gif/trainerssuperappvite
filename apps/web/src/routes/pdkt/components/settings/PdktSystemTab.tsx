import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import { SettingsModelSection } from "@/components/settings/SettingsSessionSections";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { DEFAULT_PDKT_MODEL_ID, TEXT_MODELS } from "../../pdktSettings";

export interface PdktSystemTabProps {
  selectedModel: string;
  onModelChange: (model: string) => void;
  enableImageGeneration: boolean;
  onImageGenerationChange: (enabled: boolean) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

export function PdktSystemTab({
  selectedModel,
  onModelChange,
  enableImageGeneration,
  onImageGenerationChange,
  container,
}: PdktSystemTabProps) {
  return (
    <div className="flex flex-col gap-7">
      <SettingsModelSection
        description="Dipakai untuk membuat email konsumen dan menelaah balasan."
        models={TEXT_MODELS}
        defaultModelId={DEFAULT_PDKT_MODEL_ID}
        value={selectedModel}
        onChange={onModelChange}
        container={container}
      />

      <SettingsDivider />

      <SettingsSection
        id="pdkt-image-heading"
        title="Gambar lampiran"
        description="AI membuat gambar pendukung, seperti bukti transfer, bila kasusnya perlu. Biaya per sesi jadi lebih tinggi."
        action={
          <SettingsSwitch
            label="Gambar lampiran"
            checked={enableImageGeneration}
            onCheckedChange={onImageGenerationChange}
          />
        }
      />
    </div>
  );
}
