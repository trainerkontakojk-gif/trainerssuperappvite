import { execFileSync } from "node:child_process";

/**
 * Synthetic recording and AI replies for the Telefun scoring flow: one call
 * hears the recording, one text call writes the report. FFmpeg is real, so the
 * recording has to be decodable audio.
 */

/** Agent-style WebM: a tone whose loudness over `t` seconds is `volume`. */
export function agentWebm(volume: string, seconds: number): Buffer {
  return execFileSync(
    "ffmpeg",
    [
      ...["-loglevel", "error", "-f", "lavfi"],
      ...["-i", `sine=frequency=300:duration=${seconds}`],
      ...["-af", `volume='${volume}':eval=frame`],
      ...["-c:a", "libopus", "-f", "webm", "pipe:1"],
    ],
    { maxBuffer: 16 * 1024 * 1024 },
  );
}

/** `spoken` seconds of speech, then half as long near silence. */
export const agentSpeechWebm = (spoken: number) =>
  agentWebm(`if(lt(t,${spoken}),0.5,0.0005)`, spoken * 1.5);

export const TELEFUN_HEARING = {
  intonation: { score: 6, evidence: "Nada datar saat menyebut tagihan." },
  articulation: { score: 8, evidence: "Kata pelunasan terdengar jelas." },
  emotionalTone: {
    score: 7,
    dominant: "tenang",
    evidence: "Sabar saat meminta konsumen menunggu.",
  },
  fillers: ["eh", "anu", "eh"],
};

const text = (label: string) => ({
  verdict: `${label} sudah cukup baik namun masih bisa ditingkatkan lagi.`,
  feedback: `${label} terdengar cukup baik bagi konsumen, tetapi perlu latihan singkat setiap hari.`,
});
export const TELEFUN_REPORT = {
  speakingRate: { score: 2, ...text("Kecepatan") },
  intonation: text("Intonasi"),
  articulation: text("Artikulasi"),
  fillerWords: { score: 10, ...text("Kata pengisi") },
  emotionalTone: text("Nada emosional"),
  highlights: [
    "Agen membuka pemeriksaan dengan sopan.",
    "Agen menjelaskan status data pelunasan.",
    "Agen menutup dengan janji tindak lanjut.",
  ],
  strengths: [
    "Meminta izin sebelum memeriksa.",
    "Menyebut data pelunasan dengan jelas.",
    "Memberi kepastian waktu tindak lanjut.",
  ],
  caseCore: "Tagihan belum berubah setelah dilunasi.",
  consumerPoints: [],
  agentNotes: [],
};

export interface GeminiPayload {
  systemInstruction?: { parts: { text: string }[] };
  contents: {
    parts: { text?: string; inlineData?: { mimeType: string; data: string } }[];
  }[];
  generationConfig: {
    thinkingConfig?: { thinkingLevel: string };
    responseSchema?: { properties: Record<string, unknown> };
  };
}

export const geminiAudio = (payload: GeminiPayload) =>
  payload.contents[0]!.parts.find((part) => part.inlineData)?.inlineData;

export const geminiPrompt = (payload: GeminiPayload) =>
  payload.contents[0]!.parts.find((part) => part.text)?.text ?? "";

export function geminiCallKind(
  payload: GeminiPayload,
): "hearing" | "report" | "other" {
  if (geminiAudio(payload)) return "hearing";
  return "highlights" in
    (payload.generationConfig.responseSchema?.properties ?? {})
    ? "report"
    : "other";
}

export function geminiReply(result: unknown): Response {
  return Response.json({
    candidates: [
      {
        content: {
          role: "model",
          parts: [
            {
              text:
                typeof result === "string" ? result : JSON.stringify(result),
            },
          ],
        },
        finishReason: "STOP",
      },
    ],
    usageMetadata: {
      promptTokenCount: 10,
      candidatesTokenCount: 5,
      totalTokenCount: 15,
    },
  });
}
