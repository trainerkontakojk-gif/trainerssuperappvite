import { expect, test, type Page } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expectHermetic, openHermeticShell } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  mockTelefunAvatar,
  mockTelefunVoiceServer,
  telefunMocks,
} from "./helpers/telefunFixtures";

const SESSION_ID = "telefun-agent-silence-1";
const fixtureDir = mkdtempSync(path.join(tmpdir(), "telefun-agent-silence-"));
const silentMicWavPath = path.join(fixtureDir, "silent-mic.wav");

function createSilentMicWav(sampleRate = 16_000, seconds = 12): Buffer {
  const samples = sampleRate * seconds;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

writeFileSync(silentMicWavPath, createSilentMicWav());
test.afterAll(() => rmSync(fixtureDir, { recursive: true, force: true }));

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      `--use-file-for-fake-audio-capture=${silentMicWavPath}`,
      "--autoplay-policy=no-user-gesture-required",
    ],
  },
  permissions: ["microphone"],
});

function callMocks(settings: unknown = {}) {
  return [
    ...telefunMocks([], settings),
    {
      method: "POST" as const,
      path: "/api/v1/telefun/sessions",
      body: {
        success: true,
        data: { id: SESSION_ID, simulationSubject: null },
      },
    },
    {
      method: "GET" as const,
      path: "/api/v1/ai/usage/summary",
      body: { success: true, data: null },
    },
  ];
}

async function openTelefun(page: Page) {
  return openHermeticShell(page, {
    path: "/telefun",
    apiMocks: callMocks({
      preferredConsumerTypeId: "marah",
      identitySettings: {
        displayName: "Sari Wulandari",
        gender: "female",
        phoneNumber: "0812-1111-2222",
        city: "Jakarta",
        signatureName: "",
        voiceName: "",
      },
    }),
    waitForUrl: /\/telefun/,
    beforeNavigate: (target) => mockTelefunAvatar(target),
  });
}

async function startCall(page: Page) {
  await page.getByRole("button", { name: /^Mulai simulasi/ }).click();
  const picker = page.getByRole("dialog", { name: "Siapa yang berlatih?" });
  const start = picker.getByRole("button", { name: "Mulai panggilan" });
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.click();
  return page.getByRole("region", { name: "Panggilan" });
}

function installInputWorkletProbe() {
  const OriginalAudioWorkletNode = window.AudioWorkletNode;
  class CapturedAudioWorkletNode extends OriginalAudioWorkletNode {
    constructor(...args: ConstructorParameters<typeof AudioWorkletNode>) {
      super(...args);
      (window as any).__telefunInputWorklet = this;
    }
  }
  window.AudioWorkletNode = CapturedAudioWorkletNode;
}

function installPlaybackDrainProbe() {
  const probe = { started: 0, ended: 0 };
  (window as any).__telefunPlaybackDrain = probe;
  const originalStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (
    this: AudioBufferSourceNode,
    ...args: Parameters<AudioBufferSourceNode["start"]>
  ) {
    probe.started += 1;
    this.addEventListener("ended", () => {
      probe.ended += 1;
    });
    return originalStart.apply(this, args);
  };
}

/**
 * "Giliran Anda" is also the status before the consumer has spoken, so wait
 * until the mocked consumer turn has actually played and drained. Only then
 * has the session marked the quiet interval and scheduled its timer.
 */
async function waitForConsumerTurnDrained(page: Page): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const probe = (window as any).__telefunPlaybackDrain as {
            started: number;
            ended: number;
          };
          return probe.started > 0 && probe.ended === probe.started;
        }),
      { timeout: 20_000 },
    )
    .toBe(true);
}

function agentSilenceCues(messages: Record<string, unknown>[]) {
  return messages
    .map((message, index) => ({
      index,
      text: (message as { realtimeInput?: { text?: unknown } }).realtimeInput
        ?.text,
    }))
    .filter(
      (entry): entry is { index: number; text: string } =>
        typeof entry.text === "string" &&
        entry.text.startsWith("[TELEFUN_CONTROL:AGENT_SILENT]"),
    );
}

function setupPrompt(messages: Record<string, unknown>[]): string {
  const setupMessage = messages.find((message) => "setup" in message);
  const setup = setupMessage?.setup as
    { systemInstruction?: { parts?: Array<{ text?: unknown }> } } | undefined;
  return (
    setup?.systemInstruction?.parts
      ?.map((part) => (typeof part.text === "string" ? part.text : ""))
      .join("\n") ?? ""
  );
}

function openingAudioResponse() {
  return {
    sampleRateHz: 24000,
    chunks: [new Uint8Array(480 * 2)],
    transport: "inline" as const,
    afterFirstInput: true,
  };
}

/** A busy page can overrun the 100 ms lead; retry from a fresh "now". */
async function pauseClockBeforeModelTurn(page: Page): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    const pauseAt = await page.evaluate(() => Date.now() + 100);
    try {
      await page.clock.pauseAt(pauseAt);
      return;
    } catch (error) {
      const overran = String(error).includes("fast-forward to the past");
      if (!overran || attempt === 5) throw error;
    }
  }
}

/** Konsumen marah: catatan nada (clientContent) tepat sebelum kode teguran. */
function expectToneNoteBeforeLastSilenceCue(
  messages: Record<string, unknown>[],
): void {
  const cueIndex = messages.findLastIndex(
    (message) =>
      (message.realtimeInput as { text?: unknown } | undefined)?.text ===
      "[TELEFUN_CONTROL:AGENT_SILENT]",
  );
  const note = messages[cueIndex - 1]?.clientContent as
    | {
        turns?: Array<{ parts?: Array<{ text?: unknown }> }>;
        turnComplete?: unknown;
      }
    | undefined;
  expect(note?.turnComplete).toBe(false);
  expect(String(note?.turns?.[0]?.parts?.[0]?.text)).toMatch(
    /^\[TELEFUN_CONTROL:TONE\] \S/,
  );
}

test.describe("Telefun teguran saat agen diam (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget();
  });

  test("diam 5 detik memicu satu kode teguran, didahului catatan TONE; bicara lalu diam memulai jeda baru", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.addInitScript(installInputWorkletProbe);
    await page.addInitScript(installPlaybackDrainProbe);
    const messages: Record<string, unknown>[] = [];
    await mockTelefunVoiceServer(page, SESSION_ID, messages, {
      audioResponse: openingAudioResponse(),
      beforeAudioResponse: () => pauseClockBeforeModelTurn(page),
    });
    const audit = await openTelefun(page);
    const call = await startCall(page);
    await expect(call.getByRole("status").first()).toHaveText("Giliran Anda", {
      timeout: 20000,
    });
    expect(setupPrompt(messages)).toContain("[TELEFUN_CONTROL:AGENT_SILENT]");
    await waitForConsumerTurnDrained(page);

    await page.clock.fastForward(4_900);
    expect(agentSilenceCues(messages)).toHaveLength(0);
    await page.clock.fastForward(100);
    await expect.poll(() => agentSilenceCues(messages)).toHaveLength(1);
    expect(agentSilenceCues(messages)[0]?.text).toBe(
      "[TELEFUN_CONTROL:AGENT_SILENT]",
    );
    expectToneNoteBeforeLastSilenceCue(messages);

    await page.clock.fastForward(5_000);
    expect(agentSilenceCues(messages)).toHaveLength(1);
    await page.evaluate(() => {
      const worklet = (window as any).__telefunInputWorklet as AudioWorkletNode;
      const receive = worklet?.port.onmessage;
      if (typeof receive !== "function")
        throw new Error("input worklet not ready");
      const speech = new Float32Array(1024);
      for (let index = 0; index < speech.length; index += 1) {
        speech[index] = 0.25 * Math.sin((2 * Math.PI * 440 * index) / 16_000);
      }
      receive.call(worklet.port, { data: speech } as MessageEvent);
      receive.call(worklet.port, {
        data: new Float32Array(1024),
      } as MessageEvent);
    });

    await page.clock.fastForward(4_900);
    expect(agentSilenceCues(messages)).toHaveLength(1);
    await page.clock.fastForward(100);
    await expect.poll(() => agentSilenceCues(messages)).toHaveLength(2);
    expect(agentSilenceCues(messages)[1]?.text).toBe(
      "[TELEFUN_CONTROL:AGENT_SILENT]",
    );
    expectToneNoteBeforeLastSilenceCue(messages);
    expectHermetic(audit);
  });

  test("jeda 5 detik dihitung dari akhir suara konsumen, bukan dari turnComplete", async ({
    page,
  }) => {
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.addInitScript(installPlaybackDrainProbe);
    const messages: Record<string, unknown>[] = [];
    // Gemini streams faster than real time: turnComplete arrives while ~3 s of
    // consumer audio is still queued for playback.
    await mockTelefunVoiceServer(page, SESSION_ID, messages, {
      audioResponse: {
        ...openingAudioResponse(),
        chunks: [new Uint8Array(24_000 * 3 * 2)],
      },
      beforeAudioResponse: () => pauseClockBeforeModelTurn(page),
    });
    const audit = await openTelefun(page);
    await startCall(page);
    await expect
      .poll(
        () =>
          page.evaluate(() => {
            const probe = (window as any).__telefunPlaybackDrain as {
              started: number;
              ended: number;
            };
            return probe.started > 0 && probe.ended < probe.started;
          }),
        { timeout: 20_000, intervals: [50] },
      )
      .toBe(true);

    await page.clock.fastForward(6_000);
    await waitForConsumerTurnDrained(page);
    expect(agentSilenceCues(messages)).toHaveLength(0);

    await page.clock.fastForward(4_900);
    expect(agentSilenceCues(messages)).toHaveLength(0);
    await page.clock.fastForward(100);
    await expect.poll(() => agentSilenceCues(messages)).toHaveLength(1);
    expectHermetic(audit);
  });

  test("tidak menagih agen selama hold", async ({ page }) => {
    await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
    await page.addInitScript(installPlaybackDrainProbe);
    const messages: Record<string, unknown>[] = [];
    await mockTelefunVoiceServer(page, SESSION_ID, messages, {
      audioResponse: openingAudioResponse(),
      beforeAudioResponse: () => pauseClockBeforeModelTurn(page),
    });
    const audit = await openTelefun(page);
    const call = await startCall(page);
    await expect(call.getByRole("status").first()).toHaveText("Giliran Anda", {
      timeout: 20000,
    });
    await waitForConsumerTurnDrained(page);
    await call.getByRole("button", { name: "Hold", exact: true }).click();
    await expect(call.getByText("Panggilan di-hold")).toBeVisible();
    await page.clock.fastForward(6_000);

    expect(agentSilenceCues(messages)).toHaveLength(0);
    expectHermetic(audit);
  });
});
