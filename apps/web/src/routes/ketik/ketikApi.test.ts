import { beforeEach, describe, expect, it, vi } from "vitest";
import type { KetikAppSettings } from "@trainers/types";

const apiMocks = vi.hoisted(() => ({
  getSettings: vi.fn(),
  putSettings: vi.fn(),
  putTemplates: vi.fn(),
  unwrapResponse: vi.fn(),
}));

vi.mock("../../lib/api", async () => {
  const actual =
    await vi.importActual<typeof import("../../lib/api")>("../../lib/api");
  return {
    ...actual,
    ketikClient: {
      settings: {
        $get: apiMocks.getSettings,
        $put: apiMocks.putSettings,
      },
      templates: {
        $put: apiMocks.putTemplates,
      },
    },
    unwrapResponse: apiMocks.unwrapResponse,
  };
});

import { safeWriteKetikSettingsBackup } from "../../lib/settings-contract";
import { ketikApi } from "./ketikApi";

const settings = {
  scenarios: [],
  consumerTypes: [],
  quickTemplates: [],
  activeConsumerTypeId: "random",
  identitySettings: {
    displayName: "",
    signatureName: "",
    phoneNumber: "",
    city: "",
    nik: "",
    email: "",
  },
  selectedModel: "gpt-5.4-mini",
  simulationDuration: 5,
  responsePacingMode: "realistic",
} satisfies KetikAppSettings;

function response(version: string) {
  return { headers: new Headers({ "x-settings-version": version }) };
}

describe("ketik settings persistence boundary", () => {
  beforeEach(() => {
    apiMocks.getSettings.mockReset();
    apiMocks.putSettings.mockReset();
    apiMocks.putTemplates.mockReset();
    apiMocks.unwrapResponse.mockReset();
    vi.unstubAllGlobals();
  });

  it("keeps successful GET/PUT successful when localStorage is unavailable", async () => {
    const serverResponse = response("2026-07-29T08:19:09.000Z");
    apiMocks.getSettings.mockResolvedValue(serverResponse);
    apiMocks.putSettings.mockResolvedValue(
      response("2026-07-30T08:19:09.000Z"),
    );
    apiMocks.unwrapResponse.mockResolvedValue(settings);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("quota", "QuotaExceededError");
      },
    });

    await expect(ketikApi.getSettings("account-a")).resolves.toEqual(settings);
    await expect(
      ketikApi.saveSettings(settings, "account-a"),
    ).resolves.toBeUndefined();

    expect(apiMocks.getSettings).toHaveBeenCalledWith();
    expect(apiMocks.putSettings).toHaveBeenCalledWith(
      { json: settings },
      { headers: { "x-settings-version": "2026-07-29T08:19:09.000Z" } },
    );
  });

  it("does not treat a local backup as a loaded version when GET fails", async () => {
    // 63785527 removed the backup fallback on purpose: a local backup is not
    // proof that the current server settings loaded, so saving must fail closed.
    const storage = new MapStorage();
    const version = "2026-07-29T08:19:09.000Z";
    safeWriteKetikSettingsBackup(storage, "account-a", version, settings);
    vi.stubGlobal("localStorage", storage);
    apiMocks.getSettings.mockRejectedValue(new Error("offline"));
    apiMocks.putSettings.mockResolvedValue(
      response("2026-07-30T08:19:09.000Z"),
    );
    apiMocks.unwrapResponse.mockResolvedValue(settings);

    await expect(ketikApi.getSettings("account-a")).rejects.toThrow("offline");
    await expect(
      ketikApi.saveSettings(settings, "account-a"),
    ).rejects.toMatchObject({ code: "SETTINGS_VERSION_REQUIRED" });
    expect(apiMocks.putSettings).not.toHaveBeenCalled();
  });

  it("fails closed after an initial GET has no trustworthy version", async () => {
    apiMocks.getSettings.mockRejectedValue(new Error("offline"));
    apiMocks.putSettings.mockResolvedValue(
      response("2026-07-30T08:19:09.000Z"),
    );
    apiMocks.unwrapResponse.mockResolvedValue(settings);

    await expect(ketikApi.getSettings("account-a")).rejects.toThrow("offline");
    await expect(
      ketikApi.saveSettings(settings, "account-a"),
    ).rejects.toMatchObject({
      code: "SETTINGS_VERSION_REQUIRED",
      message: expect.stringMatching(/muat ulang.*sinkron/i),
    });
    expect(apiMocks.putSettings).not.toHaveBeenCalled();
  });

  it("sends the global template version and captures the new version", async () => {
    apiMocks.getSettings.mockResolvedValue({
      headers: new Headers({
        "x-settings-version": "2026-07-29T08:19:09.000Z",
        "x-ketik-templates-version": "2026-09-10T10:00:00.000Z",
      }),
    });
    apiMocks.unwrapResponse.mockResolvedValue(settings);
    apiMocks.putTemplates.mockResolvedValue({
      headers: new Headers({
        "x-ketik-templates-version": "2026-09-10T10:01:00.000Z",
      }),
    });

    await ketikApi.getSettings("account-a");
    await expect(ketikApi.saveTemplates(settings.quickTemplates)).resolves.toBeUndefined();

    expect(apiMocks.putTemplates).toHaveBeenCalledWith(
      { json: { templates: settings.quickTemplates } },
      {
        headers: {
          "x-ketik-templates-version": "2026-09-10T10:00:00.000Z",
        },
      },
    );
  });
});

class MapStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length() {
    return this.values.size;
  }

  clear() {
    this.values.clear();
  }

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  key(index: number) {
    return Array.from(this.values.keys())[index] ?? null;
  }

  removeItem(key: string) {
    this.values.delete(key);
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}
