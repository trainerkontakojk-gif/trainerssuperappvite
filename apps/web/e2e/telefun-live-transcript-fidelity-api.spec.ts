import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createServer as createTlsServer } from "node:https";
import { createRequire } from "node:module";
import { connect as connectTcp, type Socket } from "node:net";
import { expect, test } from "@playwright/test";
import { DEFAULT_TELEFUN_LIVE_MODEL_ID } from "@trainers/types";
import { bootLocalService } from "./helpers/bootLocalService";

// Real Telefun server, fake Gemini Live. The fake speaks TLS as
// generativelanguage.googleapis.com behind the GEMINI_PROXY_URL tunnel, with a
// throwaway certificate trusted only by the spawned server.
const require = createRequire(
  new URL("../../telefun/package.json", import.meta.url),
);
const { WebSocket, WebSocketServer } =
  require("ws") as typeof import("../../telefun/node_modules/@types/ws");
const USER = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "http://127.0.0.1:3005";
const GEMINI_HOST = "generativelanguage.googleapis.com";

// Incremental Gemini transcription chunks for two turns. The agent repeats
// "Halo?" and a chunk (" H") equals the start of the text so far; the
// consumer lane carries stage directions, ASR tags and control markers.
const UPSTREAM_SCRIPT = [
  { inputTranscription: { text: "Halo?" } },
  { inputTranscription: { text: " Halo?" } },
  { inputTranscription: { text: " H" } },
  { inputTranscription: { text: "ari ini saya bantu cek SLIK-nya." } },
  { inputTranscription: { text: " <noise>" } },
  { outputTranscription: { text: "(teri" } },
  { outputTranscription: { text: "sak) Mbak, saya " } },
  { outputTranscription: { text: "*menghela napas* sudah bayar" } },
  { outputTranscription: { text: " tapi masih ditagih." } },
  {
    outputTranscription: {
      text: " [TELEFUN_CONTROL:TONE] Ketus, tidak sabar, nada tinggi.",
    },
  },
  { turnComplete: true },
  { inputTranscription: { text: "Mohon ditunggu sebentar, Bu." } },
  { outputTranscription: { text: "Telefun control tone, " } },
  { outputTranscription: { text: "suara bergetar. Iya, saya tunggu." } },
  { turnComplete: true },
].map((serverContent) => ({ serverContent }));

async function listen(server: Server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return (server.address() as { port: number }).port;
}

async function close(server: Server) {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) =>
    server.close((err) => (err ? reject(err) : resolve())),
  );
}

function issueCertificate(dir: string) {
  mkdirSync(dir, { recursive: true });
  const key = `${dir}/gemini-key.pem`;
  const cert = `${dir}/gemini-cert.pem`;
  execFileSync(
    "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      `/CN=${GEMINI_HOST}`,
      "-addext",
      `subjectAltName=DNS:${GEMINI_HOST}`,
      "-keyout",
      key,
      "-out",
      cert,
    ],
    { stdio: "pipe" },
  );
  return { key, cert };
}

const EXACT_LIVE_USAGE = {
  promptTokensDetails: [
    { modality: "TEXT", tokenCount: 100 },
    { modality: "AUDIO", tokenCount: 50 },
  ],
  responseTokensDetails: [{ modality: "AUDIO", tokenCount: 25 }],
};

async function fixtures(
  certDir: string,
  liveUsage: Record<string, unknown> = EXACT_LIVE_USAGE,
) {
  let thinkingLevel: string | null = null;
  let contextCompression: boolean | null = null;
  let contextPolicyUnavailable = false;
  const contextPolicyRow = () => ({
    context_compression_enabled: contextCompression,
    updated_by: USER,
    updated_at: "2026-12-10T06:00:00.000Z",
  });
  const { key, cert } = issueCertificate(certDir);
  const setups: Record<string, any>[] = [];
  const providerInputs: unknown[] = [];
  const gemini = createTlsServer({
    key: readFileSync(key),
    cert: readFileSync(cert),
  });
  const upstream = new WebSocketServer({ server: gemini });
  upstream.on("connection", (socket) => {
    socket.on("message", (raw) => {
      const message = JSON.parse(String(raw));
      if (!message.setup) {
        providerInputs.push(message);
        return;
      }
      setups.push(message.setup);
      socket.send(JSON.stringify({ setupComplete: {} }));
      if (thinkingLevel && message.setup.model === "models/gemini-4-live") {
        for (const serverContent of [
          { interactionStatus: "IN_PROGRESS" },
          { outputTranscription: { text: "Sebentar. " }, turnComplete: true },
          {
            outputTranscription: { text: "Sudah ketemu." },
            turnComplete: true,
          },
        ])
          socket.send(JSON.stringify({ serverContent }));
        socket.send(
          JSON.stringify({
            serverContent: { interactionStatus: "IDLE" },
            usageMetadata: {
              promptTokenCount: 100,
              responseTokenCount: 25,
              responseTokensDetails: [{ modality: "AUDIO", tokenCount: 25 }],
              thoughtsTokenCount: 50,
              totalTokenCount: 125,
            },
          }),
        );
        // A short interaction can return a final utterance directly.
        socket.send(
          JSON.stringify({
            serverContent: {
              interactionStatus: "IDLE",
              outputTranscription: { text: "Terima kasih." },
              turnComplete: true,
            },
          }),
        );
        return;
      }
      if (message.setup.model === "models/gemini-4-live") {
        socket.send(JSON.stringify({ usageMetadata: liveUsage }));
      }
      for (const step of UPSTREAM_SCRIPT) socket.send(JSON.stringify(step));
    });
  });
  const geminiPort = await listen(gemini);

  const tunnels: string[] = [];
  // CONNECT tunnels leave the HTTP server's connection tracking, so
  // closeAllConnections() cannot end them; destroy them explicitly.
  const tunnelSockets = new Set<Socket>();
  const proxy = createServer((_req, res) => res.writeHead(500).end());
  proxy.on("connect", (req, client: Socket, head) => {
    tunnels.push(req.url ?? "");
    const target = connectTcp(geminiPort, "127.0.0.1", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length > 0) target.write(head);
      target.pipe(client);
      client.pipe(target);
    });
    tunnelSockets.add(client).add(target);
    target.on("error", () => client.destroy());
    client.on("error", () => target.destroy());
  });
  const proxyPort = await listen(proxy);

  const saved: Record<string, any>[] = [];
  const usage: unknown[] = [];
  const unexpected: string[] = [];
  const supabase = createServer((req, res) => {
    const path = new URL(req.url ?? "/", "http://stub").pathname;
    let body = "";
    req.on("data", (chunk) => (body += String(chunk)));
    req.on("end", () => {
      res.setHeader("Content-Type", "application/json");
      if (req.method === "GET" && path === "/auth/v1/user") {
        res.end(
          JSON.stringify({
            id: USER,
            email: "e2e@example.invalid",
            aud: "authenticated",
          }),
        );
      } else if (req.method === "GET" && path === "/rest/v1/profiles") {
        res.end(
          JSON.stringify({
            id: USER,
            role: "trainer",
            full_name: "Trainer Uji",
            status: "active",
            is_deleted: false,
          }),
        );
      } else if (req.method === "GET" && path === "/rest/v1/telefun_history") {
        res.end(JSON.stringify({ id: SESSION }));
      } else if (
        req.method === "PATCH" &&
        path === "/rest/v1/telefun_history"
      ) {
        saved.push(JSON.parse(body));
        res.writeHead(204).end();
      } else if (
        req.method === "GET" &&
        [
          "/rest/v1/ai_pricing_settings",
          "/rest/v1/ai_pricing_schedule",
          "/rest/v1/ai_billing_settings",
        ].includes(path)
      ) {
        res.end("[]");
      } else if (
        req.method === "GET" &&
        path === "/rest/v1/ai_thinking_policy"
      ) {
        res.end(
          JSON.stringify(
            thinkingLevel
              ? [{ scope: "telefun_live", thinking_level: thinkingLevel }]
              : [],
          ),
        );
      } else if (
        req.method === "POST" &&
        path === "/rest/v1/rpc/ai_thinking_policy_set"
      ) {
        const payload = JSON.parse(body);
        if (payload.p_scope !== "telefun_live" || payload.p_actor !== USER) {
          unexpected.push("unexpected thinking policy write");
          res.writeHead(400).end();
          return;
        }
        thinkingLevel = payload.p_thinking_level;
        res.end("null");
      } else if (
        req.method === "GET" &&
        path === "/rest/v1/telefun_live_policy"
      ) {
        if (contextPolicyUnavailable) {
          res.writeHead(503).end(JSON.stringify({ message: "Policy unavailable" }));
          return;
        }
        res.end(
          JSON.stringify(
            contextCompression === null
              ? []
              : [contextPolicyRow()],
          ),
        );
      } else if (
        req.method === "POST" &&
        path === "/rest/v1/rpc/telefun_live_policy_set"
      ) {
        const payload = JSON.parse(body);
        if (
          payload.p_actor !== USER ||
          payload.p_code_default !== true ||
          typeof payload.p_context_compression_enabled !== "boolean"
        ) {
          unexpected.push("unexpected live policy write");
          res.writeHead(400).end();
          return;
        }
        contextCompression = payload.p_context_compression_enabled;
        res.end(JSON.stringify(contextPolicyRow()));
      } else if (
        req.method === "POST" &&
        path === "/rest/v1/rpc/cleanup_pdkt_mailbox_subject_intents"
      ) {
        res.end("0");
      } else if (req.method === "POST" && path === "/rest/v1/ai_usage_logs") {
        usage.push(JSON.parse(body));
        res.writeHead(201).end();
      } else {
        unexpected.push(`${req.method} ${path}`);
        res
          .writeHead(500)
          .end(JSON.stringify({ message: "Unexpected stub request" }));
      }
    });
  });
  const supabasePort = await listen(supabase);

  return {
    cert,
    setups,
    providerInputs,
    tunnels,
    saved,
    usage,
    unexpected,
    failContextPolicyRead() {
      contextPolicyUnavailable = true;
    },
    proxyUrl: `http://127.0.0.1:${proxyPort}`,
    supabaseUrl: `http://127.0.0.1:${supabasePort}`,
    async close() {
      for (const socket of tunnelSockets) socket.destroy();
      for (const client of upstream.clients) client.terminate();
      upstream.close();
      for (const server of [gemini, proxy, supabase]) await close(server);
    },
  };
}

async function runCall(
  url: string,
  modelId: string = DEFAULT_TELEFUN_LIVE_MODEL_ID,
  expectedIdleEvents = 0,
  afterSetup?: (socket: InstanceType<typeof WebSocket>) => Promise<void>,
  configure?: { instructions: string; hardcomplainHoldContext?: true },
) {
  const ws = new WebSocket(url.replace("http:", "ws:") + "/ws", {
    origin: ORIGIN,
  });
  const received: Record<string, any>[] = [];
  let closeReason: string | undefined;
  const closed = once(ws, "close").then(([code, reason]) => {
    closeReason = `${code} ${String(reason)}`;
  });
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  try {
    await once(ws, "open");
    ws.send(
      JSON.stringify({
        type: "authenticate",
        token: "e2e",
        sessionId: SESSION,
      }),
    );
    await expect
      .poll(() => received.some((m) => m.type === "auth_ok"))
      .toBe(true);
    ws.send(
      JSON.stringify({
        type: "telefun_session_configure",
        modelId,
        transport: "gemini-live",
        voice: "Kore",
        instructions: "Latihan lokal.",
        inputAudio: { format: "pcm16", sampleRate: 16000 },
        responsePacingMode: "realistic",
        ...configure,
      }),
    );
    await expect
      .poll(
        () =>
          closeReason ??
          received.find((m) => m.type === "telefun_session_configured")
            ?.modelId,
      )
      .toBe(modelId);
    ws.send(JSON.stringify({ setup: {} }));
    if (expectedIdleEvents) {
      await expect
        .poll(
          () =>
            received.filter(
              (m) => m.serverContent?.interactionStatus === "IDLE",
            ).length,
        )
        .toBe(expectedIdleEvents);
    } else {
      await expect
        .poll(
          () => received.filter((m) => m.serverContent?.turnComplete).length,
        )
        .toBe(2);
    }
    await afterSetup?.(ws);
    return received;
  } finally {
    ws.close(1000);
    await closed;
  }
}

test("Telefun menyimpan transkrip Gemini Live utuh, berpetunjuk bahasa, tanpa bocoran arahan", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const local = await fixtures(testInfo.outputDir);
  const app = bootLocalService("telefun", local.supabaseUrl, {
    GEMINI_PROXY_URL: local.proxyUrl,
    NODE_EXTRA_CA_CERTS: local.cert,
  });
  try {
    await runCall(await app.url());

    // Language hints reach Gemini on both transcription lanes.
    expect(local.tunnels).toEqual([`${GEMINI_HOST}:443`]);
    expect(local.setups).toHaveLength(1);
    for (const lane of [
      "inputAudioTranscription",
      "outputAudioTranscription",
    ]) {
      expect(local.setups[0]![lane].languageCodes).toEqual(["id-ID", "en-US"]);
      expect(local.setups[0]![lane].customVocabulary).toEqual(
        expect.arrayContaining(["OJK", "SLIK", "pinjol", "157"]),
      );
    }

    // Incremental chunks are kept whole; directions and ASR tags are dropped.
    await expect
      .poll(() => local.saved.find((row) => Array.isArray(row.messages)))
      .toBeTruthy();
    const row = local.saved.find((r) => Array.isArray(r.messages))!;
    expect(
      row.messages.map((m: { speaker: string; text: string }) => ({
        speaker: m.speaker,
        text: m.text,
      })),
    ).toEqual([
      {
        speaker: "agent",
        text: "Halo? Halo? Hari ini saya bantu cek SLIK-nya.",
      },
      {
        speaker: "consumer",
        text: "Mbak, saya sudah bayar tapi masih ditagih.",
      },
      { speaker: "agent", text: "Mohon ditunggu sebentar, Bu." },
      { speaker: "consumer", text: "Iya, saya tunggu." },
    ]);

    // Each cleanup is observable in the server log, without transcript text.
    const log = app.log();
    expect(log).toContain("[Telefun] Transcript sanitized");
    expect(log).toMatch(/controlMarker/);
    expect(log).toMatch(/stageDirection/);
    expect(log).toMatch(/noiseTag/);
    for (const leaked of ["Mbak", "terisak", "Ketus", "SLIK-nya"])
      expect(log).not.toContain(leaked);
    expect(local.unexpected).toEqual([]);
    expect(log).not.toMatch(/Uncaught|Unhandled Rejection/);
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await local.close();
  }
});

for (const { modelId, enabled, updates, silenceMs } of [
  { modelId: "gemini-4-live", enabled: true, updates: true, silenceMs: 750 },
  { modelId: "gemini-4-live", enabled: false, updates: false, silenceMs: 950 },
  {
    modelId: DEFAULT_TELEFUN_LIVE_MODEL_ID,
    enabled: true,
    updates: false,
    silenceMs: 950,
  },
]) {
  test(`Hardcomplain context after hold: ${modelId}, opted in: ${enabled}`, async ({
    baseURL: _baseURL,
  }, testInfo) => {
    const local = await fixtures(testInfo.outputDir);
    const app = bootLocalService("telefun", local.supabaseUrl, {
      GEMINI_PROXY_URL: local.proxyUrl,
      NODE_EXTRA_CA_CERTS: local.cert,
    });
    const instructions =
      "Kontrak peran: konsumen. Identitas: Sari. Fakta: laporan belum selesai.";
    const normal = {
      realtimeInput: { text: "[TELEFUN_CONTROL:HOLD_END] WAJAR" },
    };
    const long = {
      realtimeInput: { text: "[TELEFUN_CONTROL:HOLD_END] LAMA" },
    };
    const longInput = JSON.stringify(long);
    try {
      await runCall(
        await app.url(),
        modelId,
        0,
        async (socket) => {
          socket.send(JSON.stringify(normal));
          socket.send(longInput);
          socket.send(longInput);
          await expect
            .poll(() => local.providerInputs.filter(
              (input) => JSON.stringify(input) === longInput,
            ).length)
            .toBe(2);
        },
        { instructions, ...(enabled ? { hardcomplainHoldContext: true } : {}) },
      );
      const newText = expect.stringMatching(
        /^Kontrak peran: konsumen\. Identitas: Sari\. Fakta: laporan belum selesai\.[\s\S]*respons setelah hold lama/i,
      );
      const contextUpdate = {
        contextUpdate: { systemInstruction: { parts: [{ text: newText }] } },
      };
      expect(local.providerInputs).toEqual([
        normal,
        ...(updates ? [contextUpdate] : []),
        long,
        long,
      ]);
      expect(local.setups).toHaveLength(1);
      expect(local.setups[0]?.systemInstruction).toEqual({
        parts: [{ text: instructions }],
      });
      expect(local.setups[0]?.realtimeInputConfig).toMatchObject({
        automaticActivityDetection: {
          disabled: false,
          startOfSpeechSensitivity: "START_SENSITIVITY_LOW",
          endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
          prefixPaddingMs: 300,
          silenceDurationMs: silenceMs,
        },
      });
      expect(local.unexpected).toEqual([]);
    } finally {
      await app.close();
      await local.close();
    }
  });
}

test("Gemini 4 Live reaches the upstream setup and logs text and audio usage", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const local = await fixtures(testInfo.outputDir);
  const app = bootLocalService("telefun", local.supabaseUrl, {
    GEMINI_PROXY_URL: local.proxyUrl,
    NODE_EXTRA_CA_CERTS: local.cert,
  });
  try {
    await runCall(await app.url(), "gemini-4-live");

    expect(local.setups).toHaveLength(1);
    expect(local.setups[0]).toMatchObject({
      model: "models/gemini-4-live",
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } },
        },
      },
    });
    await expect
      .poll(() => local.usage)
      .toMatchObject([
        {
          user_id: USER,
          model_id: "gemini-4-live",
          module: "telefun",
          action: "voice_live",
          input_text_tokens: 100,
          input_audio_tokens: 50,
          output_audio_tokens: 25,
          estimated_cost_usd: 0.000525,
        },
      ]);
    expect(local.unexpected).toEqual([]);
  } finally {
    await app.close();
    await local.close();
  }
});

for (const modelId of [DEFAULT_TELEFUN_LIVE_MODEL_ID, "gemini-4-live"]) {
  test(`Gemini Live context is compressed from 14k down to 10k tokens: ${modelId}`, async ({
    baseURL: _baseURL,
  }, testInfo) => {
    // Gemini Live bills the whole context on every turn; without a trigger
    // it only compresses at 80% of the model limit (~102k tokens).
    const local = await fixtures(testInfo.outputDir);
    const app = bootLocalService("telefun", local.supabaseUrl, {
      GEMINI_PROXY_URL: local.proxyUrl,
      NODE_EXTRA_CA_CERTS: local.cert,
    });
    try {
      await runCall(await app.url(), modelId);

      expect(local.setups).toHaveLength(1);
      expect(local.setups[0]!.contextWindowCompression).toEqual({
        triggerTokens: 14000,
        slidingWindow: { targetTokens: 10000 },
      });
      expect(local.unexpected).toEqual([]);
    } finally {
      await app.close();
      await local.close();
    }
  });
}

test("A trainer turns the context cap off and the next Gemini Live setup is uncapped", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const local = await fixtures(testInfo.outputDir);
  const api = bootLocalService("api", local.supabaseUrl);
  const app = bootLocalService("telefun", local.supabaseUrl, {
    GEMINI_PROXY_URL: local.proxyUrl,
    NODE_EXTRA_CA_CERTS: local.cert,
  });
  try {
    const policyUrl =
      (await api.url()) + "/api/v1/ai/monitoring/telefun-live-policy";
    const headers = {
      Authorization: "Bearer e2e",
      Origin: ORIGIN,
      "Content-Type": "application/json",
    };
    const save = await fetch(policyUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify({ contextCompressionEnabled: false }),
    });
    expect(save.status).toBe(200);
    expect(await save.json()).toMatchObject({ success: true });
    const policy = await fetch(policyUrl, { headers });
    expect(policy.status).toBe(200);
    expect(await policy.json()).toMatchObject({
      success: true,
      data: { contextCompressionEnabled: false, source: "policy" },
    });

    const appUrl = await app.url();
    await runCall(appUrl, DEFAULT_TELEFUN_LIVE_MODEL_ID);
    await runCall(appUrl, "gemini-4-live");
    // Off restores Gemini's own compression settings.
    expect(local.setups.map((setup) => setup.contextWindowCompression)).toEqual([
      { slidingWindow: {} },
      { slidingWindow: {} },
    ]);

    local.failContextPolicyRead();
    await runCall(appUrl, DEFAULT_TELEFUN_LIVE_MODEL_ID);
    expect(local.setups[2]!.contextWindowCompression).toEqual({
      triggerTokens: 14000,
      slidingWindow: { targetTokens: 10000 },
    });
    expect(app.log()).toContain("Could not read live context policy");
    expect(local.unexpected).toEqual([]);
  } finally {
    await app.close();
    await api.close();
    await local.close();
  }
});

test("Gemini 4 Live prices the labelled text share at the text rate when the breakdown is partial", async ({
  baseURL: _baseURL,
}, testInfo) => {
  // Production shape (2026-12-10): TEXT + AUDIO falls a few tokens short of
  // promptTokenCount. Only the unlabelled remainder takes the flat rate.
  const local = await fixtures(testInfo.outputDir, {
    promptTokenCount: 177,
    promptTokensDetails: [
      { modality: "TEXT", tokenCount: 100 },
      { modality: "AUDIO", tokenCount: 50 },
    ],
    responseTokenCount: 25,
    responseTokensDetails: [{ modality: "AUDIO", tokenCount: 25 }],
    totalTokenCount: 202,
  });
  const app = bootLocalService("telefun", local.supabaseUrl, {
    GEMINI_PROXY_URL: local.proxyUrl,
    NODE_EXTRA_CA_CERTS: local.cert,
  });
  try {
    await runCall(await app.url(), "gemini-4-live");

    // 100 × $0.75 + 50 × $3 + 27 × $3 (flat) + 25 × $12 per million.
    await expect
      .poll(() => local.usage)
      .toMatchObject([
        {
          model_id: "gemini-4-live",
          action: "voice_live",
          input_tokens: 177,
          input_text_tokens: 100,
          input_audio_tokens: 50,
          input_unspecified_tokens: 27,
          output_audio_tokens: 25,
          estimated_cost_usd: 0.000606,
        },
      ]);
    expect(local.unexpected).toEqual([]);
  } finally {
    await app.close();
    await local.close();
  }
});

test("Gemini 4 Live applies HIGH policy and completes only after background reasoning is idle", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const local = await fixtures(testInfo.outputDir);
  const api = bootLocalService("api", local.supabaseUrl);
  const app = bootLocalService("telefun", local.supabaseUrl, {
    GEMINI_PROXY_URL: local.proxyUrl,
    NODE_EXTRA_CA_CERTS: local.cert,
  });
  try {
    const policyUrl = (await api.url()) + "/api/v1/ai/monitoring/thinking";
    const headers = {
      Authorization: "Bearer e2e",
      Origin: ORIGIN,
      "Content-Type": "application/json",
    };
    const save = await fetch(policyUrl + "/telefun_live", {
      method: "PUT",
      headers,
      body: JSON.stringify({ thinkingLevel: "HIGH" }),
    });
    expect(await save.json()).toMatchObject({ success: true });
    const policy = await fetch(policyUrl, { headers });
    expect(await policy.json()).toMatchObject({
      success: true,
      data: {
        items: expect.arrayContaining([
          expect.objectContaining({
            scope: "telefun_live",
            label: "Simulasi suara Telefun",
            thinkingLevel: "HIGH",
            source: "policy",
          }),
        ]),
        models: expect.arrayContaining([
          expect.objectContaining({
            id: "gemini-4-live",
            realtime: true,
            supportedLevels: ["MINIMAL", "LOW", "MEDIUM", "HIGH"],
          }),
        ]),
      },
    });

    const messages = await runCall(await app.url(), "gemini-4-live", 2);
    expect(local.setups[0]?.generationConfig.thinkingConfig).toEqual({
      thinkingLevel: "HIGH",
    });
    expect(
      messages
        .filter((m) => m.serverContent?.turnComplete)
        .map((m) => m.serverContent.interactionStatus),
    ).toEqual(["IDLE", "IDLE"]);
    await expect
      .poll(() => local.usage)
      .toMatchObject([
        {
          model_id: "gemini-4-live",
          total_tokens: 175,
          output_tokens: 75,
          output_text_tokens: 50,
          output_audio_tokens: 25,
          estimated_cost_usd: 0.000825,
          live_turn_count: 1,
        },
      ]);
    expect(local.unexpected).toEqual([]);
  } finally {
    await app.close();
    await api.close();
    await local.close();
  }
});
