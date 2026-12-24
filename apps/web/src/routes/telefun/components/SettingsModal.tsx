import { TELEFUN_LIVE_MODELS } from "@trainers/types";
import { SettingsDialog } from "../../../components/settings/SettingsDialog";
import type { TelefunAppSettings } from "../telefunSettings";
import { TelefunConsumerEditor } from "./settings/TelefunConsumerEditor";
import { TelefunConsumersTab } from "./settings/TelefunConsumersTab";
import { TelefunScenarioEditor } from "./settings/TelefunScenarioEditor";
import { TelefunScenariosTab } from "./settings/TelefunScenariosTab";
import { TelefunSystemTab } from "./settings/TelefunSystemTab";
import { useTelefunSettingsDraft } from "./settings/useTelefunSettingsDraft";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: TelefunAppSettings;
  onSave: (newSettings: TelefunAppSettings) => Promise<void>;
}

export function SettingsModal(props: SettingsModalProps) {
  const {
    activeTab,
    setActiveTab,
    draft,
    updateDraft,
    scenarioForm,
    consumerForm,
    selectModel,
    handleSave,
    persistItem,
    handleResetDefaults,
    hasUnsavedChanges,
    isSaving,
    saveError,
    itemSaved,
    discardUnsavedChanges,
  } = useTelefunSettingsDraft(props);

  const activeScenarioCount = draft.scenarios.filter(
    (scenario) => scenario.isActive,
  ).length;
  const consumerName =
    draft.consumerTypes.find(({ id }) => id === draft.preferredConsumerTypeId)
      ?.name ?? "Acak";
  const modelName =
    TELEFUN_LIVE_MODELS.find(({ id }) => id === draft.telefunModelId)?.name ??
    draft.telefunModelId;

  return (
    <SettingsDialog
      isOpen={props.isOpen}
      title="Pengaturan Telefun"
      description="Berlaku untuk panggilan yang Anda mulai berikutnya."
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
      resetDescription="Skenario, karakter konsumen, identitas konsumen, durasi, tempo, dan model AI kembali ke bawaan dan langsung disimpan. Skenario dan karakter buatan Anda akan hilang."
      onReset={handleResetDefaults}
      tabs={[
        {
          id: "scenarios",
          label: "Skenario",
          compact: `${activeScenarioCount}/${draft.scenarios.length} aktif`,
          current: `${activeScenarioCount} dari ${draft.scenarios.length} aktif`,
          render: (container) =>
            scenarioForm.isOpen ? (
              <TelefunScenarioEditor
                container={container}
                scenarios={draft.scenarios}
                scenarioForm={scenarioForm}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            ) : (
              <TelefunScenariosTab
                container={container}
                scenarios={draft.scenarios}
                onScenariosChange={(scenarios) => updateDraft({ scenarios })}
                onAdd={scenarioForm.openAdd}
                onEdit={scenarioForm.openEdit}
              />
            ),
        },
        {
          id: "consumers",
          label: "Konsumen",
          compact: consumerName.split(" & ")[0],
          current: consumerName,
          render: (container) =>
            consumerForm.isOpen ? (
              <TelefunConsumerEditor
                container={container}
                consumerTypes={draft.consumerTypes}
                consumerForm={consumerForm}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            ) : (
              <TelefunConsumersTab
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
          label: "Sesi & AI",
          compact: `${draft.maxCallDuration || 5} menit`,
          current: `${draft.maxCallDuration || 5} menit, ${modelName}`,
          render: (container) => (
            <TelefunSystemTab
              container={container}
              draft={draft}
              onChange={updateDraft}
              onModelChange={selectModel}
              modelWarningReason={
                draft.telefunModelId === props.settings.telefunModelId
                  ? props.settings.telefunModelWarningReason
                  : undefined
              }
            />
          ),
        },
      ]}
    />
  );
}
