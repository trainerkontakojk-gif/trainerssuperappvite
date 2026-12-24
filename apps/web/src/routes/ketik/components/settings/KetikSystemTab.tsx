import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import { SettingsDurationField } from "@/components/settings/SettingsDurationField";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import {
  SettingsModelSection,
  SettingsPacingSection,
} from "@/components/settings/SettingsSessionSections";
import { KETIK_PDKT_MODELS } from "../../../../lib/aiModels";
import type { KetikSettingsDraft } from "./useKetikSettingsDraft";

const PACING_MODES = [
  {
    id: "realistic",
    label: "Realistis",
    description: "Jeda mengetik bervariasi seperti orang sungguhan.",
  },
  {
    id: "training_fast",
    label: "Cepat",
    description: "Konsumen membalas lebih cepat, cocok untuk latihan singkat.",
  },
] as const;

export interface KetikSystemTabProps {
  draft: KetikSettingsDraft;
  onChange: (patch: Partial<KetikSettingsDraft>) => void;
  container?: HTMLElement | null;
}

export function KetikSystemTab({
  draft,
  onChange,
  container,
}: KetikSystemTabProps) {
  return (
    <div className="flex flex-col gap-7">
      <SettingsSection
        id="ketik-duration-heading"
        title="Durasi sesi"
        description="Peserta tidak melihat durasi. Saat waktu habis, konsumen menutup chat dengan pesan penutup."
      >
        <SettingsDurationField
          labelledBy="ketik-duration-heading"
          value={draft.simulationDuration}
          onChange={(simulationDuration) => onChange({ simulationDuration })}
        />
      </SettingsSection>
      <SettingsDivider />
      <SettingsPacingSection
        title="Tempo balasan konsumen"
        options={PACING_MODES}
        value={draft.responsePacingMode}
        onChange={(responsePacingMode) => onChange({ responsePacingMode })}
      />
      <SettingsDivider />
      <SettingsModelSection
        description="Model yang memerankan konsumen selama chat."
        models={KETIK_PDKT_MODELS}
        defaultModelId={DEFAULT_KETIK_SETTINGS.selectedModel}
        value={draft.selectedModel}
        onChange={(selectedModel) => onChange({ selectedModel })}
        container={container}
      />
    </div>
  );
}
