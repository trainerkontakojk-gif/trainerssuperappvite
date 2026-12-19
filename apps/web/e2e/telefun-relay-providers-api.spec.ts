import { once } from "node:events";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { createRequire } from "node:module";
import { expect, test } from "@playwright/test";
import { bootLocalService } from "./helpers/bootLocalService";

// Real Telefun server, fake OpenAI Realtime and Eleven Realtime WebSocket
// servers on loopback. The browser side speaks the same Gemini-shaped
// protocol it uses today; the Telefun server translates for the provider.
const require = createRequire(
  new URL("../../telefun/package.json", import.meta.url),
);
const { WebSocket, WebSocketServer } =
  require("ws") as typeof import("../../telefun/node_modules/@types/ws");
const USER = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";
const ORIGIN = "http://127.0.0.1:3005";
const AGENT_LINE = "Selamat pagi, dengan Budi.";
const HOLD_CUE = "[TELEFUN_CONTROL:HOLD_END] WAJAR";
// 20 ms of 16 kHz mono PCM16 from the browser.
const BROWSER_AUDIO = Buffer.alloc(640, 1);
const PROVIDER_AUDIO = Buffer.from([1, 0, 2, 0, 3, 0, 4, 0]).toString("base64");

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

// One fake realtime provider. It answers session.update, reports the agent's
// line as an input transcript, and answers each response.create with one
// audio chunk, one transcript and response.done.
async function fakeProvider(consumerLine: string, usage: unknown) {
  const connections: { url: string; headers: IncomingHttpHeaders }[] = [];
  const events: Record<string, any>[] = [];
  const http = createServer((_req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server: http });
  wss.on("connection", (socket, req) => {
    connections.push({ url: req.url ?? "", headers: req.headers });
    socket.send(
      JSON.stringify({ type: "session.created", session: { id: "sess_1" } }),
    );
    socket.on("message", (raw) => {
      const event = JSON.parse(String(raw));
      events.push(event);
      if (event.type === "session.update") {
        socket.send(
          JSON.stringify({ type: "session.updated", session: event.session }),
        );
        socket.send(
          JSON.stringify({
            type: "conversation.item.input_audio_transcription.completed",
            item_id: "item_agent",
            content_index: 0,
            transcript: AGENT_LINE,
          }),
        );
      }
      if (event.type === "response.create") {
        for (const step of [
          { type: "response.created", response: { id: "resp_1" } },
          {
            type: "response.output_audio.delta",
            response_id: "resp_1",
            delta: PROVIDER_AUDIO,
          },
          {
            type: "response.output_audio_transcript.delta",
            response_id: "resp_1",
            delta: consumerLine,
          },
          {
            type: "response.done",
            response: { id: "resp_1", status: "completed", usage },
          },
        ])
          socket.send(JSON.stringify(step));
      }
    });
  });
  const port = await listen(http);
  return {
    port,
    connections,
    events,
    async close() {
      for (const client of wss.clients) client.terminate();
      wss.close();
      await close(http);
    },
  };
}

async function supabaseStub() {
  const saved: Record<string, any>[] = [];
  const usage: Record<string, any>[] = [];
  const unexpected: string[] = [];
  const server = createServer((req, res) => {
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
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    saved,
    usage,
    unexpected,
    close: () => close(server),
  };
}

async function openCall(url: string, modelId: string) {
  const ws = new WebSocket(url.replace("http:", "ws:") + "/ws", {
    origin: ORIGIN,
  });
  const received: Record<string, any>[] = [];
  let closeReason: string | undefined;
  const closed = once(ws, "close").then(([code, reason]) => {
    closeReason = `${code} ${String(reason)}`;
  });
  ws.on("message", (raw) => received.push(JSON.parse(String(raw))));
  await once(ws, "open");
  ws.send(
    JSON.stringify({ type: "authenticate", token: "e2e", sessionId: SESSION }),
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
    }),
  );
  return {
    ws,
    received,
    closed,
    closeReason: () => closeReason,
    async hangUp() {
      ws.close(1000);
      await closed;
    },
  };
}

// The browser's own messages: setup, one audio chunk, one hold-end cue.
async function speakOneTurn(call: Awaited<ReturnType<typeof openCall>>) {
  await expect
    .poll(
      () =>
        call.closeReason() ??
        call.received.find((m) => m.type === "telefun_session_configured")
          ?.modelId,
    )
    .toBeTruthy();
  call.ws.send(JSON.stringify({ setup: {} }));
  await expect
    .poll(() => call.received.some((m) => m.setupComplete))
    .toBe(true);
  call.ws.send(
    JSON.stringify({
      realtimeInput: {
        audio: {
          mimeType: "audio/pcm;rate=16000",
          data: BROWSER_AUDIO.toString("base64"),
        },
      },
    }),
  );
  call.ws.send(JSON.stringify({ realtimeInput: { text: HOLD_CUE } }));
  await expect
    .poll(() => call.received.filter((m) => m.serverContent?.turnComplete))
    .toHaveLength(1);
}

function bootTelefun(supabaseUrl: string, env: NodeJS.ProcessEnv) {
  return bootLocalService("telefun", supabaseUrl, env);
}

test("OpenAI Realtime runs through the Telefun server over WebSocket", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const supabase = await supabaseStub();
  const openai = await fakeProvider("(menghela napas) Saya sudah bayar.", {
    input_tokens: 1200,
    output_tokens: 300,
    total_tokens: 1500,
    input_token_details: {
      text_tokens: 1000,
      audio_tokens: 200,
      cached_tokens: 0,
      cached_tokens_details: { text_tokens: 0, audio_tokens: 0 },
    },
    output_token_details: { text_tokens: 60, audio_tokens: 240 },
  });
  const app = bootTelefun(supabase.url, {
    OPENAI_REALTIME_URL: `ws://127.0.0.1:${openai.port}/v1/realtime`,
  });
  try {
    const call = await openCall(await app.url(), "openai-realtime-2.1");
    await speakOneTurn(call);

    // The provider key and model stay on the server side of the hop.
    expect(openai.connections).toHaveLength(1);
    expect(openai.connections[0]!.url).toBe(
      "/v1/realtime?model=gpt-realtime-2.1",
    );
    expect(openai.connections[0]!.headers.authorization).toBe(
      "Bearer e2e-openai",
    );
    const session = openai.events.find(
      (e) => e.type === "session.update",
    )!.session;
    expect(session.instructions).toBe("Latihan lokal.");
    expect(session.output_modalities).toEqual(["audio"]);
    expect(session.audio.input.format).toEqual({
      type: "audio/pcm",
      rate: 24000,
    });
    // gpt-4o-mini-transcribe shuts down 2027-02-26; its successor takes a
    // `languages` array instead of `language`.
    expect(session.audio.input.transcription).toEqual({
      model: "gpt-live-transcribe",
      languages: ["id"],
    });
    expect(session.audio.input.turn_detection.type).toBe("server_vad");
    // "Kore" is a female Gemini voice, so the OpenAI voice is female too.
    expect(["coral", "marin", "sage", "shimmer"]).toContain(
      session.audio.output.voice,
    );

    // 16 kHz browser audio is resampled to OpenAI's 24 kHz.
    const append = openai.events.find(
      (e) => e.type === "input_audio_buffer.append",
    )!;
    expect(Buffer.from(append.audio, "base64").length).toBe(960);

    // The hold-end cue becomes a user text item that asks for a reply.
    const cueIndex = openai.events.findIndex(
      (e) =>
        e.type === "conversation.item.create" &&
        e.item?.content?.[0]?.text === HOLD_CUE,
    );
    expect(cueIndex).toBeGreaterThan(-1);
    expect(openai.events[cueIndex + 1]?.type).toBe("response.create");

    // Provider audio reaches the browser as Gemini-shaped inline audio.
    const audioPart = call.received.find(
      (m) => m.serverContent?.modelTurn?.parts,
    )!.serverContent.modelTurn.parts[0].inlineData;
    expect(audioPart).toEqual({
      mimeType: "audio/pcm;rate=24000",
      data: PROVIDER_AUDIO,
    });

    await call.hangUp();
    await expect
      .poll(() => supabase.saved.find((row) => Array.isArray(row.messages)))
      .toBeTruthy();
    const row = supabase.saved.find((r) => Array.isArray(r.messages))!;
    expect(
      row.messages.map((m: { speaker: string; text: string }) => ({
        speaker: m.speaker,
        text: m.text,
      })),
    ).toEqual([
      { speaker: "agent", text: AGENT_LINE },
      { speaker: "consumer", text: "Saya sudah bayar." },
    ]);

    await expect.poll(() => supabase.usage).toHaveLength(1);
    const usageRow = supabase.usage[0]!;
    expect(usageRow).toMatchObject({
      provider: "openai",
      model_id: "openai-realtime-2.1",
      module: "telefun",
      action: "voice_live",
      input_tokens: 1200,
      output_tokens: 300,
    });
    // No DB pricing row: the published per-token rates still price the call.
    expect(usageRow.final_cost_usd).toBeGreaterThan(0);
    expect(supabase.unexpected).toEqual([]);
    expect(app.log()).not.toContain("e2e-openai");
    expect(app.log()).not.toMatch(/Uncaught|Unhandled Rejection/);
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await openai.close();
    await supabase.close();
  }
});

test("Eleven Realtime runs through the Telefun server and bills per minute", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const supabase = await supabaseStub();
  const eleven = await fakeProvider("[sighs] Iya, saya tunggu.", null);
  const app = bootTelefun(supabase.url, {
    ELEVENLABS_API_KEY: "e2e-eleven",
    ELEVENLABS_REALTIME_URL: `ws://127.0.0.1:${eleven.port}/v1/convai/realtime`,
  });
  try {
    const call = await openCall(await app.url(), "elevenlabs-realtime-v1-max");
    await speakOneTurn(call);

    expect(eleven.connections).toHaveLength(1);
    expect(eleven.connections[0]!.url).toBe("/v1/convai/realtime");
    expect(eleven.connections[0]!.headers["xi-api-key"]).toBe("e2e-eleven");
    expect(eleven.connections[0]!.headers.authorization).toBeUndefined();
    const session = eleven.events.find(
      (e) => e.type === "session.update",
    )!.session;
    expect(session.model).toBe("eleven_realtime_v1_max");
    expect(session.instructions).toBe("Latihan lokal.");
    expect(session.audio.input.format).toEqual({
      type: "audio/pcm",
      rate: 16000,
    });
    expect(session.audio.input.turn_detection.type).toBe("semantic_vad");
    expect(session.audio.input.transcription).toEqual({ language: "id" });
    expect(session.audio.output.format).toEqual({ type: "audio/pcm" });
    expect(typeof session.audio.output.voice).toBe("string");
    // Telefun's 15-minute cap must end the call, not ElevenLabs' 10-minute default.
    expect(session.max_duration_seconds).toBeGreaterThanOrEqual(900);

    // ElevenLabs takes 16 kHz input directly.
    const append = eleven.events.find(
      (e) => e.type === "input_audio_buffer.append",
    )!;
    expect(Buffer.from(append.audio, "base64").length).toBe(640);

    await call.hangUp();
    await expect
      .poll(() => supabase.saved.find((row) => Array.isArray(row.messages)))
      .toBeTruthy();
    const row = supabase.saved.find((r) => Array.isArray(r.messages))!;
    // Expressive audio tags never reach the saved transcript.
    expect(
      row.messages.map((m: { speaker: string; text: string }) => ({
        speaker: m.speaker,
        text: m.text,
      })),
    ).toEqual([
      { speaker: "agent", text: AGENT_LINE },
      { speaker: "consumer", text: "Iya, saya tunggu." },
    ]);

    await expect.poll(() => supabase.usage).toHaveLength(1);
    const usageRow = supabase.usage[0]!;
    expect(usageRow).toMatchObject({
      provider: "elevenlabs",
      model_id: "elevenlabs-realtime-v1-max",
      module: "telefun",
      action: "voice_live",
    });
    expect(usageRow.raw_usage_metadata.billing_model).toBe(
      "elevenlabs_realtime_per_minute_v1",
    );
    expect(usageRow.per_minute_cost_usd).toBe(0.08);
    expect(usageRow.final_cost_usd).toBeGreaterThan(0);
    expect(supabase.unexpected).toEqual([]);
    expect(app.log()).not.toContain("e2e-eleven");
    expect(app.log()).not.toMatch(/Uncaught|Unhandled Rejection/);
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await eleven.close();
    await supabase.close();
  }
});

// Fake GPT-Live: its own protocol (session.start, appends, no response.done).
// It reports the agent's line, answers an appended instruction with one audio
// chunk and one transcript, and reports cumulative voice seconds.
async function fakeGptLive(consumerLine: string, voiceSeconds: number) {
  const connections: { url: string; headers: IncomingHttpHeaders }[] = [];
  const events: Record<string, any>[] = [];
  const http = createServer((_req, res) => res.writeHead(404).end());
  const wss = new WebSocketServer({ server: http });
  wss.on("connection", (socket, req) => {
    connections.push({ url: req.url ?? "", headers: req.headers });
    socket.on("message", (raw) => {
      const event = JSON.parse(String(raw));
      events.push(event);
      if (event.type === "session.start") {
        socket.send(
          JSON.stringify({
            type: "session.started",
            session: { id: "sess_live", ...event.session },
          }),
        );
        socket.send(
          JSON.stringify({
            type: "session.input_transcript.delta",
            delta: AGENT_LINE,
            start_ms: 0,
            end_ms: 900,
          }),
        );
      }
      if (event.type === "session.instructions.append") {
        for (const step of [
          {
            type: "session.output_audio.delta",
            delta: PROVIDER_AUDIO,
            start_ms: 1000,
            end_ms: 1100,
          },
          {
            type: "session.output_transcript.delta",
            delta: consumerLine,
            start_ms: 1000,
            end_ms: 1100,
          },
          {
            type: "session.usage.updated",
            usage: { seconds: voiceSeconds },
            context_window: { usage_ratio: 0.01 },
          },
        ])
          socket.send(JSON.stringify(step));
      }
    });
  });
  const port = await listen(http);
  return {
    port,
    connections,
    events,
    async close() {
      for (const client of wss.clients) client.terminate();
      wss.close();
      await close(http);
    },
  };
}

// GPT-Live 1.2 (OpenAI changelog 2026-12-18) uses the same protocol and the
// same $0.05 per active voice minute as 1.1; Telefun sends no video.
for (const { name, modelId, wireModel } of [
  {
    name: "GPT-Live 1.1",
    modelId: "openai-gpt-live-1.1",
    wireModel: "gpt-live-1.1",
  },
  {
    name: "GPT-Live 1.2",
    modelId: "openai-gpt-live-1.2",
    wireModel: "gpt-live-1.2",
  },
]) {
  test(`${name} runs through the Telefun server and bills per voice minute`, async ({
    baseURL: _baseURL,
  }, testInfo) => {
    const supabase = await supabaseStub();
    const live = await fakeGptLive("Saya sudah tunggu lama.", 90);
    const app = bootTelefun(supabase.url, {
      OPENAI_LIVE_URL: `ws://127.0.0.1:${live.port}/v1/live/sessions`,
    });
    try {
      const call = await openCall(await app.url(), modelId);
      await expect
        .poll(
          () =>
            call.closeReason() ??
            call.received.find((m) => m.type === "telefun_session_configured")
              ?.modelId,
        )
        .toBe(modelId);
      // A tone note shapes the next reply without asking for one.
      call.ws.send(
        JSON.stringify({
          clientContent: {
            turns: [{ role: "user", parts: [{ text: "Nada agen ketus." }] }],
            turnComplete: false,
          },
        }),
      );
      // The synthesized end of turn comes after the audio stops.
      await speakOneTurn(call);

      expect(live.connections).toHaveLength(1);
      expect(live.connections[0]!.url).toBe("/v1/live/sessions");
      expect(live.connections[0]!.headers.authorization).toBe(
        "Bearer e2e-openai",
      );
      const start = live.events.find((e) => e.type === "session.start")!;
      // GPT-Live rejects unknown session fields, so only these are sent.
      expect(Object.keys(start.session).sort()).toEqual([
        "audio",
        "delegation",
        "instructions",
        "model",
      ]);
      expect(start.session.model).toBe(wireModel);
      expect(start.session.instructions).toBe("Latihan lokal.");
      expect(start.session.delegation).toEqual({ type: "client" });
      expect(start.session.audio.format).toEqual({
        type: "audio/pcm",
        rate: 24000,
      });
      expect(typeof start.session.audio.output.voice).toBe("string");

      // 16 kHz browser audio is resampled to GPT-Live's 24 kHz.
      const append = live.events.find(
        (e) => e.type === "session.input_audio.append",
      )!;
      expect(Buffer.from(append.audio, "base64").length).toBe(960);

      expect(
        live.events.find((e) => e.type === "session.thinking.append"),
      ).toMatchObject({ delegation_id: null, content: "Nada agen ketus." });
      expect(
        live.events.find((e) => e.type === "session.instructions.append"),
      ).toMatchObject({ delegation_id: null, content: HOLD_CUE });
      // No Realtime-protocol events leak into a GPT-Live session.
      expect(
        live.events.filter(
          (e) =>
            e.type === "response.create" || e.type === "conversation.item.create",
        ),
      ).toEqual([]);

      const audioPart = call.received.find(
        (m) => m.serverContent?.modelTurn?.parts,
      )!.serverContent.modelTurn.parts[0].inlineData;
      expect(audioPart).toEqual({
        mimeType: "audio/pcm;rate=24000",
        data: PROVIDER_AUDIO,
      });

      await call.hangUp();
      await expect
        .poll(() => supabase.saved.find((row) => Array.isArray(row.messages)))
        .toBeTruthy();
      const row = supabase.saved.find((r) => Array.isArray(r.messages))!;
      expect(
        row.messages.map((m: { speaker: string; text: string }) => ({
          speaker: m.speaker,
          text: m.text,
        })),
      ).toEqual([
        { speaker: "agent", text: AGENT_LINE },
        { speaker: "consumer", text: "Saya sudah tunggu lama." },
      ]);

      await expect.poll(() => supabase.usage).toHaveLength(1);
      const usageRow = supabase.usage[0]!;
      expect(usageRow).toMatchObject({
        provider: "openai",
        model_id: modelId,
        module: "telefun",
        action: "voice_live",
        per_minute_cost_usd: 0.05,
        // The provider's own voice seconds, not the wall-clock call length.
        session_duration_ms: 90_000,
        final_cost_usd: 0.075,
      });
      expect(usageRow.raw_usage_metadata.billing_model).toBe(
        "openai_gpt_live_per_minute_v1",
      );
      expect(supabase.unexpected).toEqual([]);
      expect(app.log()).not.toContain("e2e-openai");
      expect(app.log()).not.toMatch(/Uncaught|Unhandled Rejection/);
    } finally {
      await app.close();
      await testInfo.attach("service-log", {
        body: app.log(),
        contentType: "text/plain",
      });
      await live.close();
      await supabase.close();
    }
  });
}

test("A relay model without a server key is refused before any provider call", async ({
  baseURL: _baseURL,
}, testInfo) => {
  const supabase = await supabaseStub();
  const eleven = await fakeProvider("tidak dipakai", null);
  const app = bootTelefun(supabase.url, {
    ELEVENLABS_REALTIME_URL: `ws://127.0.0.1:${eleven.port}/v1/convai/realtime`,
  });
  try {
    const call = await openCall(await app.url(), "elevenlabs-realtime-v1-mini");
    await call.closed;
    expect(call.closeReason()).toBe(
      "4002 Telefun configuration rejected: provider_api_key_missing",
    );
    expect(eleven.connections).toEqual([]);
    expect(supabase.unexpected).toEqual([]);
  } finally {
    await app.close();
    await testInfo.attach("service-log", {
      body: app.log(),
      contentType: "text/plain",
    });
    await eleven.close();
    await supabase.close();
  }
});
