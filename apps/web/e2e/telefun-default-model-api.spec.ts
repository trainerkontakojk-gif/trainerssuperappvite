import { expect, test } from "@playwright/test";
import {
  DEFAULT_TELEFUN_LIVE_MODEL_ID,
  TELEFUN_LIVE_MODELS,
  type AiModelPolicyListResponse,
} from "@trainers/types";
import {
  agent,
  app,
  call,
  env,
  quoted,
  resetModelPolicies,
  setupModelPolicySuite,
  teardownModelPolicySuite,
  trainer,
} from "./helpers/monitoringModelsApiHarness";
import { runSql } from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

/**
 * Model panggilan Telefun di Monitoring -> Model pada backend lokal sungguhan:
 * menjadi bawaan semua user, mengganti pilihan lama setiap kali diubah, dan
 * tetap bisa diganti user untuk akunnya sendiri.
 */

const POLICY = "/monitoring/models/telefun_live";
const GEMINI_31 = "gemini-3.1-flash-live-preview";
const GEMINI_4 = "gemini-4-live";
const GPT_LIVE = "openai-gpt-live-1.2";

const SETTINGS = {
  selectedModel: DEFAULT_TELEFUN_LIVE_MODEL_ID,
  voiceName: "",
  consumerName: "Siti",
  consumerGender: "female",
  maxCallDuration: 10,
};

function settings(method: "GET" | "PUT", body?: unknown) {
  return tnaApiRequest(app, "http://localhost/api/v1/telefun/settings", {
    method,
    headers: {
      Authorization: `Bearer ${agent.token}`,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

async function readSettings() {
  const response = await settings("GET");
  expect(response.status).toBe(200);
  return ((await response.json()) as { data: Record<string, unknown> | null })
    .data;
}

/** Simpan pengaturan agen seperti web: revisi yang terakhir dibaca ikut dikirim. */
async function saveModel(modelId: string, revision: unknown) {
  const response = await settings("PUT", {
    ...SETTINGS,
    selectedModel: modelId,
    telefunModelId: modelId,
    telefunTransport: "gemini-live",
    telefunModelDefaultRevision: revision,
  });
  expect(response.status).toBe(200);
}

async function setDefault(modelId: string) {
  expect((await call("PUT", POLICY, { modelId })).status).toBe(200);
}

test.beforeAll(setupModelPolicySuite);
test.afterAll(teardownModelPolicySuite);
test.beforeEach(async () => {
  await resetModelPolicies();
  runSql(
    env,
    `DELETE FROM user_settings WHERE user_id=${quoted(agent.userId)};`,
  );
});

test("Monitoring menawarkan semua model suara, termasuk yang bertarif per menit", async () => {
  const response = await call("GET", "/monitoring/models");
  const { data } = (await response.json()) as {
    data: AiModelPolicyListResponse;
  };
  const item = data.items.find(({ label }) => label === "Panggilan Telefun");
  expect(item).toMatchObject({
    task: "telefun_live",
    modelId: DEFAULT_TELEFUN_LIVE_MODEL_ID,
    source: "code",
  });
  expect(item?.eligible.map(({ id }) => id).sort()).toEqual(
    TELEFUN_LIVE_MODELS.map(({ id }) => id).sort(),
  );
  expect(item?.eligible.find(({ id }) => id === GPT_LIVE)?.hasPricing).toBe(
    true,
  );

  await setDefault(GPT_LIVE);
  expect(
    (await call("PUT", POLICY, { modelId: "gemini-3.8-flash" })).status,
  ).toBe(400);
  expect(
    (await call("PUT", POLICY, { modelId: GEMINI_4 }, agent.token)).status,
  ).toBe(403);
});

test("bawaan Monitoring dipakai user baru dan mengganti pilihan lama", async () => {
  // Sebelum pernah diatur, pilihan user tidak berubah.
  await saveModel(GEMINI_31, undefined);
  expect(await readSettings()).toMatchObject({ telefunModelId: GEMINI_31 });

  await setDefault(GEMINI_4);
  expect(await readSettings()).toMatchObject({
    telefunModelId: GEMINI_4,
    selectedModel: GEMINI_4,
    telefunTransport: "gemini-live",
    telefunDefaultModelId: GEMINI_4,
    // Pengaturan lain milik user tidak ikut berubah.
    maxCallDuration: 10,
  });

  runSql(
    env,
    `DELETE FROM user_settings WHERE user_id=${quoted(agent.userId)};`,
  );
  expect(await readSettings()).toMatchObject({ telefunModelId: GEMINI_4 });
});

test("user bisa mengganti untuk akunnya sampai bawaan diubah lagi", async () => {
  await setDefault(GEMINI_4);
  const first = await readSettings();
  await saveModel(GEMINI_31, first?.telefunModelDefaultRevision);
  expect(await readSettings()).toMatchObject({
    telefunModelId: GEMINI_31,
    telefunDefaultModelId: GEMINI_4,
  });

  // "Pakai bawaan" di Monitoring juga perubahan bawaan.
  expect((await call("DELETE", POLICY)).status).toBe(200);
  expect(await readSettings()).toMatchObject({
    telefunModelId: DEFAULT_TELEFUN_LIVE_MODEL_ID,
  });

  // Kembali ke bawaan yang sama tidak menghidupkan pilihan lama.
  await setDefault(GEMINI_4);
  expect(await readSettings()).toMatchObject({ telefunModelId: GEMINI_4 });
});

test("simpanan dari halaman yang dibuka sebelum perubahan tidak menahan model lama", async () => {
  await setDefault(GEMINI_31);
  const stale = await readSettings();
  expect(
    (await call("PUT", POLICY, { modelId: GEMINI_4 }, trainer.token)).status,
  ).toBe(200);
  await saveModel(GEMINI_31, stale?.telefunModelDefaultRevision);
  expect(await readSettings()).toMatchObject({ telefunModelId: GEMINI_4 });
});
