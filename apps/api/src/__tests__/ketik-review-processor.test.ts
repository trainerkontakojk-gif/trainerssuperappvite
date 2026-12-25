import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockFrom, mockRpc, mockGenerateGeminiContent } = vi.hoisted(() => ({
  mockFrom: vi.fn(),
  mockRpc: vi.fn(),
  mockGenerateGeminiContent: vi.fn(),
}));

vi.mock("../lib/supabase", () => ({
  createAdminClient: () => ({ from: mockFrom, rpc: mockRpc }),
}));

vi.mock("../lib/gemini", () => ({
  generateGeminiContent: mockGenerateGeminiContent,
}));

vi.mock("../lib/openai", () => ({
  generateOpenAIContent: vi.fn(),
}));

import { processKetikReviewJob } from "../services/ketik/review-processor";

describe("processKetikReviewJob five-dimension contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockGenerateGeminiContent.mockResolvedValue({
      success: true,
      text: JSON.stringify({
        summary: "Agen cukup jelas.",
        strengths: ["Bahasa mudah dipahami."],
        weaknesses: ["Resolusi belum lengkap."],
        coachingFocus: ["Berikan langkah tindak lanjut."],
        scores: {
          final: 82,
          empathy: 80,
          probing: 70,
          resolution: 60,
          typo: 90,
          compliance: 100,
        },
        typos: [],
      }),
    });

    mockFrom.mockImplementation((table: string) => {
      if (table === "ketik_history") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          single: vi.fn().mockResolvedValue({
            data: {
              id: "session-1",
              user_id: "user-1",
              messages: [
                { id: "m1", sender: "agent", text: "Silakan isi form." },
              ],
            },
            error: null,
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    });
    mockRpc.mockResolvedValue({ data: true, error: null });
  });

  it("requests, calculates, and persists all five review dimensions", async () => {
    const result = await processKetikReviewJob("session-1", "lease-token");

    expect(result).toEqual({
      status: "completed",
      scores: {
        final: 80,
        empathy: 80,
        probing: 70,
        resolution: 60,
        typo: 90,
        compliance: 100,
      },
    });
    expect(mockRpc).toHaveBeenCalledWith(
      "settle_ketik_review",
      expect.objectContaining({
        p_session: "session-1",
        p_token: "lease-token",
        p_result: expect.objectContaining({ scores: result.scores }),
      }),
    );

    const options = mockGenerateGeminiContent.mock.calls[0][0];
    expect(options.model).toBe("gemini-3.8-flash");
    expect(options.responseSchema.properties.scores.required).toContain(
      "resolution",
    );
    expect(options.systemInstruction).toContain("Resolusi");
    expect(options.systemInstruction).toContain("Empati & Komunikasi");
    expect(options.systemInstruction).not.toContain(
      "You are an expert Quality Assurance",
    );
    expect(options.systemInstruction).not.toContain("Evaluation Categories");
  });

  it("does not write raw model output to logs when review JSON is invalid", async () => {
    const sensitiveOutput = "INVALID SECRET_TRANSCRIPT_CONTENT";
    mockGenerateGeminiContent.mockResolvedValue({
      success: true,
      text: sensitiveOutput,
    });
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    await expect(
      processKetikReviewJob("session-1", "lease-token"),
    ).rejects.toThrow("AI response JSON tidak valid");

    expect(JSON.stringify(consoleError.mock.calls)).not.toContain(
      sensitiveOutput,
    );
    expect(mockRpc).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
