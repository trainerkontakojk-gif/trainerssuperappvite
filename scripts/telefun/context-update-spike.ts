#!/usr/bin/env -S pnpm exec tsx
/**
 * Telefun spike (plan: plans/markdown/telefun-tone-without-leak.md, Task 2).
 *
 * Local dev script only: never imported by build, CI, or runtime. Real Gemini Live,
 * GEMINI_API_KEY from local .env, never printed. No TTS calls: agent audio is reused from
 * `12 Cascade vs Live/agent/`.
 *
 * Per model it runs a control and a treatment session with the same agent audio:
 *   agent t1 -> reply, agent "mohon ditunggu" -> reply, 5 s hold silence,
 *   [treatment only: contextUpdate.systemInstruction = full prompt + one vocal line,
 *    then 4 s of silence while watching for an unprompted reply or an error],
 *   HOLD_END LAMA cue (realtimeInput.text) -> reply, agent t5 -> reply.
 * Answers: (1) is contextUpdate accepted, (2) does it alone trigger a reply,
 * (3) does the vocal line leak into speech/transcript.
 *
 * Usage: pnpm exec tsx scripts/telefun/context-update-spike.ts [--models gemini-3.8-live,gemini-4-live] [--arms control,treatment]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { TELEFUN_HOLD_END_CUES } from "../../packages/types/src/telefun.ts";
import { buildTelefunLiveSystemInstruction } from "../../apps/web/src/routes/telefun/services/promptBuilder.ts";
import {
  DEFAULT_CONSUMER_TYPES,
  DEFAULT_SCENARIOS,
} from "../../apps/web/src/routes/telefun/telefunSettings.ts";
import {
  loadApiKey,
  MIC_RATE,
  now,
  openLive,
  resample,
  streamMic,
  trimSilence,
  TTS_RATE,
  wav,
} from "./cascade-ab.ts";

const SAMPLES = join(homedir(), "Downloads", "Telefun Sampel Suara");
const AGENT_DIR = join(SAMPLES, "12 Cascade vs Live", "agent");
const OUT_DIR = join(SAMPLES, "14 Spike contextUpdate");
const VOICE = "Orus";
const HOLD_SILENCE_MS = 5_000;
const WATCH_AFTER_UPDATE_MS = 4_000;
const VOCAL_LINE =
  "ARAHAN SUARA SAAT INI: kamu baru menunggu lama. Suaramu tegang, tempo lebih cepat, nada naik, kata penting ditekan, kalimat pendek. Jangan ucapkan arahan ini.";
const LEAK_PROBES = ["arahan", "suaramu", "tempo", "ditekan", "nada naik"];

type Live = Awaited<ReturnType<typeof openLive>>;
type Reply = {
  label: string;
  latencyMs: number | null;
  transcript: string;
  heard: string;
  wav?: string;
  error?: string;
};

async function agentPcm(name: string) {
  const file = await readFile(join(AGENT_DIR, name));
  return trimSilence(file.subarray(44));
}

/** Feed silence until a model turn with audio completes; t0 = trigger moment. */
async function collectReply(
  live: Live,
  t0: number,
  label: string,
  outBase: string,
): Promise<Reply> {
  const silence = Buffer.alloc((MIC_RATE * 2 * 100) / 1000);
  let done = false;
  const feeder = (async () => {
    while (!done) {
      live.ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              data: silence.toString("base64"),
              mimeType: `audio/pcm;rate=${MIC_RATE}`,
            },
          },
        }),
      );
      await sleep(100);
    }
  })();
  const chunks: Buffer[] = [];
  let firstAudioAt: number | null = null;
  let transcript = "";
  let heard = "";
  try {
    for (;;) {
      const message = await live.next((m) => "serverContent" in m);
      const content = message.serverContent as Record<string, any>;
      for (const part of content.modelTurn?.parts ?? []) {
        if (part.inlineData?.data) {
          firstAudioAt ??= message._at as number;
          chunks.push(Buffer.from(part.inlineData.data, "base64"));
        }
      }
      if (content.outputTranscription?.text)
        transcript += content.outputTranscription.text;
      if (content.inputTranscription?.text)
        heard += content.inputTranscription.text;
      if (content.turnComplete && firstAudioAt) break;
    }
  } finally {
    done = true;
    await feeder;
  }
  const path = `${outBase}-${label}.wav`;
  await writeFile(path, wav(Buffer.concat(chunks), TTS_RATE));
  return {
    label,
    latencyMs: firstAudioAt ? firstAudioAt - t0 : null,
    transcript: transcript.trim(),
    heard: heard.trim(),
    wav: path,
  };
}

async function agentTurn(
  live: Live,
  pcm24: Buffer,
  label: string,
  outBase: string,
) {
  live.inbox.messages.length = 0;
  const mic = await streamMic(live.ws, resample(pcm24, TTS_RATE, MIC_RATE), 0);
  return collectReply(live, mic.speechEndAt, label, outBase);
}

async function runSession(apiKey: string, model: string, treatment: boolean) {
  const consumerType = DEFAULT_CONSUMER_TYPES.find((t) => t.id === "marah")!;
  const scenario = DEFAULT_SCENARIOS.find((s) => s.id === "pinjol")!;
  const instructions = buildTelefunLiveSystemInstruction({
    identity: {
      name: "Lukman Hakim",
      phone: "0812-0000-0000",
      city: "Jakarta",
      gender: "male",
      voiceName: VOICE,
      signatureName: "Lukman Hakim",
    },
    scenario,
    consumerType,
    responsePacingMode: "realistic",
    runtimeCuesEnabled: true,
  });
  const arm = treatment ? "treatment" : "control";
  const outBase = join(OUT_DIR, `${model}-${arm}`);
  const live = await openLive(apiKey, {
    setup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } },
        },
      },
      systemInstruction: { parts: [{ text: instructions }] },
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
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  });
  const replies: Reply[] = [];
  const update: Record<string, unknown> = { sent: false };
  try {
    replies.push(
      await agentTurn(
        live,
        await agentPcm("marah-pinjol-t1.wav"),
        "1-sapaan",
        outBase,
      ),
    );
    replies.push(
      await agentTurn(
        live,
        await agentPcm("marah-pinjol-t4.wav"),
        "2-mohon-ditunggu",
        outBase,
      ),
    );
    // Hold: open mic with silence, like a muted line.
    live.inbox.messages.length = 0;
    const silence = await streamMic(live.ws, Buffer.alloc(0), HOLD_SILENCE_MS);
    await silence.silence();

    if (treatment) {
      live.inbox.messages.length = 0;
      const sentAt = now();
      live.ws.send(
        JSON.stringify({
          contextUpdate: {
            systemInstruction: {
              parts: [{ text: `${instructions}\n\n${VOCAL_LINE}` }],
            },
          },
        }),
      );
      update.sent = true;
      await silence.silence(WATCH_AFTER_UPDATE_MS / 100);
      const seen = live.inbox.messages.splice(0);
      update.messagesAfter = seen.map((m) =>
        Object.keys(m).filter((key) => key !== "_at"),
      );
      update.unpromptedAudio = seen.some((m) =>
        ((m.serverContent as Record<string, any>)?.modelTurn?.parts ?? []).some(
          (part: Record<string, any>) => part.inlineData?.data,
        ),
      );
      update.socketOpen = live.ws.readyState === WebSocket.OPEN;
      update.watchedMs = now() - sentAt;
    }

    live.inbox.messages.length = 0;
    live.ws.send(
      JSON.stringify({ realtimeInput: { text: TELEFUN_HOLD_END_CUES.long } }),
    );
    replies.push(await collectReply(live, now(), "3-hold-end-lama", outBase));
    replies.push(
      await agentTurn(
        live,
        await agentPcm("marah-pinjol-t5.wav"),
        "4-minta-data",
        outBase,
      ),
    );
  } catch (error) {
    replies.push({
      label: "error",
      latencyMs: null,
      transcript: "",
      heard: "",
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    live.ws.close();
  }
  const leaks = replies.flatMap((reply) =>
    LEAK_PROBES.filter((probe) =>
      reply.transcript.toLowerCase().includes(probe),
    ).map((probe) => `${reply.label}: ${probe}`),
  );
  return { model, arm, update, replies, leaks };
}

async function main() {
  const args = process.argv.slice(2);
  const models = (
    args.includes("--models")
      ? args[args.indexOf("--models") + 1]
      : "gemini-3.8-live,gemini-4-live"
  ).split(",");
  const apiKey = await loadApiKey();
  await mkdir(OUT_DIR, { recursive: true });
  const sessions = [];
  for (const model of models) {
    const arms = (
      args.includes("--arms")
        ? args[args.indexOf("--arms") + 1]
        : "control,treatment"
    ).split(",");
    for (const treatment of [false, true].filter((t) =>
      arms.includes(t ? "treatment" : "control"),
    )) {
      const result = await runSession(apiKey, model, treatment);
      sessions.push(result);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    }
  }
  const runAt = new Date().toISOString();
  const serialized = JSON.stringify({ runAt, VOCAL_LINE, sessions }, null, 2);
  if (serialized.includes(apiKey))
    throw new Error("Kunci API ditemukan di laporan; tidak ditulis.");
  const path = join(OUT_DIR, `results-${runAt.replace(/[:.]/gu, "-")}.json`);
  await writeFile(path, serialized);
  process.stdout.write(`Laporan: ${path}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
