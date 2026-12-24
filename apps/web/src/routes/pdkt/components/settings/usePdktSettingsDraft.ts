import { useCallback, useState } from "react";
import type { PdktScenario, PdktConsumerType } from "@trainers/types";
import type { PdktAppSettings as AppSettings } from "../../pdktSettings";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import {
  useSettingsDraft,
  type PersistSettingsItem,
} from "../../../../hooks/useSettingsDraft";
import { DEFAULT_PDKT_MODEL_ID, coercePdktModelId } from "../../pdktSettings";
import {
  normalizePdktConsumerDraft,
  normalizePdktScenarioDraft,
} from "./pdktDraftNormalizers";
import { pdktSettingsSaveErrorMessage } from "../../utils/pdktErrors";

export interface UsePdktSettingsDraftProps {
  settings: AppSettings;
  isOpen: boolean;
  onSave: (newSettings: AppSettings) => Promise<void>;
  onClose: () => void;
  defaultScenarios: PdktScenario[];
  defaultConsumerTypes: PdktConsumerType[];
}

interface PdktSystemDraft {
  enableImageGeneration: boolean;
  globalConsumerTypeId: string;
  selectedModel: string;
  consumerNameMentionPattern: AppSettings["consumerNameMentionPattern"];
  writingStyleMode: AppSettings["writingStyleMode"];
  customIdentity: NonNullable<AppSettings["customIdentity"]>;
}

function normalizePdktScenarioForSave(scenario: PdktScenario): PdktScenario {
  const compatibilityScenario = { ...(scenario as Record<string, unknown>) };
  delete compatibilityScenario.isLicensed;

  return {
    ...compatibilityScenario,
    ...normalizePdktScenarioDraft(scenario),
  } as PdktScenario;
}

export function buildPdktSettingsForSave(params: {
  localSettings: AppSettings;
  scenarios: PdktScenario[];
  consumerTypes: PdktConsumerType[];
  system: PdktSystemDraft;
}): AppSettings {
  return {
    ...params.localSettings,
    scenarios: params.scenarios.map(normalizePdktScenarioForSave),
    consumerTypes: params.consumerTypes,
    enableImageGeneration: params.system.enableImageGeneration,
    globalConsumerTypeId: params.system.globalConsumerTypeId,
    selectedModel: coercePdktModelId(params.system.selectedModel),
    consumerNameMentionPattern: params.system.consumerNameMentionPattern,
    writingStyleMode: params.system.writingStyleMode,
    customIdentity: params.system.customIdentity,
  };
}

/** Semua yang bisa diubah di dialog Pengaturan. */
export interface PdktSettingsDraft extends PdktSystemDraft {
  scenarios: PdktScenario[];
  consumerTypes: PdktConsumerType[];
}

export type PdktSettingsTab = "scenarios" | "consumers" | "system";

const EMPTY_IDENTITY: PdktSystemDraft["customIdentity"] = {
  senderName: "",
  bodyName: "",
  email: "",
  city: "",
};

function toDraft(settings: AppSettings): PdktSettingsDraft {
  return {
    scenarios: settings.scenarios.map(normalizePdktScenarioForSave),
    consumerTypes: settings.consumerTypes,
    enableImageGeneration: settings.enableImageGeneration ?? true,
    globalConsumerTypeId: settings.globalConsumerTypeId || "random",
    selectedModel: coercePdktModelId(settings.selectedModel),
    consumerNameMentionPattern: settings.consumerNameMentionPattern || "random",
    writingStyleMode: settings.writingStyleMode || "training",
    customIdentity: {
      senderName: settings.customIdentity?.senderName || "",
      bodyName: settings.customIdentity?.bodyName || "",
      email: settings.customIdentity?.email || "",
      city: settings.customIdentity?.city || "",
    },
  };
}

function toSettings(
  localSettings: AppSettings,
  draft: PdktSettingsDraft,
): AppSettings {
  return buildPdktSettingsForSave({
    localSettings,
    scenarios: draft.scenarios,
    consumerTypes: draft.consumerTypes,
    system: draft,
  });
}

export type PersistPdktItem = PersistSettingsItem<
  AppSettings,
  PdktSettingsDraft
>;

const SCENARIO_DEFAULTS: Omit<PdktScenario, "id"> = {
  category: "",
  title: "",
  description: "",
  primaryRecipientType: "ojk",
  recipientMode: "single",
  recipientEmails: [],
  sampleEmailTemplate: { subject: "", body: "" },
  alwaysUseSampleEmail: false,
  isActive: true,
  attachmentImages: [],
};

const CONSUMER_DEFAULTS: Omit<PdktConsumerType, "id"> = {
  name: "",
  description: "",
  difficulty: "Medium",
  tone: "",
  isCustom: true,
};

export function usePdktSettingsDraft({
  settings,
  isOpen,
  onSave,
  onClose,
  defaultScenarios,
  defaultConsumerTypes,
}: UsePdktSettingsDraftProps) {
  const [activeTab, setActiveTab] = useState<PdktSettingsTab>("scenarios");

  const scenarioForm = useCrudForm<PdktScenario>({
    generateId: () => `s-${Date.now()}`,
    defaultValues: SCENARIO_DEFAULTS,
    validate: (draft) => !!(draft.title && draft.description && draft.category),
    createItem: (id, draft) => ({
      id,
      ...normalizePdktScenarioDraft(draft),
    }),
  });

  const consumerForm = useCrudForm<PdktConsumerType>({
    generateId: () => `c-${Date.now()}`,
    defaultValues: CONSUMER_DEFAULTS,
    validate: (draft) => !!(draft.name && draft.description),
    createItem: (id, draft) => ({
      id,
      ...normalizePdktConsumerDraft(draft),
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
    errorMessage: pdktSettingsSaveErrorMessage,
    closeEditors,
  });

  return {
    ...core,
    activeTab,
    setActiveTab,
    scenarioForm,
    consumerForm,
    handleResetDefaults: () =>
      restoreDefaults({
        scenarios: defaultScenarios,
        consumerTypes: defaultConsumerTypes,
        enableImageGeneration: true,
        globalConsumerTypeId: "random",
        selectedModel: DEFAULT_PDKT_MODEL_ID,
        consumerNameMentionPattern: "random",
        writingStyleMode: "training",
        customIdentity: EMPTY_IDENTITY,
      }),
    hasUnsavedChanges:
      hasDraftChanges ||
      scenarioForm.isDirty(core.draft.scenarios) ||
      consumerForm.isDirty(core.draft.consumerTypes),
  };
}
