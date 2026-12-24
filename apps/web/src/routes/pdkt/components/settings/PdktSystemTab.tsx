import { sortModelOptionsByRecency } from "@trainers/types";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { DEFAULT_PDKT_MODEL_ID, TEXT_MODELS } from "../../pdktSettings";

export interface PdktSystemTabProps {
  selectedModel: string;
  onModelChange: (model: string) => void;
  enableImageGeneration: boolean;
  onImageGenerationChange: (enabled: boolean) => void;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  dropdownContainer?: HTMLElement | null;
}

const MODEL_OPTIONS = sortModelOptionsByRecency(TEXT_MODELS).map((model) => ({
  value: model.id,
  label:
    model.id === DEFAULT_PDKT_MODEL_ID ? `${model.name} (bawaan)` : model.name,
}));

export function PdktSystemTab({
  selectedModel,
  onModelChange,
  enableImageGeneration,
  onImageGenerationChange,
  dropdownContainer,
}: PdktSystemTabProps) {
  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-3">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <h3 className="text-h3 font-semibold text-foreground">Model AI</h3>
          <p className="text-label leading-5 text-fg2">
            Dipakai untuk membuat email konsumen dan menelaah balasan.
          </p>
        </div>
        <SettingsDropdown
          id="pdkt-model"
          label="Model AI"
          container={dropdownContainer}
          value={selectedModel}
          options={MODEL_OPTIONS}
          onValueChange={onModelChange}
          className="sm:max-w-sm"
        />
      </section>

      <div aria-hidden="true" className="h-px bg-border" />

      <section className="flex items-start justify-between gap-4">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <h3 className="text-h3 font-semibold text-foreground">
            Gambar lampiran
          </h3>
          <p className="text-label leading-5 text-fg2">
            AI membuat gambar pendukung, seperti bukti transfer, bila kasusnya
            perlu. Biaya per sesi jadi lebih tinggi.
          </p>
        </div>
        <SettingsSwitch
          label="Gambar lampiran"
          checked={enableImageGeneration}
          onCheckedChange={onImageGenerationChange}
        />
      </section>
    </div>
  );
}
