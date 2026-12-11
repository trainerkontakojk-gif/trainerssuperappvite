import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  TELEFUN_LIVE_MODELS,
  TELEFUN_RETIRED_GEMINI_LIVE_MODELS,
} from "@trainers/types";
import { TelefunSystemTab } from "../routes/telefun/components/settings/TelefunSystemTab";
import { DEFAULT_TELEFUN_SETTINGS } from "../routes/telefun/telefunSettings";

const RETIRED_READINESS = {
  status: "ready" as const,
  openai: { enabled: true, configured: true, ready: true },
};

describe("TelefunSystemTab model list", () => {
  it("shows only selectable live models and no retired WebRTC readiness or transport controls", () => {
    render(
      <TelefunSystemTab
        localSettings={DEFAULT_TELEFUN_SETTINGS}
        setLocalSettings={vi.fn()}
        selectedTelefunModel={DEFAULT_TELEFUN_SETTINGS.telefunModelId}
        setSelectedTelefunModel={vi.fn()}
        providerReadiness={RETIRED_READINESS}
        webRtcCapability={{
          enabled: true,
          allowed: true,
          modelId: "gpt-realtime-2.1",
          transport: "openai-webrtc",
          modelIds: ["gpt-realtime-2.1"],
        }}
      />,
    );

    for (const model of TELEFUN_LIVE_MODELS) {
      expect(screen.getByText(model.name)).toBeInTheDocument();
    }
    // Google shut these down; they stay only for old usage rows.
    for (const model of TELEFUN_RETIRED_GEMINI_LIVE_MODELS) {
      expect(screen.queryByText(model.name)).toBeNull();
    }
    // Server-relay models (#157) may carry an OpenAI name; the retired
    // browser WebRTC models and their readiness panel must not show.
    expect(screen.queryByText(/GPT Realtime|WebRTC|kesiapan/i)).toBeNull();
    expect(screen.getAllByRole("radio").length).toBeGreaterThanOrEqual(
      TELEFUN_LIVE_MODELS.length,
    );
  });

  it("keeps the model selector usable even when retired readiness says ready", () => {
    const setSelected = vi.fn();
    render(
      <TelefunSystemTab
        localSettings={DEFAULT_TELEFUN_SETTINGS}
        setLocalSettings={vi.fn()}
        selectedTelefunModel={DEFAULT_TELEFUN_SETTINGS.telefunModelId}
        setSelectedTelefunModel={setSelected}
        providerReadiness={RETIRED_READINESS}
      />,
    );
    expect(screen.getByRole("radiogroup", { name: "Model AI" })).toBeInTheDocument();
  });
});
