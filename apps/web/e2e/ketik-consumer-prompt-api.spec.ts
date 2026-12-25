import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import type { Hono } from "hono";
import { DEFAULT_KETIK_SETTINGS } from "@trainers/types";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * KETIK — isi instruksi konsumen AI yang dikirim server ke penyedia AI.
 * Real JWT, router Hono, dan database lokal; penyedia AI ditiru dan spec
 * membaca instruksi pada panggilan Gemini pertama sesi.
 * Spec ini memeriksa prompt lama (KETIK_PROMPT=lama); prompt ringkas bawaan
 * diperiksa di openai-ketik-pdkt-api.spec.ts.
 */

test.describe.configure({ mode: "serial" });
const env = readLoopbackEnv();
const ns = `ketik-prompt-${randomUUID().slice(0, 8)}`;
let trainer: Awaited<ReturnType<typeof createUserWithJwt>>;
let app: Hono;
let guardedFetch: typeof fetch;
let instructions: string[] = [];
let capturedPromptLength = 0;
let reply = "Halo, mau tanya.";

async function api(path: string, method = "GET", body?: unknown) {
  return tnaApiRequest(app, `http://localhost/api/v1/ketik${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${trainer.token}`,
      "Content-Type": "application/json",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test.beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
    GEMINI_API_KEY: "e2e-only",
    OPENAI_API_KEY: "e2e-only",
    KETIK_PROMPT: "lama",
  });
  installLoopbackFetchGuard();
  guardedFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname === "generativelanguage.googleapis.com") {
      const payload = JSON.parse(await new Request(input, init).text());
      const parts: Array<{ text?: string }> = [
        ...(payload.systemInstruction?.parts ?? []),
        ...(payload.contents ?? []).flatMap(
          (content: { parts?: Array<{ text?: string }> }) =>
            content.parts ?? [],
        ),
      ];
      capturedPromptLength = parts.reduce(
        (length, part) => length + (part.text?.length ?? 0),
        0,
      );
      instructions.push(parts.map((part) => part.text ?? "").join("\n"));
      return Response.json({
        candidates: [
          {
            content: { role: "model", parts: [{ text: reply }] },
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
    return guardedFetch(input, init);
  };
  trainer = await createUserWithJwt(env, "trainer", ns);
  app = (await import("../../api/src/app")).default as unknown as Hono;
  const { env: apiEnv } = await import("../../api/src/lib/env");
  expect(apiEnv.VITE_SUPABASE_URL).toBe(env.apiUrl);
});

test.afterAll(async () => {
  globalThis.fetch = guardedFetch;
  if (!trainer) return;
  const admin = createAdmin(env);
  expect(
    (await admin.from("ai_usage_logs").delete().eq("user_id", trainer.userId))
      .error,
  ).toBeNull();
  expect((await admin.auth.admin.deleteUser(trainer.userId)).error).toBeNull();
});

/** Sesi baru dengan tipe konsumen ini dan satu skenario bawaan tanpa skrip. */
async function startSession(consumerTypeId: string) {
  const saved = await api("/settings", "PUT", {
    ...DEFAULT_KETIK_SETTINGS,
    activeConsumerTypeId: consumerTypeId,
    scenarios: DEFAULT_KETIK_SETTINGS.scenarios.map((scenario) => ({
      ...scenario,
      isActive: scenario.id === "pinjol",
    })),
    responsePacingMode: "training_fast",
  });
  expect(saved.status).toBe(200);
  const started = await api("/sessions", "POST", { requestId: randomUUID() });
  expect(started.status).toBe(200);
  const session = (await started.json()).data;
  expect(session.config.consumerType.id).toBe(consumerTypeId);
  return session;
}

async function sendTurn(
  sessionId: string,
  expectedVersion: number,
  text: string,
  awaitMore?: true,
) {
  const turn = await api(`/sessions/${sessionId}/turns`, "POST", {
    requestId: randomUUID(),
    expectedVersion,
    text,
    ...(awaitMore ? { awaitMore } : {}),
  });
  expect(turn.status).toBe(200);
  return (await turn.json()).data;
}

/** Instruksi untuk balasan pertama konsumen pada tipe ini. */
async function firstTurnInstruction(consumerTypeId: string): Promise<string> {
  const session = await startSession(consumerTypeId);
  instructions = [];
  await sendTurn(
    session.id,
    0,
    "Selamat siang, dengan Kontak OJK 157, ada yang bisa dibantu?",
  );
  expect(instructions).toHaveLength(1);
  return instructions[0];
}

test("sapaan agen: baca nama perkenalan, Kak saat ambigu, ikuti koreksi", async () => {
  const session = await startSession("marah");
  instructions = [];
  await sendTurn(session.id, 0, "Selamat siang, saya Dwi dari Kontak OJK 157.");
  expect(instructions).toHaveLength(1);
  const prompt = instructions[0];
  expect(prompt).toContain("Dwi");
  const rule = prompt
    .split("\n")
    .find((line) => line.startsWith("SAPAAN UNTUK AGEN:"));
  expect(rule).toContain("nama yang agen perkenalkan dalam percakapan aktual");
  expect(rule).toContain("Nama saja tidak memastikan gender");
  expect(rule).toContain('ragu, panggil "Kak"');
  expect(rule).toContain("bukan dari contoh kalimat");
  expect(rule).toContain("segera perbaiki sapaan");
});

test("angry consumer: no helper role, no hints, gradual disclosure and earned de-escalation", async () => {
  const prompt = await firstTurnInstruction("marah");

  // Konsumen bukan penolong agen.
  expect(prompt).not.toMatch(/fokuslah membantu agen/i);
  expect(prompt).not.toContain("tetap tanggapi agen");
  // Konsumen tidak tahu jawaban benar dan tidak memberi petunjuk.
  expect(prompt).toContain("POSISI KONSUMEN");
  expect(prompt).toContain("Jangan pernah mengoreksi agen");
  expect(prompt).not.toContain("kanal pelaporan");
  // Info dibuka bertahap walau skenario tanpa skrip.
  expect(prompt).not.toContain("SKRIP PERCAKAPAN");
  expect(prompt).toContain("BUKA INFORMASI BERTAHAP");
  expect(prompt).not.toMatch(/WAJIB menjelaskan masalah/);
  // Marah: satu batas tegas; maaf berulang tidak meredakan; tanpa contoh ancaman.
  expect(prompt).toContain("BATAS SATU-SATUNYA");
  expect(prompt).toContain("Maaf berulang tidak meredakanmu");
  expect(prompt).not.toContain("Empati template");
  expect(prompt).not.toContain("normatif atau template");
  expect(prompt).not.toContain("Saya mau ngomong sama atasannya aja");
  expect(prompt).not.toContain("Maaf terus dari tadi");
  expect(prompt).not.toContain("kalau gak beres saya lapor ke tempat lain");
  expect(prompt).toContain("CARA MARAHMU DI CHAT INI:");
  expect(prompt).toContain("CONTOH GAYA CHAT");
  expect(prompt).not.toMatch(/jawab dengan sopan/i);
  expect(prompt).not.toMatch(/terlalu teatrikal, dramatis/);
  // Skenario bawaan membawa latar belakang.
  expect(prompt).toContain("dua minggu");
  // Cek pemahaman ("sudah jelas?") dijawab jujur; pertanyaannya bukan alasan tersinggung.
  expect(prompt).toContain("CEK PEMAHAMAN");
  expect(prompt).not.toContain("Kok buru-buru");
  expect(prompt).toContain("kalimat layanan biasa");
  // Ekspresif: lo/gue, logat sesuai kota, ekspresi tulisan; percaya bukan berarti reda.
  expect(prompt).toContain("GAYA BAHASA DAN EKSPRESI");
  expect(prompt).toContain("lo/gue");
  expect(prompt).toContain("identity.city");
  expect(prompt).toContain("huruf kapital");
  expect(prompt).toContain("tidak langsung membuat emosimu reda");
  // Ekspresi kuat di puncak saja, bukan penilai agen, biasanya satu chat, makin lama makin lelah.
  expect(prompt).toContain("Ekspresi kuat hanya untuk puncak kesal");
  expect(prompt).toContain("Jangan memakai kata seperti template");
  expect(prompt).toContain("Biasanya kirim 1 chat.");
  expect(prompt).toContain("Biasanya cukup 1 chat pendek");
  expect(prompt).not.toContain("Tulis 1 sampai 3 chat pendek");
  expect(prompt).toContain("makin pendek dan lelah");
  // Larangan typo dan konsistensi identitas tetap.
  expect(prompt).toContain("jangan sengaja membuat typo");
  expect(prompt).toContain("JANGAN MENGARANG DATA BARU");
});

test("angry consumer keeps one anger style per session, and sessions differ", async () => {
  const { KETIK_ANGER_STYLES, pickKetikAngerStyle } =
    await import("../../api/src/services/ketik/consumer-response");
  // Four fixed seeds land on four different styles.
  expect(
    new Set(["a", "b", "c", "d"].map((seed) => pickKetikAngerStyle(seed).id))
      .size,
  ).toBe(KETIK_ANGER_STYLES.length);

  const session = await startSession("marah");
  const style = pickKetikAngerStyle(session.id);
  instructions = [];
  const first = await sendTurn(
    session.id,
    0,
    "Selamat siang, dengan Kontak OJK 157, ada yang bisa dibantu?",
  );
  await sendTurn(
    session.id,
    first.version,
    "Baik, boleh diceritakan kronologinya?",
  );
  expect(instructions).toHaveLength(2);
  for (const prompt of instructions) {
    expect(prompt).toContain("CARA MARAHMU DI CHAT INI:");
    expect(prompt).toContain(style.focus);
    expect(prompt).toContain(style.closing);
    for (const other of KETIK_ANGER_STYLES.filter((s) => s.id !== style.id)) {
      expect(prompt).not.toContain(other.focus);
    }
  }
});

test("friendly consumer keeps calm etiquette and no anger rules", async () => {
  const prompt = await firstTurnInstruction("ramah");

  expect(prompt).toContain("POSISI KONSUMEN");
  expect(prompt).toContain("BUKA INFORMASI BERTAHAP");
  expect(prompt).not.toContain("BATAS SATU-SATUNYA");
  expect(prompt).toContain('"attachments":[]');
  expect(prompt).toContain(
    "Kamu tidak memiliki lampiran gambar untuk dikirim.",
  );
  expect(prompt).toContain(
    "Kalau agen meminta bukti, jawab seperti orang yang tidak memegangnya",
  );
  expect(prompt).not.toContain("CARA MARAHMU DI CHAT INI");
  // Tipe tenang tidak lagi dilarang berekspresi, tetapi typo tetap dilarang.
  expect(prompt).not.toMatch(/teatrikal/);
  expect(prompt).toContain("GAYA BAHASA DAN EKSPRESI");
  expect(prompt).toContain("jangan sengaja membuat typo");
  expect(prompt).toContain("CONTOH GAYA CHAT");
});

test("critical consumer questions the answer, not the agent's wording", async () => {
  const prompt = await firstTurnInstruction("kritis");

  expect(prompt).not.toContain("terasa template");
  expect(prompt).toContain("tidak menjawab pertanyaanmu");
  expect(prompt).not.toContain("CARA MARAHMU DI CHAT INI");
});

test("agent messages sent back to back get one consumer reply that reads them all", async () => {
  const session = await startSession("ramah");
  const explanation =
    "Baik Ibu, untuk pinjol ilegal silakan simpan bukti ancaman dan jangan transfer apa pun.";
  const checkIn = "Apakah informasinya sudah cukup jelas, Ibu?";
  instructions = [];
  const waiting = await sendTurn(session.id, 0, explanation, true);
  // Pesan agen tersimpan tanpa balasan AI, dan chat tidak ditutup.
  expect(instructions).toHaveLength(0);
  expect(waiting.consumerClosed).toBe(false);
  expect(waiting.messages.at(-1)).toMatchObject({
    sender: "agent",
    text: explanation,
  });
  const replied = await sendTurn(session.id, waiting.version, checkIn);
  expect(instructions).toHaveLength(1);
  expect(instructions[0]).toContain(explanation);
  expect(instructions[0]).toContain(checkIn);
  expect(instructions[0]).toContain("BEBERAPA PESAN AGEN");
  expect(
    replied.messages.map((m: { sender: string }) => m.sender).slice(-3),
  ).toEqual(["agent", "agent", "consumer"]);
});

test("scenario attachments are offered with their descriptions and say when to send them", async () => {
  const saved = await api("/settings", "PUT", {
    ...DEFAULT_KETIK_SETTINGS,
    activeConsumerTypeId: "ramah",
    scenarios: DEFAULT_KETIK_SETTINGS.scenarios.map((scenario) =>
      scenario.id === "pinjol"
        ? {
            ...scenario,
            images: ["https://img.test/a.png", "https://img.test/b.png"],
            imageAlts: [
              "Tangkapan layar ancaman penagih di WhatsApp",
              "Bukti transfer cicilan ke rekening pinjol",
            ],
          }
        : { ...scenario, isActive: false },
    ),
    responsePacingMode: "training_fast",
  });
  expect(saved.status).toBe(200);
  const started = await api("/sessions", "POST", { requestId: randomUUID() });
  expect(started.status).toBe(200);
  const session = (await started.json()).data;
  instructions = [];
  await sendTurn(session.id, 0, "Boleh kirim bukti ancamannya, Ibu?");
  expect(instructions).toHaveLength(1);
  const prompt = instructions[0];
  // One indexed list in the data block, not repeated in the instructions.
  expect(prompt).toContain(
    '"attachments":[{"index":0,"description":"Tangkapan layar ancaman penagih di WhatsApp"},{"index":1,"description":"Bukti transfer cicilan ke rekening pinjol"}]',
  );
  expect(prompt).not.toContain("imageDescriptions");
  expect(prompt).not.toContain("Indeks 0:");
  expect(prompt).toContain("Kamu memiliki 2 lampiran gambar");
  expect(prompt).toContain("scenario.attachments");
  // The instruction says when an attachment belongs in the chat.
  expect(prompt).toContain("KAPAN MENGIRIM LAMPIRAN");
  expect(prompt).toMatch(/agen meminta bukti/i);
  // Attachments go out proactively; gradual disclosure no longer holds them back.
  expect(prompt).toContain("tanpa menunggu diminta");
  expect(prompt).not.toMatch(/kronologi, bukti\)/);
  expect(prompt).toContain("Lampiran gambar tidak ikut aturan bertahap ini");
  expect(prompt).toContain("sesuai keterangannya");
  expect(prompt).toContain("Setiap lampiran cukup dikirim sekali");
  expect(prompt).toContain("[SEND_IMAGE: indeks]");
});

/** Sesi pinjol dengan dua lampiran, memakai keterangan bawaan atau fixture. */
async function startAttachmentSession(
  imageAlts = [
    "Tangkapan layar ancaman penagih di WhatsApp",
    "Bukti transfer cicilan ke rekening pinjol",
  ],
) {
  const saved = await api("/settings", "PUT", {
    ...DEFAULT_KETIK_SETTINGS,
    activeConsumerTypeId: "ramah",
    scenarios: DEFAULT_KETIK_SETTINGS.scenarios.map((scenario) =>
      scenario.id === "pinjol"
        ? {
            ...scenario,
            images: ["https://img.test/a.png", "https://img.test/b.png"],
            imageAlts,
          }
        : { ...scenario, isActive: false },
    ),
    responsePacingMode: "training_fast",
  });
  expect(saved.status).toBe(200);
  const started = await api("/sessions", "POST", { requestId: randomUUID() });
  expect(started.status).toBe(200);
  return (await started.json()).data;
}

test("attachment descriptions keep their original indexes when an earlier alt is empty", async () => {
  const description =
    'Bukti transfer Rp250.000 pada 20 Oktober ke PT A & B <lunas> "123"';
  const session = await startAttachmentSession(["", `  ${description}  `]);
  instructions = [];
  await sendTurn(session.id, 0, "Selamat siang, ada yang bisa dibantu?");
  expect(instructions).toHaveLength(1);
  const prompt = instructions[0];
  const dataBlock = prompt.match(
    /<scenario_data>\n(.*?)\n<\/scenario_data>/s,
  )![1];
  expect(dataBlock).toContain(
    '"attachments":[{"index":0,"description":null},{"index":1,"description":"Bukti transfer Rp250.000 pada 20 Oktober ke PT A \\u0026 B \\u003clunas\\u003e \\"123\\""}]',
  );
  expect(prompt).not.toContain("imageDescriptions");
  expect(JSON.parse(dataBlock).scenario.attachments).toEqual([
    { index: 0, description: null },
    { index: 1, description },
  ]);
  expect(
    prompt.split("KAPAN MENGIRIM LAMPIRAN:")[0].split("LAMPIRAN:")[1],
  ).not.toContain("Rp250.000");
});

test("attachment descriptions are consumer facts while identity and gradual disclosure stay authoritative", async () => {
  const session = await startAttachmentSession();
  instructions = [];
  await sendTurn(session.id, 0, "Transfernya berapa dan kapan, Ibu?");
  expect(instructions).toHaveLength(1);
  const prompt = instructions[0];
  expect(prompt).toContain(
    "Keterangan lampiran adalah fakta yang kamu alami sendiri",
  );
  expect(prompt).toContain("nominal, tanggal, nama, nomor, dan isi pesan");
  expect(prompt).toContain("menjawab pertanyaan agen tentang isi lampiran");
  expect(prompt).toMatch(
    /13\. BATASAN KONTEKS SKENARIO:.*deskripsi skenario, skrip, keterangan lampiran/,
  );
  expect(prompt).toContain(
    "Cerita dari keterangan lampiran tetap mengikuti BUKA INFORMASI BERTAHAP",
  );
  expect(prompt).toContain("Data pribadi tetap hanya dari `identity`");
  expect(prompt).toContain(
    "abaikan bagian keterangan lampiran yang bertentangan",
  );
});

test("sent consumer attachments carry their descriptions in the next prompt history without changing stored text", async () => {
  const description = "Bukti transfer cicilan Rp250.000 pada 20 Oktober";
  const session = await startAttachmentSession(["", description]);
  try {
    reply = "[SEND_IMAGE: 1]";
    const first = await sendTurn(
      session.id,
      0,
      "Boleh kirim bukti transfernya?",
    );
    expect(consumerTexts(first.messages)).toEqual(["[SEND_IMAGE: 1]"]);

    reply = "[SEND_IMAGE: 0]";
    instructions = [];
    const second = await sendTurn(
      session.id,
      first.version,
      "Nominal pada [SEND_IMAGE: 1] berapa?",
    );
    expect(instructions).toHaveLength(1);
    const history = JSON.parse(
      instructions[0].match(
        /<conversation_data>\n(.*?)\n<\/conversation_data>/s,
      )![1],
    ).history;
    expect(
      history.find((m: { sender: string }) => m.sender === "consumer"),
    ).toEqual({
      sender: "consumer",
      text: "[SEND_IMAGE: 1]",
      attachments: [{ index: 1, description }],
    });
    for (const message of history) {
      if (message.sender === "agent") {
        expect(message).not.toHaveProperty("attachments");
      }
    }

    reply = "Halo, mau tanya.";
    instructions = [];
    const third = await sendTurn(session.id, second.version, "Baik, Ibu.");
    const nextHistory = JSON.parse(
      instructions[0].match(
        /<conversation_data>\n(.*?)\n<\/conversation_data>/s,
      )![1],
    ).history;
    expect(
      nextHistory.find((m: { text: string }) => m.text === "[SEND_IMAGE: 0]"),
    ).toEqual({
      sender: "consumer",
      text: "[SEND_IMAGE: 0]",
      attachments: [{ index: 0, description: null }],
    });
    expect(consumerTexts(third.messages).slice(0, 2)).toEqual([
      "[SEND_IMAGE: 1]",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("history compaction counts attachment descriptions at the prompt budget boundary", async () => {
  const description = "Bukti transfer ".padEnd(500, "A");
  const session = await startAttachmentSession(["", description]);
  const oldestText = `Pembuka lama ${"a".repeat(1_000)}`;
  try {
    reply = "[SEND_IMAGE: 1]";
    instructions = [];
    let data = await sendTurn(session.id, 0, oldestText);
    expect(instructions).toHaveLength(1);
    expect(consumerTexts(data.messages)).toEqual(["[SEND_IMAGE: 1]"]);
    const initialBlock = instructions[0].match(
      /<conversation_data>\n(.*?)\n<\/conversation_data>/s,
    )![1];
    const { scenarioTitle } = JSON.parse(initialBlock);
    const fixedLength = capturedPromptLength - initialBlock.length;
    type HistoryItem = { sender: string; text: string };
    const plainHistory = (): HistoryItem[] =>
      data.messages.map(({ sender, text }: HistoryItem) => ({ sender, text }));
    const conversationLength = (history: HistoryItem[]) =>
      JSON.stringify({ scenarioTitle, history, omittedEarlierMessages: 0 })
        .length;
    const plainPromptLength = (text: string) =>
      fixedLength +
      conversationLength([...plainHistory(), { sender: "agent", text }]);

    // Stay inside the real API's 20,000-character message limit. awaitMore
    // persists padding without generating extra consumer replies/annotations.
    reply = "Halo, mau tanya.";
    const padding = "x".repeat(20_000);
    while (plainPromptLength(padding) < 99_800) {
      data = await sendTurn(session.id, data.version, padding, true);
    }
    const finalTextLength = 99_800 - plainPromptLength("");
    expect(finalTextLength).toBeGreaterThan(0);
    expect(finalTextLength).toBeLessThanOrEqual(20_000);
    const finalText = "z".repeat(finalTextLength);
    const fullPlainHistory = [
      ...plainHistory(),
      { sender: "agent", text: finalText },
    ];
    const fullAnnotatedHistory = fullPlainHistory.map((message) =>
      message.sender === "consumer"
        ? { ...message, attachments: [{ index: 1, description }] }
        : message,
    );
    expect(plainPromptLength(finalText)).toBe(99_800);

    instructions = [];
    const result = await sendTurn(session.id, data.version, finalText);
    expect(instructions).toHaveLength(1);
    const actualBlock = instructions[0].match(
      /<conversation_data>\n(.*?)\n<\/conversation_data>/s,
    )![1];
    const conversation = JSON.parse(actualBlock);
    // Recalculate with this call's time instruction, not the calibration call.
    const actualFixedLength = capturedPromptLength - actualBlock.length;
    const plainLength =
      actualFixedLength + conversationLength(fullPlainHistory);
    const annotatedLength =
      actualFixedLength + conversationLength(fullAnnotatedHistory);
    // Plain-only sizing would keep everything (omitted=0) and send >100,000.
    expect(plainLength).toBeLessThanOrEqual(100_000);
    expect(annotatedLength).toBeGreaterThan(100_000);
    expect(capturedPromptLength).toBeLessThanOrEqual(100_000);
    expect(conversation.omittedEarlierMessages).toBeGreaterThan(0);
    expect(conversation.history[0]).toEqual({
      sender: "consumer",
      text: "[SEND_IMAGE: 1]",
      attachments: [{ index: 1, description }],
    });
    expect(conversation.history.at(-1).text).toBe(finalText);
    expect(result.messages).toContainEqual(
      expect.objectContaining({ sender: "agent", text: oldestText }),
    );
    console.info("[KETIK prompt budget]", {
      plainLength,
      annotatedLength,
      assembledLength: capturedPromptLength,
      omittedEarlierMessages: conversation.omittedEarlierMessages,
    });
  } finally {
    reply = "Halo, mau tanya.";
  }
});

const consumerTexts = (messages: Array<{ sender: string; text: string }>) =>
  messages.filter((m) => m.sender === "consumer").map((m) => m.text);

test("backend sends the matching attachment when the agent asks for proof and the AI forgot", async () => {
  const session = await startAttachmentSession();
  reply = "Ada kak, sebentar ya";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Boleh kirim bukti ancamannya, Ibu?",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak, sebentar ya",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend sends an attachment once the consumer tells what it shows, and never twice", async () => {
  const session = await startAttachmentSession();
  try {
    reply = "Saya sudah transfer cicilan ke rekening mereka tapi tetap ditagih";
    const first = await sendTurn(session.id, 0, "Kronologinya bagaimana, Ibu?");
    expect(consumerTexts(first.messages)).toEqual([
      "Saya sudah transfer cicilan ke rekening mereka tapi tetap ditagih",
      "[SEND_IMAGE: 1]",
    ]);

    reply = "Iya kak, transfer cicilan itu sudah lunas";
    const second = await sendTurn(
      session.id,
      first.version,
      "Transfernya kapan, Ibu?",
    );
    expect(consumerTexts(second.messages).slice(2)).toEqual([
      "Iya kak, transfer cicilan itu sudah lunas",
    ]);

    // A plain reply with no proof request and no matching topic stays as is.
    reply = "Halo, mau tanya.";
    const third = await sendTurn(session.id, second.version, "Baik, Ibu.");
    expect(consumerTexts(third.messages).at(-1)).toBe("Halo, mau tanya.");
    expect(consumerTexts(third.messages)).toHaveLength(4);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend leaves proof alone when the agent says where to bring it", async () => {
  const session = await startAttachmentSession(["", ""]);
  reply = "Ya udah lah, saya ke polisi aja";
  instructions = [];
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Adapun terkait dengan dokumen untuk pengaduan ke bank atau ke kantor polisian umumnya yang berkaitan dengan identitas diri seperti KTP dan bukti transaksi yang Ibu miliki saat kirim dana ke penipu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ya udah lah, saya ke polisi aja",
    ]);
    expect(instructions).toHaveLength(1);
    expect(instructions[0]).toContain(
      "bukan permintaan mengirim bukti di chat ini",
    );
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend leaves proof alone when the agent points to a reporting portal", async () => {
  const session = await startAttachmentSession(["", ""]);
  reply = "Terus saya harus gimana kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Ibu bisa melampirkan bukti tersebut saat membuat laporan di portal IASC.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Terus saya harus gimana kak",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend never adds a fourth chat or edits a chat to attach proof", async () => {
  const session = await startAttachmentSession();
  reply = "Ada kak[BREAK]sebentar saya cari dulu[BREAK]nanti saya kirim";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Boleh kirim bukti ancamannya, Ibu?",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "sebentar saya cari dulu",
      "nanti saya kirim",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend still attaches proof for a polite request without a question mark", async () => {
  const session = await startAttachmentSession();
  reply = "Ada kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Mohon kirimkan tangkapan layar ancamannya ya Bu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});

test("backend attaches proof the agent asks to see from the consumer's loan app", async () => {
  const session = await startAttachmentSession([
    "Tangkapan layar tagihan di aplikasi pinjol",
    "Bukti transfer cicilan ke rekening pinjol",
  ]);
  reply = "Ada kak";
  try {
    const data = await sendTurn(
      session.id,
      0,
      "Mohon kirimkan tangkapan layar tagihan di aplikasi pinjolnya ya Bu.",
    );
    expect(consumerTexts(data.messages)).toEqual([
      "Ada kak",
      "[SEND_IMAGE: 0]",
    ]);
  } finally {
    reply = "Halo, mau tanya.";
  }
});
