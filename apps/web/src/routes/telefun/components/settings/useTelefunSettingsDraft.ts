import { useCallback, useState } from "react";
import { TELEFUN_GEMINI_LIVE_TRANSPORT } from "@trainers/types";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import {
  useSettingsDraft,
  type PersistSettingsItem,
} from "../../../../hooks/useSettingsDraft";
import {
  TelefunAppSettings as AppSettings,
  TelefunScenario as Scenario,
  TelefunConsumerType as ConsumerType,
  ConsumerDifficulty,
  coerceIdentityVoiceForModel,
  normalizeTelefunBrowserSelection,
  normalizeTelefunConsumerDifficulty,
  telefunSettingsDefaults,
} from "../../telefunSettings";
import {
  normalizeTelefunConsumerDraft,
  normalizeTelefunScenarioDraft,
} from "./telefunDraftNormalizers";

interface UseTelefunSettingsDraftProps {
  settings: AppSettings;
  isOpen: boolean;
  onSave: (newSettings: AppSettings) => Promise<void>;
  onClose: () => void;
}

export type TelefunSettingsTab = "scenarios" | "consumers" | "system";

export type PersistTelefunItem = PersistSettingsItem<AppSettings, AppSettings>;

export function buildTelefunSettingsForSave(params: {
  localSettings: AppSettings;
  scenarios: Scenario[];
  consumerTypes: ConsumerType[];
  selectedTelefunModel: string;
  selectedTelefunTransport?: AppSettings["telefunTransport"];
}): AppSettings {
  const selectedModel = normalizeTelefunBrowserSelection(
    params.selectedTelefunModel,
    params.selectedTelefunTransport ?? params.localSettings.telefunTransport,
  );
  const persistedTransport = TELEFUN_GEMINI_LIVE_TRANSPORT;

  const settingsToSave = {
    ...params.localSettings,
    scenarios: params.scenarios,
    consumerTypes: params.consumerTypes.map(normalizeTelefunConsumerDifficulty),
    telefunTransport: persistedTransport,
    telefunModelId: selectedModel.model.id,
    voiceName: coerceIdentityVoiceForModel({
      modelId: selectedModel.model.id,
      voiceName: params.localSettings.voiceName,
      gender: params.localSettings.identitySettings.gender,
    }),
    identitySettings: {
      ...params.localSettings.identitySettings,
      voiceName: coerceIdentityVoiceForModel({
        modelId: selectedModel.model.id,
        voiceName: params.localSettings.identitySettings.voiceName,
        gender: params.localSettings.identitySettings.gender,
      }),
    },
  };
  delete settingsToSave.telefunModelWarningReason;
  delete (settingsToSave as unknown as Record<string, unknown>)
    .simulationChallengeTypes;
  delete (settingsToSave as unknown as Record<string, unknown>)
    .realisticModeEnabled;
  delete (settingsToSave as unknown as Record<string, unknown>)
    .realisticModeDisruptionTypes;
  delete (settingsToSave as unknown as Record<string, unknown>)
    .systemInstruction;
  return settingsToSave;
}

/** Draft memakai bentuk yang sama dengan yang disimpan. */
function toDraft(settings: AppSettings): AppSettings {
  return buildTelefunSettingsForSave({
    localSettings: settings,
    scenarios: settings.scenarios,
    consumerTypes: settings.consumerTypes,
    selectedTelefunModel: settings.telefunModelId,
  });
}

const toSettings = (_settings: AppSettings, draft: AppSettings) =>
  toDraft(draft);

const saveErrorMessage = () => "Pengaturan belum tersimpan. Coba Simpan lagi.";

const SCENARIO_DEFAULTS: Omit<Scenario, "id"> = {
  category: "",
  title: "",
  instruction: "",
  script: "",
  isActive: true,
};

const CONSUMER_DEFAULTS: Omit<ConsumerType, "id"> = {
  name: "",
  description: "",
  difficulty: ConsumerDifficulty.Medium,
  gender: "random",
};

export function useTelefunSettingsDraft({
  settings,
  isOpen,
  onSave,
  onClose,
}: UseTelefunSettingsDraftProps) {
  const [activeTab, setActiveTab] = useState<TelefunSettingsTab>("scenarios");

  const scenarioForm = useCrudForm<Scenario>({
    generateId: () => `s-${Date.now()}`,
    defaultValues: SCENARIO_DEFAULTS,
    validate: (draft) => !!(draft.title && draft.instruction && draft.category),
    createItem: (id, draft) => ({
      id,
      ...normalizeTelefunScenarioDraft(draft),
    }),
  });
  const consumerForm = useCrudForm<ConsumerType>({
    generateId: () => `c-${Date.now()}`,
    defaultValues: CONSUMER_DEFAULTS,
    validate: (draft) => !!(draft.name && draft.description),
    createItem: (id, draft) => ({
      id,
      ...normalizeTelefunConsumerDraft(draft),
    }),
  });
  const closeScenarioForm = scenarioForm.close;
  const closeConsumerForm = consumerForm.close;
  const closeEditors = useCallback(() => {
    closeScenarioForm();
    closeConsumerForm();
  }, [closeScenarioForm, closeConsumerForm]);

  const { restoreDefaults, hasDraftChanges, ...core } = useSettingsDraft({
    settings,
    isOpen,
    toDraft,
    toSettings,
    onSave,
    onClose,
    errorMessage: saveErrorMessage,
    closeEditors,
  });
  const { draft, updateDraft } = core;

  /** Suara yang tidak dimiliki model baru kembali ke acak. */
  const selectModel = (modelId: string) => {
    const { model, transport } = normalizeTelefunBrowserSelection(modelId);
    updateDraft({
      telefunModelId: model.id,
      telefunTransport: transport,
      identitySettings: {
        ...draft.identitySettings,
        voiceName: coerceIdentityVoiceForModel({
          modelId: model.id,
          voiceName: draft.identitySettings.voiceName,
          gender: draft.identitySettings.gender,
        }),
      },
    });
  };

  return {
    ...core,
    activeTab,
    setActiveTab,
    scenarioForm,
    consumerForm,
    selectModel,
    handleResetDefaults: () => restoreDefaults(telefunSettingsDefaults(settings)),
    hasUnsavedChanges:
      hasDraftChanges ||
      scenarioForm.isDirty(draft.scenarios) ||
      consumerForm.isDirty(draft.consumerTypes),
  };
}
