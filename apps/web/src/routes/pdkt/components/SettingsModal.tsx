import { SettingsDialog } from "../../../components/settings/SettingsDialog";
import { usePdktSettingsDraft } from "./settings/usePdktSettingsDraft";
import { PdktSystemTab } from "./settings/PdktSystemTab";
import { PdktScenariosTab } from "./settings/PdktScenariosTab";
import { PdktConsumersTab } from "./settings/PdktConsumersTab";
import { PdktConsumerEditor } from "./settings/PdktConsumerEditor";
import type { PdktScenario, PdktConsumerType } from "@trainers/types";
import {
  TEXT_MODELS,
  type PdktAppSettings as AppSettings,
} from "../pdktSettings";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (newSettings: AppSettings) => Promise<void>;
  defaultScenarios: PdktScenario[];
  defaultConsumerTypes: PdktConsumerType[];
}

export function SettingsModal(props: SettingsModalProps) {
  const {
    activeTab,
    setActiveTab,
    draft,
    updateDraft,
    scenarioForm,
    consumerForm,
    handleSave,
    persistItem,
    handleResetDefaults,
    hasUnsavedChanges,
    isSaving,
    saveError,
    itemSaved,
    discardUnsavedChanges,
  } = usePdktSettingsDraft(props);

  const activeScenarioCount = draft.scenarios.filter(
    (scenario) => scenario.isActive,
  ).length;
  const consumerName =
    draft.consumerTypes.find(
      (consumer) => consumer.id === draft.globalConsumerTypeId,
    )?.name ?? "Acak";
  const styleName =
    draft.writingStyleMode === "realistic" ? "realistis" : "rapi";

  return (
    <SettingsDialog
      isOpen={props.isOpen}
      title="Pengaturan PDKT"
      description="Berlaku untuk sesi berikutnya. Peserta tidak melihat isinya."
      activeTab={activeTab}
      onTabChange={setActiveTab}
      editorOpen={scenarioForm.isOpen || consumerForm.isOpen}
      isSaving={isSaving}
      saveError={saveError}
      itemSaved={itemSaved}
      hasUnsavedChanges={hasUnsavedChanges}
      onSave={() => void handleSave()}
      onDiscard={discardUnsavedChanges}
      onClose={props.onClose}
      resetDescription="Skenario, karakter konsumen, identitas konsumen, gaya tulisan, dan model AI kembali ke bawaan dan langsung disimpan. Skenario dan karakter buatan Anda akan hilang."
      onReset={handleResetDefaults}
      tabs={[
        {
          id: "scenarios",
          label: "Skenario",
          compact: `${activeScenarioCount}/${draft.scenarios.length} aktif`,
          current: `${activeScenarioCount} dari ${draft.scenarios.length} aktif`,
          render: (container) => (
            <PdktScenariosTab
              container={container}
              scenarios={draft.scenarios}
              scenarioForm={scenarioForm}
              onScenariosChange={(scenarios) => updateDraft({ scenarios })}
              persistItem={persistItem}
              isSaving={isSaving}
            />
          ),
        },
        {
          id: "consumers",
          label: "Konsumen",
          compact: consumerName,
          current: `${consumerName}, ${styleName}`,
          render: (container) =>
            consumerForm.isOpen ? (
              <PdktConsumerEditor
                container={container}
                consumerTypes={draft.consumerTypes}
                consumerForm={consumerForm}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            ) : (
              <PdktConsumersTab
                container={container}
                draft={draft}
                onChange={updateDraft}
                onAddConsumer={consumerForm.openAdd}
                onEditConsumer={consumerForm.openEdit}
              />
            ),
        },
        {
          id: "system",
          label: "AI & gambar",
          current:
            TEXT_MODELS.find((model) => model.id === draft.selectedModel)
              ?.name ?? draft.selectedModel,
          render: (container) => (
            <PdktSystemTab
              container={container}
              selectedModel={draft.selectedModel}
              onModelChange={(selectedModel) => updateDraft({ selectedModel })}
              enableImageGeneration={draft.enableImageGeneration}
              onImageGenerationChange={(enableImageGeneration) =>
                updateDraft({ enableImageGeneration })
              }
            />
          ),
        },
      ]}
    />
  );
}
