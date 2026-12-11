import {
  TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION,
  TELEFUN_TRANSCRIPTION_CONFIG,
} from "@trainers/types";
import type { LiveControlCue } from "../liveControlCues";
import { arrayBufferToBase64, base64ToUint8Array } from "./common";

export function buildTelefunLiveSetupMessage(params: {
  telefunModelId: string;
  voiceName: string;
  systemInstruction: string;
}) {
  return {
    setup: {
      model: `models/${params.telefunModelId}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: params.voiceName },
          },
        },
      },
      systemInstruction: {
        parts: [{ text: params.systemInstruction }],
      },
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
          endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
          prefixPaddingMs: 300,
          silenceDurationMs: 950,
        },
        turnCoverage: "TURN_INCLUDES_ONLY_ACTIVITY",
      },
      inputAudioTranscription: TELEFUN_TRANSCRIPTION_CONFIG,
      outputAudioTranscription: TELEFUN_TRANSCRIPTION_CONFIG,
      sessionResumption: {},
      contextWindowCompression: TELEFUN_GEMINI_CONTEXT_WINDOW_COMPRESSION,
    },
  };
}

export function buildRealtimeAudioMessage(
  buffer: ArrayBuffer,
  sampleRateHz = 16000,
) {
  return {
    realtimeInput: {
      audio: {
        mimeType: `audio/pcm;rate=${sampleRateHz}`,
        data: arrayBufferToBase64(buffer),
      },
    },
  };
}

export function buildAudioStreamEndMessage() {
  return {
    realtimeInput: {
      audioStreamEnd: true,
    },
  };
}

export function buildGeminiControlCueMessage(text: LiveControlCue) {
  return {
    realtimeInput: { text },
  };
}

/** Tone note as a non-final user turn: it shapes the next reply without triggering one. */
export function buildGeminiToneNoteMessage(text: string) {
  return {
    clientContent: {
      turns: [{ role: "user", parts: [{ text }] }],
      turnComplete: false,
    },
  };
}

export function parsePcmSampleRate(
  mimeType: string | undefined,
  fallback = 24000,
): number {
  const match = mimeType?.match(/rate=(\d+)/i);
  const parsed = match ? Number(match[1]) : NaN;
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function extractGeminiInlineAudioChunks(
  message: unknown,
  fallbackSampleRateHz = 24000,
): Array<{
  data: Uint8Array;
  sampleRate: number;
}> {
  const parts = (message as any)?.serverContent?.modelTurn?.parts;
  if (!Array.isArray(parts)) return [];

  return parts
    .map((part) => {
      const inlineData = part?.inlineData;
      if (!inlineData?.data || typeof inlineData.data !== "string") return null;
      return {
        data: base64ToUint8Array(inlineData.data),
        sampleRate: parsePcmSampleRate(
          inlineData.mimeType,
          fallbackSampleRateHz,
        ),
      };
    })
    .filter(Boolean) as Array<{ data: Uint8Array; sampleRate: number }>;
}

export function shouldSendRealtimeAudio(params: {
  wsReady: boolean;
  setupComplete: boolean;
  muted: boolean;
  held: boolean;
}): boolean {
  return (
    params.wsReady && params.setupComplete && !params.muted && !params.held
  );
}
