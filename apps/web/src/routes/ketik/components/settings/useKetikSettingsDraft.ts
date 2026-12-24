import { useCallback, useState } from "react";
import type {
  KetikAppSettings,
  KetikConsumerType,
  KetikQuickTemplate,
  KetikScenario,
} from "@trainers/types";
import {
  coerceKetikPdktModelId,
  DEFAULT_KETIK_SETTINGS,
  mergeKetikQuickTemplates,
} from "@trainers/types";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import {
  useSettingsDraft,
  type PersistSettingsItem,
} from "../../../../hooks/useSettingsDraft";
import { getSettingsSaveErrorMessage } from "../../../../lib/settings-contract";
import {
  normalizeKetikConsumerDraft,
  normalizeKetikQuickTemplateDraft,
  normalizeKetikScenarioDraft,
} from "./ketikDraftNormalizers";

export interface UseKetikSettingsDraftProps {
  settings: KetikAppSettings;
  isOpen: boolean;
  onSave: (newSettings: KetikAppSettings) => Promise<void>;
  /** Simpan `globalQuickTemplates`; berlaku untuk semua pengguna. */
  onSaveTemplates: (newSettings: KetikAppSettings) => Promise<void>;
  onClose: () => void;
}

export type KetikSettingsTab =
  "scenarios" | "consumers" | "templates" | "system";

export type KetikTemplateScope = "global" | "personal";

/** `quickTemplates` adalah gabungan kedua lapisan template; dihitung saat menyimpan. */
export interface KetikSettingsDraft extends Omit<
  KetikAppSettings,
  "quickTemplates" | "globalQuickTemplates" | "personalQuickTemplates"
> {
  globalQuickTemplates: KetikQuickTemplate[];
  personalQuickTemplates: KetikQuickTemplate[];
}

export type PersistKetikItem = PersistSettingsItem<
  KetikAppSettings,
  KetikSettingsDraft
>;

export function getKetikTemplateLayers(settings: KetikAppSettings): {
  global: KetikQuickTemplate[];
  personal: KetikQuickTemplate[];
} {
  const storedPersonal = settings.personalQuickTemplates || [];
  const storedPersonalIds = new Set(
    storedPersonal.map((template) => template.id),
  );
  const global =
    settings.globalQuickTemplates ||
    (settings.quickTemplates || []).filter(
      (template) => !storedPersonalIds.has(template.id),
    );
  const globalIds = new Set(global.map((template) => template.id));
  const globalKeywords = new Set(
    global.map((template) => template.keyword.trim().toLowerCase()),
  );
  const personal = storedPersonal.filter(
    (template) =>
      !globalIds.has(template.id) &&
      !globalKeywords.has(template.keyword.trim().toLowerCase()),
  );
  return {
    global,
    personal,
  };
}

function toDraft(settings: KetikAppSettings): KetikSettingsDraft {
  const { quickTemplates: _, ...rest } = settings;
  const identity = settings.identitySettings;
  return {
    ...rest,
    selectedModel: coerceKetikPdktModelId(settings.selectedModel),
    globalQuickTemplates: getKetikTemplateLayers(settings).global,
    personalQuickTemplates: settings.personalQuickTemplates || [],
    identitySettings: {
      displayName: identity.displayName || "",
      signatureName: identity.signatureName || "",
      phoneNumber: identity.phoneNumber || "",
      city: identity.city || "",
      nik: identity.nik || "",
      email: identity.email || "",
    },
  };
}

function toSettings(
  _settings: KetikAppSettings,
  draft: KetikSettingsDraft,
): KetikAppSettings {
  return {
    ...draft,
    quickTemplates: mergeKetikQuickTemplates(
      draft.globalQuickTemplates,
      draft.personalQuickTemplates,
    ),
  };
}

const saveErrorMessage = (error: unknown) =>
  getSettingsSaveErrorMessage(error, "Gagal menyimpan pengaturan.");

const SCENARIO_DEFAULTS: Omit<KetikScenario, "id"> = {
  category: "",
  title: "",
  description: "",
  script: "",
  isActive: true,
  images: [],
};

const CONSUMER_DEFAULTS: Omit<KetikConsumerType, "id"> = {
  name: "",
  description: "",
  difficulty: "Sedang",
  isCustom: true,
};

const TEMPLATE_DEFAULTS: Omit<KetikQuickTemplate, "id"> = {
  keyword: "",
  content: "",
};

export function useKetikSettingsDraft({
  settings,
  isOpen,
  onSave,
  onSaveTemplates,
  onClose,
}: UseKetikSettingsDraftProps) {
  const [activeTab, setActiveTab] = useState<KetikSettingsTab>("scenarios");
  const [templateScope, setTemplateScope] =
    useState<KetikTemplateScope>("personal");

  const scenarioForm = useCrudForm<KetikScenario>({
    generateId: () => `s-${Date.now()}`,
    defaultValues: SCENARIO_DEFAULTS,
    validate: (draft) => !!(draft.title && draft.description && draft.category),
    createItem: (id, draft) => ({ id, ...normalizeKetikScenarioDraft(draft) }),
  });
  const consumerForm = useCrudForm<KetikConsumerType>({
    generateId: () => `c-${Date.now()}`,
    defaultValues: CONSUMER_DEFAULTS,
    validate: (draft) => !!(draft.name && draft.description),
    createItem: (id, draft) => ({ id, ...normalizeKetikConsumerDraft(draft) }),
  });
  const templateForm = useCrudForm<KetikQuickTemplate>({
    generateId: () => `qt-${Date.now()}`,
    defaultValues: TEMPLATE_DEFAULTS,
    validate: (draft) => !!(draft.keyword && draft.content),
    createItem: (id, draft) => ({
      id,
      ...normalizeKetikQuickTemplateDraft(draft),
    }),
  });
  const closeScenarioForm = scenarioForm.close;
  const closeConsumerForm = consumerForm.close;
  const closeTemplateForm = templateForm.close;
  const closeEditors = useCallback(() => {
    closeScenarioForm();
    closeConsumerForm();
    closeTemplateForm();
  }, [closeScenarioForm, closeConsumerForm, closeTemplateForm]);

  const { restoreDefaults, hasDraftChanges, persistItem, ...core } =
    useSettingsDraft({
      settings,
      isOpen,
      toDraft,
      toSettings,
      onSave,
      onClose,
      errorMessage: saveErrorMessage,
      closeEditors,
    });
  const { draft } = core;

  /** Template standar punya penyimpanan sendiri, terpisah dari akun ini. */
  const persistTemplate: PersistKetikItem = (edit, successMessage) =>
    persistItem(
      edit,
      successMessage,
      templateScope === "global" ? onSaveTemplates : onSave,
    );

  return {
    ...core,
    persistItem,
    persistTemplate,
    activeTab,
    setActiveTab,
    scenarioForm,
    consumerForm,
    templateForm,
    templateScope,
    setTemplateScope,
    /** Template pribadi tetap tersimpan. */
    handleResetDefaults: () =>
      restoreDefaults({
        ...DEFAULT_KETIK_SETTINGS,
        globalQuickTemplates: settings.globalQuickTemplates,
        personalQuickTemplates: settings.personalQuickTemplates,
        quickTemplates: settings.quickTemplates,
      }),
    hasUnsavedChanges:
      hasDraftChanges ||
      scenarioForm.isDirty(draft.scenarios) ||
      consumerForm.isDirty(draft.consumerTypes) ||
      templateForm.isDirty(
        templateScope === "global"
          ? draft.globalQuickTemplates
          : draft.personalQuickTemplates,
      ),
  };
}
