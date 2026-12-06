#!/usr/bin/env -S pnpm exec tsx
/**
 * Telefun cascade spike (plan: plans/markdown/telefun-cascade-tts-experiment.md, Task 0).
 *
 * Local dev script only: never imported by build, CI, or runtime. It calls the real
 * Gemini API with GEMINI_API_KEY from the local .env/.env.local and never prints it.
 *
 * Per conversation it plays the same fixed agent utterances (TTS Puck, generated once and
 * cached) in real time to:
 *   cascade: gemini-3.5-transcribe-live (hybrid VAD) -> gemini-4-neon (thinking LOW, SSE)
 *            -> gemini-3.8-flash-tts (SSE, first clause first)
 *   live:    gemini-3.8-live native audio with the product VAD settings
 * and records "end of agent speech -> first consumer audio" per turn plus stage timings.
 *
 * Usage: pnpm exec tsx scripts/telefun/cascade-ab.ts [--arms cascade,live] [--conv <id>] [--turns <n>] [--out <dir>]
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import process from "node:process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildTelefunLiveSystemInstruction } from "../../apps/web/src/routes/telefun/services/promptBuilder.ts";
import {
  DEFAULT_CONSUMER_TYPES,
  DEFAULT_SCENARIOS,
} from "../../apps/web/src/routes/telefun/telefunSettings.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const API = "https://generativelanguage.googleapis.com";
const WS_URL = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent`;
const STT_MODEL = "gemini-3.5-transcribe-live";
const LLM_MODEL = "gemini-4-neon";
const LLM_THINKING = "LOW";
const TTS_MODEL = "gemini-3.8-flash-tts";
const LIVE_MODEL = "gemini-3.8-live";
const AGENT_VOICE = "Puck";
export const TTS_RATE = 24_000;
export const MIC_RATE = 16_000;
const CHUNK_MS = 100;
const CLIENT_VAD_HANGOVER_MS = 500; // product would use a client VAD; we model its hangover
const LIVE_VAD_SILENCE_MS = 950; // DEFAULT_VAD_SILENCE_MS in GeminiLiveAdapter.ts
const TTS_PER_MINUTE = 10;
const TURN_TIMEOUT_MS = 60_000;

const CUSTOM_VOCABULARY = [
  "OJK",
  "IASC",
  "SLIK",
  "iasj.ojk.go.id",
  "Kontak OJK 157",
  "pinjol",
  "AFPI",
  "Satgas PASTI",
  "KPR",
  "BI checking",
  "debt collector",
  "WhatsApp",
];

const TAG_WHITELIST: Record<string, string[]> = {
  marah: ["sigh", "exhale", "short pause"],
  pasrah: ["sniffle", "sob", "whimper", "long pause", "short pause"],
};
const DEFAULT_TAGS = ["short pause", "long pause"];

type Conversation = {
  id: string;
  consumerTypeId: string;
  scenarioId: string;
  gender: "male" | "female";
  name: string;
  voice: string;
  agentTurns: string[];
};

const CONVERSATIONS: Conversation[] = [
  {
    id: "marah-pinjol",
    consumerTypeId: "marah",
    scenarioId: "pinjol",
    gender: "male",
    name: "Lukman Hakim",
    voice: "Orus",
    agentTurns: [
      "Selamat siang, terima kasih sudah menghubungi Kontak OJK 157, dengan Andi, ada yang bisa saya bantu?",
      "Baik Bapak, mohon maaf atas ketidaknyamanannya. Boleh saya tahu sejak kapan Bapak menerima tagihan tersebut?",
      "Apakah Bapak pernah mengajukan pinjaman atau menerima dana dari aplikasi tersebut?",
      "Baik, mohon ditunggu sebentar ya Pak, saya cek terlebih dahulu.",
      "Terima kasih sudah menunggu Pak. Kami akan bantu, untuk itu kami perlu nama aplikasi dan nomor penagihnya.",
      "Saya paham Bapak kesal. Bapak tidak wajib membayar pinjaman yang tidak pernah Bapak ajukan, dan pengaduan bisa disampaikan lewat iasj.ojk.go.id.",
      "Saya bantu catat pengaduannya sekarang ya Pak, dan Bapak akan menerima nomor tiket melalui email.",
    ],
  },
  {
    id: "pasrah-asuransi",
    consumerTypeId: "pasrah",
    scenarioId: "asuransi",
    gender: "female",
    name: "Siti Rahayu",
    voice: "Kore",
    agentTurns: [
      "Selamat pagi, Kontak OJK 157 dengan Andi, ada yang bisa saya bantu Ibu?",
      "Baik Ibu, saya turut prihatin. Boleh diceritakan klaim apa yang ditolak?",
      "Apakah di email penolakannya disebutkan alasan atau dokumen yang kurang?",
      "Saya mengerti ini berat untuk Ibu. Pelan-pelan saja, saya dengarkan.",
      "Ibu berhak meminta penjelasan tertulis dari perusahaan asuransi tentang dasar penolakannya.",
      "Kalau jawaban perusahaan tidak memuaskan, Ibu bisa mengajukan pengaduan ke OJK dengan melampirkan polis dan surat penolakan.",
      "Apakah ada lagi yang bisa saya bantu, Ibu?",
    ],
  },
  {
    id: "kritis-kartu-kredit",
    consumerTypeId: "kritis",
    scenarioId: "kartu-kredit",
    gender: "female",
    name: "Dewi Lestari",
    voice: "Aoede",
    agentTurns: [
      "Selamat sore, Kontak OJK 157 dengan Andi, ada yang bisa dibantu?",
      "Baik Ibu, biaya administrasi tersebut muncul di tagihan bulan ini ya?",
      "Untuk biaya kartu kredit, penerbit wajib menginformasikan perubahan biaya kepada nasabah sebelumnya.",
      "Mohon ditunggu sebentar Ibu, saya cek ketentuannya.",
      "Terima kasih sudah menunggu. Ibu dapat meminta rincian biaya tersebut langsung kepada penerbit kartu.",
      "Kalau penerbit tidak memberi jawaban dalam waktu yang ditentukan, Ibu bisa menyampaikan pengaduan ke OJK.",
      "Baik Ibu, ada lagi yang ingin ditanyakan?",
    ],
  },
];

const CASCADE_OUTPUT_CONTRACT = (tags: string[]) => `

FORMAT JAWABAN (wajib):
Baris pertama: STYLE: <arahan akting singkat dalam bahasa Indonesia, tanpa tanda kutip>
Baris berikutnya: ucapanmu sebagai konsumen, satu sampai tiga kalimat pendek. Boleh memakai tag suara dari daftar ini saja: ${tags.map((tag) => `<${tag}>`).join(" ")}.
Jangan menulis tag lain, jangan menulis narasi, jangan menyebut kata STYLE atau tag dengan kata-kata.`;

// ---------------------------------------------------------------- utilities

export async function loadApiKey(): Promise<string> {
  const fromEnv = process.env.GEMINI_API_KEY?.trim();
  if (fromEnv) return fromEnv;
  for (const file of [".env.local", ".env"]) {
    const path = join(REPO_ROOT, file);
    if (!existsSync(path)) continue;
    for (const line of (await readFile(path, "utf8")).split(/\r?\n/u)) {
      const match = line.match(
        /^\s*(?:export\s+)?GEMINI_API_KEY\s*=\s*(.*?)\s*$/u,
      );
      if (match?.[1]) return match[1].replace(/^['"]|['"]$/gu, "");
    }
  }
  throw new Error("GEMINI_API_KEY tidak ditemukan di environment lokal.");
}

export const now = () => performance.now();

export function wav(pcm: Buffer, rate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

export function resample(pcm: Buffer, from: number, to: number): Buffer {
  const input = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  const outLength = Math.floor((input.length * to) / from);
  const out = Buffer.alloc(outLength * 2);
  for (let i = 0; i < outLength; i += 1) {
    const pos = (i * from) / to;
    const left = Math.floor(pos);
    const right = Math.min(left + 1, input.length - 1);
    const frac = pos - left;
    out.writeInt16LE(
      Math.round(input[left] * (1 - frac) + input[right] * frac),
      i * 2,
    );
  }
  return out;
}

/** Trim leading/trailing near-silence so "end of speech" is the last voiced sample. */
export function trimSilence(pcm: Buffer, threshold = 300): Buffer {
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  let start = 0;
  let end = samples.length - 1;
  while (start < samples.length && Math.abs(samples[start]) < threshold)
    start += 1;
  while (end > start && Math.abs(samples[end]) < threshold) end -= 1;
  return Buffer.from(pcm.subarray(start * 2, (end + 1) * 2));
}

function quantile(values: number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  const high = Math.ceil(index);
  return sorted[low] + (sorted[high] - sorted[low]) * (index - low);
}

async function* sseEvents(response: Response): AsyncGenerator<unknown> {
  if (!response.body) throw new Error("Respons tanpa body stream.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  const parse = (frame: string) => {
    const data = frame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data || data === "[DONE]") return undefined;
    try {
      return JSON.parse(data) as unknown;
    } catch {
      return undefined;
    }
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    pending += decoder.decode(value, { stream: true }).replace(/\r\n/gu, "\n");
    let boundary = pending.indexOf("\n\n");
    while (boundary >= 0) {
      const event = parse(pending.slice(0, boundary));
      if (event !== undefined) yield event;
      pending = pending.slice(boundary + 2);
      boundary = pending.indexOf("\n\n");
    }
  }
  const tail = parse(pending + decoder.decode());
  if (tail !== undefined) yield tail;
}

// ---------------------------------------------------------------- TTS

const ttsStarts: number[] = [];
async function ttsSlots(needed: number) {
  for (;;) {
    const cutoff = Date.now() - 60_000;
    while (ttsStarts.length && ttsStarts[0] < cutoff) ttsStarts.shift();
    if (ttsStarts.length + needed <= TTS_PER_MINUTE) return;
    await sleep(ttsStarts[0] - cutoff + 50);
  }
}

type TtsResult = { pcm: Buffer; firstAudioAt: number | null; usage?: unknown };

async function tts(
  apiKey: string,
  text: string,
  style: string,
  voice: string,
  signal?: AbortSignal,
): Promise<TtsResult> {
  ttsStarts.push(Date.now());
  const response = await fetch(`${API}/v1beta/interactions`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify({
      model: TTS_MODEL,
      input: [
        {
          type: "user_input",
          content: [
            {
              type: "text",
              text,
              annotations: style ? [{ type: "speech_metadata", style }] : [],
            },
          ],
        },
      ],
      response_format: {
        type: "audio",
        mime_type: "audio/l16",
        sample_rate: TTS_RATE,
      },
      generation_config: { speech_config: [{ voice }] },
      stream: true,
    }),
    signal: signal ?? AbortSignal.timeout(90_000),
  });
  if (!response.ok) {
    const body = (await response.text()).slice(0, 300);
    throw new Error(`TTS HTTP ${response.status}: ${body}`);
  }
  const chunks: Buffer[] = [];
  let firstAudioAt: number | null = null;
  let usage: unknown;
  for await (const event of sseEvents(response)) {
    const record = event as Record<string, unknown>;
    const kind = record.event_type ?? record.event ?? record.type;
    if (kind === "step.delta") {
      const delta = record.delta as Record<string, unknown> | undefined;
      if (delta?.type === "audio" && typeof delta.data === "string") {
        const bytes = Buffer.from(delta.data, "base64");
        if (bytes.length > 0) {
          firstAudioAt ??= now();
          chunks.push(bytes);
        }
      }
    }
    if (record.usage) usage = record.usage;
    const interaction = record.interaction as
      Record<string, unknown> | undefined;
    if (interaction?.usage) usage = interaction.usage;
  }
  return { pcm: Buffer.concat(chunks), firstAudioAt, usage };
}

async function agentAudio(
  apiKey: string,
  outDir: string,
  conv: Conversation,
  index: number,
) {
  const path = join(outDir, "agent", `${conv.id}-t${index + 1}.wav`);
  if (existsSync(path)) {
    const file = await readFile(path);
    return trimSilence(file.subarray(44));
  }
  await ttsSlots(1);
  const result = await tts(
    apiKey,
    conv.agentTurns[index],
    "petugas layanan konsumen yang tenang, sopan, dan jelas di telepon",
    AGENT_VOICE,
  );
  if (result.pcm.length === 0) throw new Error(`Audio agen kosong: ${path}`);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, wav(result.pcm, TTS_RATE));
  return trimSilence(result.pcm);
}

// ---------------------------------------------------------------- WebSocket helper

type Inbox = {
  messages: Record<string, unknown>[];
  waiters: Array<() => void>;
};

export async function openLive(apiKey: string, setup: unknown) {
  const ws = new WebSocket(`${WS_URL}?key=${apiKey}`);
  ws.binaryType = "arraybuffer";
  const inbox: Inbox = { messages: [], waiters: [] };
  let closed: string | null = null;
  ws.addEventListener("message", (event) => {
    const raw =
      typeof event.data === "string"
        ? event.data
        : new TextDecoder().decode(event.data as ArrayBuffer);
    try {
      inbox.messages.push({
        ...(JSON.parse(raw) as Record<string, unknown>),
        _at: now(),
      });
    } catch {
      return;
    }
    inbox.waiters.splice(0).forEach((wake) => wake());
  });
  ws.addEventListener("close", (event) => {
    closed = `close ${event.code} ${event.reason}`;
    inbox.waiters.splice(0).forEach((wake) => wake());
  });
  await new Promise<void>((resolveOpen, rejectOpen) => {
    ws.addEventListener("open", () => resolveOpen(), { once: true });
    ws.addEventListener(
      "error",
      () => rejectOpen(new Error("WebSocket gagal dibuka.")),
      { once: true },
    );
  });
  ws.send(JSON.stringify(setup));
  const next = async (
    predicate: (message: Record<string, unknown>) => boolean,
    timeoutMs = TURN_TIMEOUT_MS,
  ): Promise<Record<string, unknown>> => {
    const deadline = now() + timeoutMs;
    for (;;) {
      const index = inbox.messages.findIndex(predicate);
      if (index >= 0) return inbox.messages.splice(index, 1)[0];
      if (closed) throw new Error(`WebSocket tertutup: ${closed}`);
      const remaining = deadline - now();
      if (remaining <= 0) throw new Error("Timeout menunggu pesan WebSocket.");
      await Promise.race([
        new Promise<void>((wake) => inbox.waiters.push(wake)),
        sleep(remaining),
      ]);
    }
  };
  await next((message) => "setupComplete" in message, 20_000);
  return { ws, inbox, next };
}

export async function streamMic(
  ws: WebSocket,
  pcm16k: Buffer,
  trailingSilenceMs: number,
) {
  const chunkBytes = (MIC_RATE * 2 * CHUNK_MS) / 1000;
  const startedAt = now();
  let sent = 0;
  const send = (chunk: Buffer) =>
    ws.send(
      JSON.stringify({
        realtimeInput: {
          audio: {
            data: chunk.toString("base64"),
            mimeType: `audio/pcm;rate=${MIC_RATE}`,
          },
        },
      }),
    );
  for (let offset = 0; offset < pcm16k.length; offset += chunkBytes) {
    send(pcm16k.subarray(offset, offset + chunkBytes));
    sent += 1;
    const wait = startedAt + sent * CHUNK_MS - now();
    if (wait > 0) await sleep(wait);
  }
  // The last voiced sample has now "been spoken" in real time.
  const speechEndAt = now();
  const silence = Buffer.alloc(chunkBytes);
  const silenceChunks = Math.ceil(trailingSilenceMs / CHUNK_MS);
  return {
    speechEndAt,
    silence: async (count = silenceChunks) => {
      for (let i = 0; i < count; i += 1) {
        send(silence);
        await sleep(CHUNK_MS);
      }
    },
  };
}

// ---------------------------------------------------------------- cascade

type Content = { role: "user" | "model"; parts: Array<{ text: string }> };

function parseReply(raw: string, allowed: string[]) {
  const lines = raw.split("\n");
  const styleLine = lines.find((line) => /^\s*STYLE\s*:/iu.test(line));
  const style = styleLine
    ? styleLine.replace(/^\s*STYLE\s*:/iu, "").trim()
    : "";
  const body = lines
    .filter((line) => line !== styleLine)
    .join(" ")
    .trim();
  const stripped: string[] = [];
  const spoken = body
    .replace(/<([^<>]{1,30})>/gu, (match, tag: string) => {
      if (allowed.includes(tag.trim().toLowerCase()))
        return `<${tag.trim().toLowerCase()}>`;
      stripped.push(match);
      return "";
    })
    .replace(/\[[^\]]{0,60}\]|\([^)]{0,60}\)/gu, (match) => {
      stripped.push(match);
      return "";
    })
    .replace(/\s{2,}/gu, " ")
    .trim();
  const transcript = spoken
    .replace(/<[^<>]+>/gu, "")
    .replace(/\s{2,}/gu, " ")
    .trim();
  return { style, spoken, transcript, stripped };
}

/** Index after the first clause: punctuation after >=3 words, or 8 words. */
function firstClauseEnd(text: string): number | null {
  let words = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (/\s/u.test(text[i]) && i > 0 && !/\s/u.test(text[i - 1])) words += 1;
    if (/[,.?!]/u.test(text[i]) && words >= 2) {
      let end = i + 1;
      const tagAfter = text.slice(end).match(/^\s*<[^<>]+>/u);
      if (tagAfter) end += tagAfter[0].length;
      return end;
    }
    if (words >= 8) return i;
  }
  return null;
}

type TurnRecord = Record<string, unknown> & {
  latencyMs: number | null;
  error?: string;
};

async function runCascade(
  apiKey: string,
  outDir: string,
  conv: Conversation,
  agentPcm: Buffer[],
) {
  const consumerType = DEFAULT_CONSUMER_TYPES.find(
    (type) => type.id === conv.consumerTypeId,
  )!;
  const scenario = DEFAULT_SCENARIOS.find(
    (item) => item.id === conv.scenarioId,
  )!;
  const allowed = TAG_WHITELIST[conv.consumerTypeId] ?? DEFAULT_TAGS;
  const systemInstruction =
    buildTelefunLiveSystemInstruction({
      identity: {
        name: conv.name,
        phone: "0812-0000-0000",
        city: "Jakarta",
        gender: conv.gender,
        voiceName: conv.voice,
        signatureName: conv.name,
      },
      scenario,
      consumerType,
      responsePacingMode: "realistic",
      runtimeCuesEnabled: false,
    }) + CASCADE_OUTPUT_CONTRACT(allowed);

  const stt = await openLive(apiKey, {
    setup: {
      model: `models/${STT_MODEL}`,
      generationConfig: { responseModalities: ["TEXT"] },
      inputAudioTranscription: {
        languageCodes: ["id-ID"],
        customVocabulary: CUSTOM_VOCABULARY,
      },
    },
  });
  const history: Content[] = [];
  const turns: TurnRecord[] = [];
  try {
    for (const [index, pcm24] of agentPcm.entries()) {
      await ttsSlots(2);
      const record: TurnRecord = {
        conversation: conv.id,
        turn: index + 1,
        agentText: conv.agentTurns[index],
        latencyMs: null,
      };
      try {
        stt.inbox.messages.length = 0;
        const mic = await streamMic(
          stt.ws,
          resample(pcm24, TTS_RATE, MIC_RATE),
          CLIENT_VAD_HANGOVER_MS,
        );
        const t0 = mic.speechEndAt;
        await mic.silence();
        stt.ws.send(
          JSON.stringify({ realtimeInput: { audioStreamEnd: true } }),
        );
        record.audioStreamEndMs = now() - t0;
        // Collect every final segment; the reply starts on the first final after audioStreamEnd.
        const finals: string[] = [];
        const first = await stt.next((m) =>
          Boolean(
            (m.serverContent as Record<string, unknown>)?.inputTranscription,
          ),
        );
        finals.push(
          String(
            (
              (first.serverContent as Record<string, unknown>)
                .inputTranscription as Record<string, unknown>
            ).text ?? "",
          ),
        );
        const sttFinalAt = first._at as number;
        for (const message of stt.inbox.messages.splice(0)) {
          const text = (
            (message.serverContent as Record<string, unknown>)
              ?.inputTranscription as Record<string, unknown> | undefined
          )?.text;
          if (typeof text === "string") finals.push(text);
        }
        const agentHeard = finals.join(" ").trim();
        record.sttText = agentHeard;
        record.sttFinalMs = sttFinalAt - t0;

        history.push({ role: "user", parts: [{ text: agentHeard }] });
        const llmStart = now();
        const llmResponse = await fetch(
          `${API}/v1beta/models/${LLM_MODEL}:streamGenerateContent?alt=sse`,
          {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-goog-api-key": apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents: history,
              generationConfig: {
                thinkingConfig: { thinkingLevel: LLM_THINKING },
              },
            }),
            signal: AbortSignal.timeout(60_000),
          },
        );
        if (!llmResponse.ok)
          throw new Error(
            `LLM HTTP ${llmResponse.status}: ${(await llmResponse.text()).slice(0, 300)}`,
          );
        let raw = "";
        let llmFirstTokenAt: number | null = null;
        let llmUsage: unknown;
        let firstTts: Promise<TtsResult> | null = null;
        let firstPart = "";
        let style = "";
        for await (const event of sseEvents(llmResponse)) {
          const record2 = event as Record<string, any>;
          if (record2.usageMetadata) llmUsage = record2.usageMetadata;
          for (const part of record2.candidates?.[0]?.content?.parts ?? []) {
            if (part.thought || typeof part.text !== "string") continue;
            llmFirstTokenAt ??= now();
            raw += part.text;
          }
          if (!firstTts) {
            const newline = raw.indexOf("\n");
            if (newline < 0) continue;
            const bodySoFar = raw.slice(newline + 1).trimStart();
            const end = firstClauseEnd(bodySoFar);
            if (end === null) continue;
            const partial = parseReply(
              raw.slice(0, newline + 1) + bodySoFar.slice(0, end),
              allowed,
            );
            style = partial.style;
            firstPart = partial.spoken;
            record.firstClauseAtMs = now() - t0;
            firstTts = tts(apiKey, firstPart, style, conv.voice);
          }
        }
        const llmDoneAt = now();
        const reply = parseReply(raw, allowed);
        if (!firstTts) {
          firstPart = reply.spoken;
          style = reply.style;
          record.firstClauseAtMs = now() - t0;
          firstTts = tts(apiKey, firstPart, style, conv.voice);
        }
        const fullParsed = reply.spoken;
        const rest = fullParsed.startsWith(firstPart)
          ? fullParsed.slice(firstPart.length).trim()
          : reply.spoken.replace(firstPart, "").trim();
        const restTts = rest.replace(/<[^<>]+>/gu, "").trim()
          ? tts(apiKey, rest, style, conv.voice)
          : null;
        const [a, b] = await Promise.all([
          firstTts,
          restTts ?? Promise.resolve(null),
        ]);
        if (!a.firstAudioAt)
          throw new Error("TTS potongan pertama tanpa audio.");
        record.llmFirstTokenMs = llmFirstTokenAt ? llmFirstTokenAt - t0 : null;
        record.llmTtftFromRequestMs = llmFirstTokenAt
          ? llmFirstTokenAt - llmStart
          : null;
        record.llmDoneMs = llmDoneAt - t0;
        record.ttsFirstAudioMs = a.firstAudioAt - t0;
        record.latencyMs = a.firstAudioAt - t0;
        // Gap check: does the second segment's first audio arrive before the first segment finishes playing?
        const firstPlaybackEnd =
          a.firstAudioAt + (a.pcm.length / (TTS_RATE * 2)) * 1000;
        record.secondSegmentUnderrunMs = b?.firstAudioAt
          ? Math.max(0, b.firstAudioAt - firstPlaybackEnd)
          : null;
        record.raw = raw;
        record.style = reply.style;
        record.spoken = reply.spoken;
        record.transcript = reply.transcript;
        record.strippedTags = reply.stripped;
        record.ttsSegments = b ? 2 : 1;
        record.llmUsage = llmUsage;
        record.ttsUsage = [a.usage, b?.usage];
        const pcm = Buffer.concat([a.pcm, b?.pcm ?? Buffer.alloc(0)]);
        const file = join(outDir, "cascade", `${conv.id}-t${index + 1}.wav`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, wav(pcm, TTS_RATE));
        record.wav = file;
        history.push({ role: "model", parts: [{ text: reply.transcript }] });
      } catch (error) {
        record.error = error instanceof Error ? error.message : String(error);
        history.pop();
      }
      turns.push(record);
      process.stdout.write(
        `cascade ${conv.id} t${index + 1}: ${record.error ?? `${Math.round(record.latencyMs ?? -1)} ms`}\n`,
      );
    }
  } finally {
    stt.ws.close();
  }
  return turns;
}

// ---------------------------------------------------------------- live baseline

async function runLive(
  apiKey: string,
  outDir: string,
  conv: Conversation,
  agentPcm: Buffer[],
) {
  const consumerType = DEFAULT_CONSUMER_TYPES.find(
    (type) => type.id === conv.consumerTypeId,
  )!;
  const scenario = DEFAULT_SCENARIOS.find(
    (item) => item.id === conv.scenarioId,
  )!;
  const systemInstruction = buildTelefunLiveSystemInstruction({
    identity: {
      name: conv.name,
      phone: "0812-0000-0000",
      city: "Jakarta",
      gender: conv.gender,
      voiceName: conv.voice,
      signatureName: conv.name,
    },
    scenario,
    consumerType,
    responsePacingMode: "realistic",
    runtimeCuesEnabled: false,
  });
  const live = await openLive(apiKey, {
    setup: {
      model: `models/${LIVE_MODEL}`,
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: conv.voice } },
        },
      },
      systemInstruction: { parts: [{ text: systemInstruction }] },
      realtimeInputConfig: {
        automaticActivityDetection: {
          disabled: false,
          startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
          endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
          prefixPaddingMs: 300,
          silenceDurationMs: LIVE_VAD_SILENCE_MS,
        },
        turnCoverage: "TURN_INCLUDES_ONLY_ACTIVITY",
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
    },
  });
  const turns: TurnRecord[] = [];
  try {
    for (const [index, pcm24] of agentPcm.entries()) {
      const record: TurnRecord = {
        conversation: conv.id,
        turn: index + 1,
        agentText: conv.agentTurns[index],
        latencyMs: null,
      };
      try {
        live.inbox.messages.length = 0;
        const mic = await streamMic(
          live.ws,
          resample(pcm24, TTS_RATE, MIC_RATE),
          0,
        );
        const t0 = mic.speechEndAt;
        // Keep feeding silence (as an open mic would) until the turn completes.
        let done = false;
        const feeder = (async () => {
          while (!done) await mic.silence(1);
        })();
        const chunks: Buffer[] = [];
        let firstAudioAt: number | null = null;
        let output = "";
        let input = "";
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
            output += content.outputTranscription.text;
          if (content.inputTranscription?.text)
            input += content.inputTranscription.text;
          if (content.turnComplete && firstAudioAt) break;
        }
        done = true;
        await feeder;
        record.latencyMs = firstAudioAt ? firstAudioAt - t0 : null;
        record.sttText = input.trim();
        record.transcript = output.trim();
        const file = join(outDir, "live", `${conv.id}-t${index + 1}.wav`);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, wav(Buffer.concat(chunks), TTS_RATE));
        record.wav = file;
      } catch (error) {
        record.error = error instanceof Error ? error.message : String(error);
      }
      turns.push(record);
      process.stdout.write(
        `live ${conv.id} t${index + 1}: ${record.error ?? `${Math.round(record.latencyMs ?? -1)} ms`}\n`,
      );
    }
  } finally {
    live.ws.close();
  }
  return turns;
}

// ---------------------------------------------------------------- main

function summary(turns: TurnRecord[], key: string) {
  const values = turns
    .map((turn) => turn[key])
    .filter((value): value is number => typeof value === "number");
  const fmt = (value: number | null) =>
    value === null ? "—" : `${(value / 1000).toFixed(2)} dtk`;
  return {
    n: values.length,
    p50: fmt(quantile(values, 0.5)),
    p90: fmt(quantile(values, 0.9)),
    min: fmt(values.length ? Math.min(...values) : null),
    max: fmt(values.length ? Math.max(...values) : null),
  };
}

async function main() {
  const args = process.argv.slice(2);
  const arms = (
    args[args.indexOf("--arms") + 1] && args.includes("--arms")
      ? args[args.indexOf("--arms") + 1]
      : "cascade,live"
  ).split(",");
  const outDir = args.includes("--out")
    ? resolve(args[args.indexOf("--out") + 1])
    : join(
        homedir(),
        "Downloads",
        "Telefun Sampel Suara",
        "12 Cascade vs Live",
      );
  const apiKey = await loadApiKey();
  await mkdir(outDir, { recursive: true });

  const results: Record<string, TurnRecord[]> = { cascade: [], live: [] };
  const onlyConv = args.includes("--conv")
    ? args[args.indexOf("--conv") + 1]
    : null;
  const maxTurns = args.includes("--turns")
    ? Number(args[args.indexOf("--turns") + 1])
    : Infinity;
  for (const fullConv of CONVERSATIONS.filter(
    (item) => !onlyConv || item.id === onlyConv,
  )) {
    const conv = {
      ...fullConv,
      agentTurns: fullConv.agentTurns.slice(0, maxTurns),
    };
    const agentPcm: Buffer[] = [];
    for (let i = 0; i < conv.agentTurns.length; i += 1)
      agentPcm.push(await agentAudio(apiKey, outDir, conv, i));
    if (arms.includes("cascade"))
      results.cascade.push(
        ...(await runCascade(apiKey, outDir, conv, agentPcm)),
      );
    if (arms.includes("live"))
      results.live.push(...(await runLive(apiKey, outDir, conv, agentPcm)));
  }

  const report = {
    runAt: new Date().toISOString(),
    config: {
      STT_MODEL,
      LLM_MODEL,
      LLM_THINKING,
      TTS_MODEL,
      LIVE_MODEL,
      CLIENT_VAD_HANGOVER_MS,
      LIVE_VAD_SILENCE_MS,
    },
    summary: {
      cascade: {
        endToEnd: summary(results.cascade, "latencyMs"),
        sttFinal: summary(results.cascade, "sttFinalMs"),
        llmFirstToken: summary(results.cascade, "llmFirstTokenMs"),
        llmTtftFromRequest: summary(results.cascade, "llmTtftFromRequestMs"),
        firstClause: summary(results.cascade, "firstClauseAtMs"),
        errors: results.cascade.filter((turn) => turn.error).length,
        strippedTags: results.cascade.reduce(
          (sum, turn) =>
            sum + ((turn.strippedTags as string[] | undefined)?.length ?? 0),
          0,
        ),
        underruns: results.cascade.filter(
          (turn) =>
            typeof turn.secondSegmentUnderrunMs === "number" &&
            turn.secondSegmentUnderrunMs > 0,
        ).length,
      },
      live: {
        endToEnd: summary(results.live, "latencyMs"),
        errors: results.live.filter((turn) => turn.error).length,
      },
    },
    turns: results,
  };
  const reportPath = join(
    outDir,
    `results-${report.runAt.replace(/[:.]/gu, "-")}.json`,
  );
  const serialized = JSON.stringify(report, null, 2);
  if (serialized.includes(apiKey))
    throw new Error("Kunci API ditemukan di laporan; tidak ditulis.");
  await writeFile(reportPath, serialized);
  process.stdout.write(
    `${JSON.stringify(report.summary, null, 2)}\nLaporan: ${reportPath}\n`,
  );
}

// Run only when executed directly, so context-update-spike.ts can import helpers.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error: unknown) => {
    process.stderr.write(
      `${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
