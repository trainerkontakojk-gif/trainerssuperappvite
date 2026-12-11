import { describe, expect, it } from "vitest";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import {
  buildKetikSettingsForSave,
  coerceKetikModelId,
  getKetikTemplateLayers,
} from "../routes/ketik/components/settings/useKetikSettingsDraft";
import { coercePdktModelId } from "../routes/pdkt/pdktSettings";
import { buildPdktSettingsForSave } from "../routes/pdkt/components/settings/usePdktSettingsDraft";
import { buildTelefunSettingsForSave } from "../routes/telefun/components/settings/useTelefunSettingsDraft";
import { DEFAULT_TELEFUN_SETTINGS } from "../routes/telefun/telefunSettings";
import type { PdktAppSettings } from "../routes/pdkt/pdktSettings";

describe("settings draft commit helpers", () => {
  it("buildKetikSettingsForSave returns a new object and does not mutate localSettings", () => {
    const original = {
      ...DEFAULT_KETIK_SETTINGS,
      scenarios: [
        { ...DEFAULT_KETIK_SETTINGS.scenarios[0], title: "Original" },
      ],
    };
    const nextScenarios = [{ ...original.scenarios[0], title: "Changed" }];

    const result = buildKetikSettingsForSave({
      localSettings: original,
      scenarios: nextScenarios,
      consumerTypes: original.consumerTypes,
      quickTemplates: original.quickTemplates ?? [],
    });

    expect(result).not.toBe(original);
    expect(result.scenarios[0].title).toBe("Changed");
    expect(original.scenarios[0].title).toBe("Original");
  });

  it("separates active personal templates from legacy copies of global templates", () => {
    const globalTemplate = {
      id: "qt-selesai",
      keyword: "selesai",
      content: "Template standar terbaru",
    };
    const legacyCopy = {
      id: "qt-selesai",
      keyword: "selesai",
      content: "Template personal lama",
    };
    const personalTemplate = {
      id: "personal-1",
      keyword: "personal",
      content: "Template pribadi",
    };

    expect(
      getKetikTemplateLayers({
        ...DEFAULT_KETIK_SETTINGS,
        quickTemplates: [globalTemplate, personalTemplate],
        globalQuickTemplates: [globalTemplate],
        personalQuickTemplates: [legacyCopy, personalTemplate],
      }),
    ).toEqual({
      global: [globalTemplate],
      personal: [personalTemplate],
    });
  });

  it("buildKetikSettingsForSave normalizes legacy model selections to the default model", () => {
    const result = buildKetikSettingsForSave({
      localSettings: {
        ...DEFAULT_KETIK_SETTINGS,
        selectedModel: "openrouter/gpt-4o-mini",
      },
      scenarios: DEFAULT_KETIK_SETTINGS.scenarios,
      consumerTypes: DEFAULT_KETIK_SETTINGS.consumerTypes,
      quickTemplates: DEFAULT_KETIK_SETTINGS.quickTemplates ?? [],
    });

    expect(result.selectedModel).toBe("gemini-3.8-flash");
    expect(coerceKetikModelId("deepseek-v4-pro")).toBe("gemini-3.8-flash");
    expect(coerceKetikModelId("deepseek/deepseek-v3")).toBe("gemini-3.8-flash");
    expect(coerceKetikModelId("unknown-model")).toBe(
      DEFAULT_KETIK_SETTINGS.selectedModel,
    );
  });

  it("buildPdktSettingsForSave preserves system fields while replacing collections immutably", () => {
    const original: PdktAppSettings = {
      scenarios: [
        {
          id: "s1",
          category: "A",
          title: "Old",
          description: "D",
          isActive: true,
          recipientMode: "multiple",
          recipientEmails: ["alpha@test.com"],
        },
      ],
      consumerTypes: [
        {
          id: "c1",
          name: "Old",
          description: "D",
          difficulty: "Medium",
          tone: "",
          isCustom: true,
        },
      ],
      enableImageGeneration: true,
      globalConsumerTypeId: "random",
      selectedModel: "gemini-3.1-flash-lite-preview",
      consumerNameMentionPattern: "random",
      writingStyleMode: "training",
      customIdentity: { senderName: "", bodyName: "", email: "", city: "" },
    };

    const result = buildPdktSettingsForSave({
      localSettings: original,
      scenarios: [{ ...original.scenarios[0], title: "New" }],
      consumerTypes: original.consumerTypes,
      system: {
        enableImageGeneration: false,
        globalConsumerTypeId: "c1",
        selectedModel: "gemini-3.1-flash-lite-preview",
        consumerNameMentionPattern: "upfront",
        writingStyleMode: "realistic",
        customIdentity: {
          senderName: "Agent",
          bodyName: "Agent",
          email: "a@b.test",
          city: "Jakarta",
        },
      },
    });

    expect(result).not.toBe(original);
    expect(result.scenarios[0].title).toBe("New");
    expect(result.scenarios[0].recipientMode).toBe("multiple");
    expect(result.scenarios[0].recipientEmails).toEqual(["alpha@test.com"]);
    expect(result.enableImageGeneration).toBe(false);
    expect(original.scenarios[0].title).toBe("Old");
    expect(original.enableImageGeneration).toBe(true);
  });

  it("normalizes scenario identity overrides without retaining blank fields", async () => {
    const { normalizePdktScenarioDraft } =
      await import("../routes/pdkt/components/settings/pdktDraftNormalizers");

    const result = normalizePdktScenarioDraft({
      category: "A",
      title: "Scenario",
      description: "D",
      isActive: true,
      identity: {
        name: "  Scenario Name  ",
        bodyName: "   ",
        email: "scenario@example.com",
        city: " Bandung ",
      },
    });

    expect(result.identity).toEqual({
      name: "Scenario Name",
      email: "scenario@example.com",
      city: "Bandung",
    });
  });

  it("buildPdktSettingsForSave normalizes legacy model selections to the default model", () => {
    const customIdentity = {
      senderName: "",
      bodyName: "",
      email: "",
      city: "",
    };
    const original: PdktAppSettings = {
      scenarios: [],
      consumerTypes: [],
      enableImageGeneration: true,
      globalConsumerTypeId: "random",
      selectedModel: "gemini-3.1-flash-lite",
      consumerNameMentionPattern: "random",
      writingStyleMode: "training",
      customIdentity,
    };

    const result = buildPdktSettingsForSave({
      localSettings: {
        ...original,
        selectedModel: "openai/gpt-4o-mini",
      },
      scenarios: [],
      consumerTypes: [],
      system: {
        enableImageGeneration: true,
        globalConsumerTypeId: "random",
        selectedModel: "openai/gpt-4o-mini",
        consumerNameMentionPattern: "random",
        writingStyleMode: "training",
        customIdentity,
      },
    });

    expect(result.selectedModel).toBe("gemini-3.8-flash");
    expect(coercePdktModelId("deepseek-v4-flash")).toBe("gemini-3.8-flash");
    expect(coercePdktModelId("openrouter/gpt-4o-mini")).toBe("gemini-3.8-flash");
    expect(coercePdktModelId("unknown-model")).toBe("gemini-3.8-flash");
  });

  it("buildTelefunSettingsForSave derives transport from selected model without mutating localSettings", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gemini-3.1-flash-live-preview",
      telefunTransport: "gemini-live" as const,
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gemini-3.1-flash-live-preview",
    });

    expect(result).not.toBe(original);
    expect(result.telefunModelId).toBe("gemini-3.1-flash-live-preview");
    expect(result.telefunTransport).toBe("gemini-live");
    expect(original.telefunTransport).toBe("gemini-live");
  });

  it("normalizes every historical OpenAI model to the canonical Gemini pair", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gpt-realtime-2.1",
      telefunTransport: "openai-audio" as const,
      identitySettings: {
        ...DEFAULT_TELEFUN_SETTINGS.identitySettings,
        gender: "female" as const,
        voiceName: "marin",
      },
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      selectedTelefunTransport: "openai-webrtc",
      providerReadiness: {
        status: "ready",
        openai: { enabled: true, configured: true, ready: true },
      },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe("gemini-live");
    expect(result.identitySettings.voiceName).toBe("");
    expect(original.telefunTransport).toBe("openai-audio");
  });

  it("never persists an OpenAI WebRTC transport, even when capability says enabled", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gpt-realtime-2.1",
      telefunTransport: "openai-audio" as const,
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      selectedTelefunTransport: "openai-webrtc",
      providerReadiness: {
        status: "ready",
        openai: { enabled: true, configured: true, ready: true },
      },
      webRtcCapability: {
        enabled: true,
        allowed: true,
        modelId: "gpt-realtime-2.1",
        transport: "openai-webrtc",
      },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe("gemini-live");
    expect(original.telefunTransport).toBe("openai-audio");
  });

  it("normalizes a crafted WebRTC selection while legacy readiness is unavailable", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gemini-3.1-flash-live-preview",
      telefunTransport: "gemini-live" as const,
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      selectedTelefunTransport: "openai-webrtc",
      providerReadiness: {
        status: "unavailable",
        openai: { enabled: true, configured: false, ready: false },
      },
      webRtcCapability: {
        enabled: true,
        allowed: true,
        modelId: "gpt-realtime-2.1",
        transport: "openai-webrtc",
      },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe("gemini-live");
  });

  it("normalizes a transport-only historical selection", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gpt-realtime-2.1",
      telefunTransport: "openai-audio" as const,
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      selectedTelefunTransport: "openai-webrtc",
      providerReadiness: {
        status: "ready",
        openai: { enabled: true, configured: true, ready: true },
      },
      webRtcCapability: null,
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe("gemini-live");
  });

  it("keeps identity voices Gemini-safe", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      identitySettings: {
        ...DEFAULT_TELEFUN_SETTINGS.identitySettings,
        gender: "female" as const,
        voiceName: "Kore",
      },
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      providerReadiness: {
        status: "ready",
        openai: { enabled: true, configured: true, ready: true },
      },
    });

    expect(result.identitySettings.voiceName).toBe("Kore");
  });

  it("fails closed to Gemini when save receives an unavailable OpenAI selection", () => {
    const result = buildTelefunSettingsForSave({
      localSettings: DEFAULT_TELEFUN_SETTINGS,
      scenarios: DEFAULT_TELEFUN_SETTINGS.scenarios,
      consumerTypes: DEFAULT_TELEFUN_SETTINGS.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      providerReadiness: { status: "unavailable", openai: null },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe(
      DEFAULT_TELEFUN_SETTINGS.telefunTransport,
    );
    expect(result.identitySettings.voiceName).toBe("");
  });

  it("preserves a persisted OpenAI selection while provider readiness is loading", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      telefunModelId: "gpt-realtime-2.1",
      telefunTransport: "openai-audio" as const,
      identitySettings: {
        ...DEFAULT_TELEFUN_SETTINGS.identitySettings,
        voiceName: "marin",
      },
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      providerReadiness: { status: "loading", openai: null },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe("gemini-live");
    expect(result.identitySettings.voiceName).toBe("");
  });

  it("rejects a new OpenAI selection while provider readiness is loading", () => {
    const result = buildTelefunSettingsForSave({
      localSettings: DEFAULT_TELEFUN_SETTINGS,
      scenarios: DEFAULT_TELEFUN_SETTINGS.scenarios,
      consumerTypes: DEFAULT_TELEFUN_SETTINGS.consumerTypes,
      selectedTelefunModel: "gpt-realtime-2.1",
      providerReadiness: { status: "loading", openai: null },
    });

    expect(result.telefunModelId).toBe(DEFAULT_TELEFUN_SETTINGS.telefunModelId);
    expect(result.telefunTransport).toBe(
      DEFAULT_TELEFUN_SETTINGS.telefunTransport,
    );
  });

  it("returns to Gemini's gender-aware random state when switching from OpenAI", () => {
    const original = {
      ...DEFAULT_TELEFUN_SETTINGS,
      identitySettings: {
        ...DEFAULT_TELEFUN_SETTINGS.identitySettings,
        gender: "female" as const,
        voiceName: "cedar",
      },
    };

    const result = buildTelefunSettingsForSave({
      localSettings: original,
      scenarios: original.scenarios,
      consumerTypes: original.consumerTypes,
      selectedTelefunModel: DEFAULT_TELEFUN_SETTINGS.telefunModelId,
    });

    expect(result.identitySettings.voiceName).toBe("");
  });
});
