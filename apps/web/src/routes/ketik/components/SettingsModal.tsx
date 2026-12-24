import type { KetikAppSettings } from "@trainers/types";
import { SettingsDialog } from "../../../components/settings/SettingsDialog";
import { KETIK_PDKT_MODELS } from "../../../lib/aiModels";
import { KetikConsumerEditor } from "./settings/KetikConsumerEditor";
import { KetikConsumersTab } from "./settings/KetikConsumersTab";
import { KetikScenarioEditor } from "./settings/KetikScenarioEditor";
import { KetikScenariosTab } from "./settings/KetikScenariosTab";
import { KetikSystemTab } from "./settings/KetikSystemTab";
import { KetikTemplateEditor } from "./settings/KetikTemplateEditor";
import { KetikTemplateTab } from "./settings/KetikTemplateTab";
import {
  getKetikTemplateLayers,
  useKetikSettingsDraft,
} from "./settings/useKetikSettingsDraft";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: KetikAppSettings;
  onSave: (newSettings: KetikAppSettings) => Promise<void>;
  canManageTemplates: boolean;
  onSaveTemplates: (newSettings: KetikAppSettings) => Promise<void>;
}

export function SettingsModal({
  canManageTemplates,
  ...props
}: SettingsModalProps) {
  const {
    activeTab,
    setActiveTab,
    draft,
    updateDraft,
    scenarioForm,
    consumerForm,
    templateForm,
    templateScope,
    setTemplateScope,
    handleSave,
    persistItem,
    persistTemplate,
    handleResetDefaults,
    hasUnsavedChanges,
    isSaving,
    saveError,
    itemSaved,
    discardUnsavedChanges,
  } = useKetikSettingsDraft(props);

  const templates = getKetikTemplateLayers({ ...draft, quickTemplates: [] });
  const activeScenarioCount = draft.scenarios.filter(
    (scenario) => scenario.isActive,
  ).length;
  const consumerName =
    draft.consumerTypes.find(({ id }) => id === draft.activeConsumerTypeId)
      ?.name ?? "Acak";
  const modelName =
    KETIK_PDKT_MODELS.find(({ id }) => id === draft.selectedModel)?.name ??
    draft.selectedModel;

  return (
    <SettingsDialog
      isOpen={props.isOpen}
      title="Pengaturan KETIK"
      description="Berlaku untuk sesi yang Anda mulai berikutnya."
      activeTab={activeTab}
      onTabChange={setActiveTab}
      editorOpen={
        scenarioForm.isOpen || consumerForm.isOpen || templateForm.isOpen
      }
      isSaving={isSaving}
      saveError={saveError}
      itemSaved={itemSaved}
      hasUnsavedChanges={hasUnsavedChanges}
      onSave={() => void handleSave()}
      onDiscard={discardUnsavedChanges}
      onClose={props.onClose}
      resetDescription="Skenario, karakter konsumen, identitas konsumen, durasi, tempo, dan model AI kembali ke bawaan dan langsung disimpan. Skenario dan karakter buatan Anda akan hilang. Template pribadi tetap tersimpan."
      onReset={handleResetDefaults}
      tabs={[
        {
          id: "scenarios",
          label: "Skenario",
          compact: `${activeScenarioCount}/${draft.scenarios.length} aktif`,
          current: `${activeScenarioCount} dari ${draft.scenarios.length} aktif`,
          render: (container) =>
            scenarioForm.isOpen ? (
              <KetikScenarioEditor
                container={container}
                scenarios={draft.scenarios}
                scenarioForm={scenarioForm}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            ) : (
              <KetikScenariosTab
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
              <KetikConsumerEditor
                container={container}
                consumerTypes={draft.consumerTypes}
                consumerForm={consumerForm}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            ) : (
              <KetikConsumersTab
                container={container}
                draft={draft}
                onChange={updateDraft}
                onAddConsumer={consumerForm.openAdd}
                onEditConsumer={consumerForm.openEdit}
              />
            ),
        },
        {
          id: "templates",
          label: "Template",
          compact: `${templates.personal.length} pribadi`,
          current: `${templates.personal.length} pribadi, ${templates.global.length} standar`,
          render: (container) =>
            templateForm.isOpen ? (
              <KetikTemplateEditor
                container={container}
                scope={templateScope}
                draft={draft}
                templateForm={templateForm}
                persistTemplate={persistTemplate}
                isSaving={isSaving}
              />
            ) : (
              <KetikTemplateTab
                globalTemplates={templates.global}
                personalTemplates={templates.personal}
                canManageTemplates={canManageTemplates}
                onAdd={(scope) => {
                  setTemplateScope(scope);
                  templateForm.openAdd();
                }}
                onEdit={(scope, template) => {
                  setTemplateScope(scope);
                  templateForm.openEdit(template);
                }}
              />
            ),
        },
        {
          id: "system",
          label: "Sesi & AI",
          compact: `${draft.simulationDuration} menit`,
          current: `${draft.simulationDuration} menit, ${modelName}`,
          render: (container) => (
            <KetikSystemTab
              container={container}
              draft={draft}
              onChange={updateDraft}
            />
          ),
        },
      ]}
    />
  );
}
