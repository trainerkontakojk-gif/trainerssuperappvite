import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PdktScenario, PdktConsumerType } from "@trainers/types";
import type { PdktAppSettings as AppSettings } from "../../pdktSettings";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import { notify } from "../../../../lib/toast";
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

/** Ganti item dengan id yang sama, atau tambahkan di akhir. */
export function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((current) => current.id === item.id)
    ? items.map((current) => (current.id === item.id ? item : current))
    : [...items, item];
}

export function usePdktSettingsDraft({
  settings,
  isOpen,
  onSave,
  onClose,
  defaultScenarios,
  defaultConsumerTypes,
}: UsePdktSettingsDraftProps) {
  const [activeTab, setActiveTab] = useState<PdktSettingsTab>("scenarios");
  const [isSaving, setIsSaving] = useState(false);
  const saveInFlightRef = useRef(false);
  /** Pengaturan yang baru dikirim `persistItem`; draft sudah memuatnya. */
  const persistedRef = useRef<AppSettings | null>(null);
  const saved = useMemo(() => toDraft(settings), [settings]);
  const [draft, setDraft] = useState<PdktSettingsDraft>(saved);

  const updateDraft = useCallback(
    (patch: Partial<PdktSettingsDraft>) =>
      setDraft((previous) => ({ ...previous, ...patch })),
    [],
  );

  const scenarioDefaultValues = useMemo(
    () => ({
      category: "",
      title: "",
      description: "",
      primaryRecipientType: "ojk" as const,
      recipientMode: "single" as const,
      recipientEmails: [] as string[],
      sampleEmailTemplate: {
        subject: "",
        body: "",
      },
      alwaysUseSampleEmail: false,
      isActive: true,
      attachmentImages: [],
    }),
    [],
  );

  const consumerDefaultValues = useMemo(
    () => ({
      name: "",
      description: "",
      difficulty: "Medium" as const,
      tone: "",
      isCustom: true,
    }),
    [],
  );

  const scenarioForm = useCrudForm<PdktScenario>({
    generateId: () => `s-${Date.now()}`,
    defaultValues: scenarioDefaultValues,
    validate: (draft) => !!(draft.title && draft.description && draft.category),
    createItem: (id, draft) => ({
      id,
      ...normalizePdktScenarioDraft(draft),
    }),
  });

  const consumerForm = useCrudForm<PdktConsumerType>({
    generateId: () => `c-${Date.now()}`,
    defaultValues: consumerDefaultValues,
    validate: (draft) => !!(draft.name && draft.description),
    createItem: (id, draft) => ({
      id,
      ...normalizePdktConsumerDraft(draft),
    }),
  });
  const closeScenarioForm = scenarioForm.close;
  const closeConsumerForm = consumerForm.close;

  const resetDraft = useCallback(
    (next: PdktSettingsDraft) => {
      setDraft(next);
      closeScenarioForm();
      closeConsumerForm();
    },
    [closeScenarioForm, closeConsumerForm],
  );

  // Muat ulang draft saat dialog dibuka atau pengaturan tersimpan berganti,
  // kecuali bila pergantian itu berasal dari `persistItem`: draft masih memuat
  // perubahan lain yang belum disimpan.
  useEffect(() => {
    if (!isOpen) return;
    const ownSave = persistedRef.current === settings;
    persistedRef.current = null;
    if (!ownSave) resetDraft(saved);
  }, [isOpen, settings, saved, resetDraft]);

  /** Kirim ke server; galat ditampilkan di sini. True bila tersimpan. */
  const send = async (next: AppSettings): Promise<boolean> => {
    if (saveInFlightRef.current) return false;
    saveInFlightRef.current = true;
    setIsSaving(true);
    try {
      await onSave(next);
      return true;
    } catch (e) {
      console.error(e);
      notify.error(pdktSettingsSaveErrorMessage(e));
      return false;
    } finally {
      saveInFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    if (await send(toSettings(settings, draft))) onClose();
  };

  /**
   * Simpan satu perubahan dari editor skenario atau karakter. `edit` diterapkan
   * ke pengaturan tersimpan terakhir, jadi perubahan lain yang belum disimpan
   * tidak ikut terkirim, lalu ke draft supaya perubahan itu tetap ada.
   */
  const persistItem = async (
    edit: (current: PdktSettingsDraft) => PdktSettingsDraft,
    successMessage: string,
  ): Promise<boolean> => {
    const next = toSettings(settings, edit(saved));
    persistedRef.current = next;
    if (!(await send(next))) {
      persistedRef.current = null;
      return false;
    }
    setDraft(edit);
    notify.success(successMessage);
    return true;
  };

  /** Pulihkan bawaan dan langsung simpan; konfirmasi ada di pemanggil. */
  const handleResetDefaults = async () => {
    const defaults: AppSettings = {
      scenarios: defaultScenarios,
      consumerTypes: defaultConsumerTypes,
      enableImageGeneration: true,
      globalConsumerTypeId: "random",
      selectedModel: DEFAULT_PDKT_MODEL_ID,
      consumerNameMentionPattern: "random",
      writingStyleMode: "training",
      customIdentity: EMPTY_IDENTITY,
    };
    if (await send(defaults)) onClose();
  };

  // Skenario bisa memuat lampiran base64: dibandingkan hanya saat daftarnya
  // berubah, bukan di setiap render atau ketikan.
  const scenariosChanged = useMemo(
    () => JSON.stringify(draft.scenarios) !== JSON.stringify(saved.scenarios),
    [draft.scenarios, saved.scenarios],
  );
  const hasUnsavedChanges =
    scenariosChanged ||
    JSON.stringify({ ...draft, scenarios: null }) !==
      JSON.stringify({ ...saved, scenarios: null }) ||
    scenarioForm.isDirty(draft.scenarios) ||
    consumerForm.isDirty(draft.consumerTypes);

  return {
    activeTab,
    setActiveTab,
    draft,
    updateDraft,
    scenarioForm,
    consumerForm,
    handleSave,
    persistItem,
    handleResetDefaults,
    isSaving,
    hasUnsavedChanges,
    discardUnsavedChanges: () => resetDraft(saved),
  };
}
