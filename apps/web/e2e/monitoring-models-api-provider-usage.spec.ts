/**
 * Monitoring AI Model Policy E2E API tests.
 * Backend nyata in-process + Supabase lokal disposable.
 *
 * Verifikasi:
 * 1. Tabel kosong -> GET mengembalikan source: "code" dan codeDefault untuk semua tugas.
 * 2. PUT model eligible yang punya harga -> tersimpan, audit bertambah satu baris, GET mengembalikan source: "policy".
 * 3. PUT ditolak: model tanpa harga (MODEL_NO_PRICING), model tanpa audio untuk telefun_assessment (MODEL_NOT_ELIGIBLE),
 *    fallback sama dengan primary (FALLBACK_SAME_AS_PRIMARY), tugas tidak dikenal (TASK_UNKNOWN).
 * 4. Role tanpa capability (agent/leader) -> 403 untuk PUT/DELETE/GET.
 * 5. Baris berisi model tidak di registry -> resolve mengembalikan codeDefault.
 * 6. DELETE -> kembali ke codeDefault, audit tercatat.
 */

import { resetSidakReferenceCache } from "./helpers/resetSidakReferenceCache";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { tnaApiRequest } from "./helpers/tnaApi";
import { createAdmin, runSql } from "./helpers/sidakRealBackend";
import { DEFAULT_KETIK_SETTINGS, AI_TASK_DEFINITIONS } from "@trainers/types";
import {
  env,
  ns,
  app,
  trainer,
  call,
  setupModelPolicySuite,
  teardownModelPolicySuite,
  resetModelPolicies,
} from "./helpers/monitoringModelsApiHarness";

test.beforeAll(setupModelPolicySuite);

test.afterAll(teardownModelPolicySuite);

test.beforeEach(resetModelPolicies);

const gemini4StandardRates: Partial<
  Record<
    string,
    { input: number; output: number; cachedInput: number; fixtureCost: number }
  >
> = {
  "gemini-helium": {
    input: 1.5,
    output: 7.5,
    cachedInput: 0.075,
    fixtureCost: 0.0111,
  },
  "gemini-4-neon": {
    input: 3,
    output: 15,
    cachedInput: 0.15,
    fixtureCost: 0.0222,
  },
};

for (const selectedModel of [
  "gemini-3.5-flash-lite",
  ...Object.keys(gemini4StandardRates),
]) {
  const rates = gemini4StandardRates[selectedModel];
  test(`selected SIDAK and KETIK models reach the provider and ai_usage_logs (${selectedModel})`, async () => {
    const requestedModels: string[] = [];
    const server = createServer(async (req, res) => {
      for await (const _chunk of req) {
        /* drain request */
      }
      requestedModels.push(req.url ?? "");
      const text = req.url?.includes("generateContent")
        ? JSON.stringify({
            scores: {
              final: 80,
              empathy: 80,
              probing: 80,
              resolution: 80,
              typo: 80,
              compliance: 80,
            },
            summary: "Local policy review",
            strengths: ["Jelas"],
            weaknesses: ["Probing"],
            coachingFocus: ["Verifikasi"],
          })
        : "Local forecast";
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          candidates: [
            {
              content: { role: "model", parts: [{ text }] },
              finishReason: "STOP",
            },
          ],
          usageMetadata: rates
            ? {
                promptTokenCount: 10000,
                cachedContentTokenCount: 8000,
                candidatesTokenCount: 500,
                thoughtsTokenCount: 500,
                totalTokenCount: 11000,
              }
            : {
                promptTokenCount: 10,
                candidatesTokenCount: 5,
                totalTokenCount: 15,
              },
        }),
      );
    });
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Loopback provider unavailable");
    const guarded = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      return guarded(
        url.hostname === "generativelanguage.googleapis.com"
          ? new Request(`http://127.0.0.1:${address.port}${url.pathname}`, req)
          : req,
      );
    };
    const id = randomUUID();
    const batch = `policy-${ns}`;
    // The forecast counts only completed periods and also reads the previous
    // year, so the fixture takes a past year that, with the year before it,
    // has no QA periods.
    const year = Number(
      runSql(
        env,
        `SELECT candidate
         FROM generate_series(2021, extract(year FROM clock_timestamp() AT TIME ZONE 'Asia/Jakarta')::int - 1) candidate
         WHERE NOT EXISTS (SELECT 1 FROM qa_periods WHERE year IN (candidate, candidate - 1))
           AND NOT EXISTS (SELECT 1 FROM profiler_years WHERE year = candidate)
         ORDER BY candidate DESC
         LIMIT 1;`,
      ),
    );
    expect(year).toBeGreaterThan(2020);
    expect(
      runSql(env, `SELECT count(*) FROM qa_periods WHERE year=${year}`),
    ).toBe("0");
    expect(
      runSql(env, `SELECT count(*) FROM profiler_years WHERE year=${year}`),
    ).toBe("0");
    try {
      runSql(
        env,
        `INSERT INTO profiler_years(id,year,label) VALUES ('${id}',${year},'Policy E2E');
      INSERT INTO profiler_folders(id,name,year_id) VALUES ('${id}','${batch}','${id}');
      INSERT INTO qa_periods (month,year) VALUES (1,${year}),(2,${year});
      INSERT INTO profiler_peserta(id,batch_name,nama,tim,jabatan,nomor_urut) VALUES ('${id}','${batch}','Policy Agent','Uji','Agent',1);
      INSERT INTO qa_temuan(peserta_id,period_id,indicator_id,service_type,no_tiket,is_phantom_padding,nilai,ketidaksesuaian,tahun)
      SELECT '${id}',p.id,i.id,'call','${ns}-' || p.month,false,0,'Policy finding',${year}
      FROM qa_periods p CROSS JOIN LATERAL (SELECT id FROM qa_indicators WHERE service_type='call' AND is_active LIMIT 1) i WHERE p.year=${year};`,
      );
      await resetSidakReferenceCache();
      expect(
        (
          await call("PUT", "/monitoring/models/sidak_forecast", {
            modelId: selectedModel,
          })
        ).status,
      ).toBe(200);
      const forecast = await tnaApiRequest(
        app,
        "http://localhost/api/v1/sidak/dashboard/forecast",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${trainer.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            filters: { year, batchNames: [batch] },
            forceRefresh: true,
          }),
        },
      );
      expect(forecast.status, await forecast.clone().text()).toBe(200);
      expect(requestedModels.some((url) => url.includes(selectedModel))).toBe(
        true,
      );
      // Flash Lite is now the default fallback; keep this primary distinct.
      if (selectedModel === "gemini-3.5-flash-lite") {
        expect(
          (
            await call("PUT", "/monitoring/models/ketik_review_fallback", {
              modelId: "gemini-helium",
            })
          ).status,
        ).toBe(200);
      }
      expect(
        (
          await call("PUT", "/monitoring/models/ketik_review", {
            modelId: selectedModel,
          })
        ).status,
      ).toBe(200);
      const db = createAdmin(env);
      expect(
        (
          await db.from("ketik_history").insert({
            id,
            user_id: trainer.userId,
            scenario_title: "Policy review",
            consumer_name: "Konsumen",
            messages: [
              {
                id: "m1",
                sender: "agent",
                text: "Selamat pagi",
                timestamp: new Date().toISOString(),
              },
            ],
            review_status: "pending",
          })
        ).error,
      ).toBeNull();
      const enqueue = await tnaApiRequest(
        app,
        "http://localhost/api/v1/ketik/review",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${trainer.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ sessionId: id, requestId: randomUUID() }),
        },
      );
      expect(enqueue.status).toBe(202);
      const { claimKetikReview, processClaimedKetikReview } =
        await import("../../api/src/services/ketik/review-lifecycle");
      const claim = await claimKetikReview("policy-e2e", id);
      expect(claim?.status).toBe("processing");
      if (!claim || claim.status !== "processing")
        throw new Error("Claim unavailable");
      expect(
        (
          await call("PUT", "/monitoring/models/ketik_review", {
            modelId: "gemini-3.8-flash",
          })
        ).status,
      ).toBe(200);
      const result = await processClaimedKetikReview(claim);
      expect(result.status).toBe("completed");
      expect(requestedModels).toHaveLength(2);
      expect(requestedModels[1]).toContain(
        `/models/${selectedModel}:generateContent`,
      );
      await expect
        .poll(async () => {
          const logs = await db
            .from("ai_usage_logs")
            .select(
              "action,model_id,input_price_usd_per_million,output_price_usd_per_million,cached_input_text_price_usd_per_million,input_tokens,input_text_tokens,cached_input_text_tokens,input_unspecified_tokens,output_tokens,estimated_cost_usd",
            )
            .eq("user_id", trainer.userId);
          expect(logs.error).toBeNull();
          return logs.data;
        })
        .toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              action: "generate-trend-forecast",
              model_id: selectedModel,
            }),
            expect.objectContaining({
              action: "coaching_review",
              model_id: selectedModel,
            }),
          ]),
        );
      if (rates) {
        const usage = await db
          .from("ai_usage_logs")
          .select(
            "input_price_usd_per_million,output_price_usd_per_million,cached_input_text_price_usd_per_million,input_tokens,input_text_tokens,cached_input_text_tokens,input_unspecified_tokens,output_tokens,estimated_cost_usd",
          )
          .eq("user_id", trainer.userId);
        expect(usage.error).toBeNull();
        expect(usage.data).toHaveLength(2);
        for (const row of usage.data ?? []) {
          expect(row.input_price_usd_per_million).toBe(rates.input);
          expect(row.output_price_usd_per_million).toBe(rates.output);
          expect(row.cached_input_text_price_usd_per_million).toBe(
            rates.cachedInput,
          );
          expect(row.input_tokens).toBe(10000);
          expect(row.input_text_tokens).toBe(8000);
          expect(row.cached_input_text_tokens).toBe(8000);
          expect(row.input_unspecified_tokens).toBe(2000);
          expect(row.output_tokens).toBe(1000); // Includes 500 thinking tokens.
          expect(row.estimated_cost_usd).toBe(rates.fixtureCost);
        }
      }
      await test.info().attach("selected-model-evidence", {
        body: JSON.stringify({
          requestedModels,
          logs: (
            await db
              .from("ai_usage_logs")
              .select(
                "action,model_id,input_price_usd_per_million,output_price_usd_per_million,cached_input_text_price_usd_per_million,input_tokens,input_text_tokens,cached_input_text_tokens,input_unspecified_tokens,output_tokens,estimated_cost_usd",
              )
              .eq("user_id", trainer.userId)
          ).data,
        }),
        contentType: "application/json",
      });
    } finally {
      globalThis.fetch = guarded;
      await new Promise<void>((resolve) => server.close(() => resolve()));
      runSql(
        env,
        `DELETE FROM ketik_history WHERE id='${id}'; DELETE FROM qa_temuan WHERE peserta_id='${id}'; DELETE FROM profiler_peserta WHERE id='${id}'; DELETE FROM qa_periods WHERE year=${year}; DELETE FROM profiler_folders WHERE id='${id}'; DELETE FROM profiler_years WHERE id='${id}'; DELETE FROM sidak_dashboard_forecast_snapshots WHERE generated_by='${trainer.userId}'; DELETE FROM ai_usage_logs WHERE user_id='${trainer.userId}';`,
      );
    }
  });
}

test("KETIK claims use the configured fallback timeout for the lease", async () => {
  const id = randomUUID();
  const db = createAdmin(env);
  try {
    expect(
      (
        await call("PUT", "/monitoring/models/ketik_review_fallback", {
          modelId: "gemini-helium",
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await db.from("ketik_history").insert({
          id,
          user_id: trainer.userId,
          scenario_title: "Lease policy",
          consumer_name: "Konsumen",
          messages: [],
          review_status: "pending",
        })
      ).error,
    ).toBeNull();
    const res = await tnaApiRequest(
      app,
      "http://localhost/api/v1/ketik/review",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${trainer.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ sessionId: id, requestId: randomUUID() }),
      },
    );
    expect(res.status).toBe(202);
    const { claimKetikReview } =
      await import("../../api/src/services/ketik/review-lifecycle");
    expect((await claimKetikReview("policy-lease-e2e", id))?.status).toBe(
      "processing",
    );
    expect(
      Number(
        runSql(
          env,
          `SELECT extract(epoch FROM (lease_expires_at - now())) FROM ketik_review_jobs WHERE session_id='${id}'`,
        ),
      ),
    ).toBeGreaterThan(655);
  } finally {
    expect(
      (await db.from("ketik_history").delete().eq("id", id)).error,
    ).toBeNull();
  }
});

test("Neon and Helium are in model catalogs and system-task policy options", async () => {
  for (const module of ["ketik", "pdkt", "qa-analyzer"]) {
    const res = await call("GET", `/models?module=${module}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.map((model: { id: string }) => model.id)).toEqual(
      expect.arrayContaining([
        "gemini-4-neon",
        "gemini-helium",
        "gemini-3.8-flash",
        "gemini-3.5-flash-lite",
      ]),
    );
    expect(
      body.data.map((model: { id: string }) => model.id),
    ).not.toContain("gemini-4-hydrogen");
    expect(
      body.data.find(
        (model: { id: string }) => model.id === "gemini-helium",
      ),
    ).toMatchObject({
      provider: "gemini",
      supportsTemperature: false,
      capabilities: { supportsText: true, supportsImage: true },
    });
    expect(
      body.data.find((model: { id: string }) => model.id === "gemini-4-neon"),
    ).toMatchObject({
      name: "Gemini 4 Neon",
      provider: "gemini",
      supportsTemperature: false,
      capabilities: {
        supportsText: true,
        supportsImage: true,
        supportsAudioInput: true,
      },
      supportedThinkingLevels: ["LOW", "MEDIUM", "HIGH"],
    });
  }
  const policies = await call("GET", "/monitoring/models").then((r) =>
    r.json(),
  );
  for (const item of policies.data.items) {
    expect(item.source).toBe("code");
    expect(item.modelId).toBe(
      AI_TASK_DEFINITIONS[item.task as keyof typeof AI_TASK_DEFINITIONS]
        .codeDefault,
    );
    // The live call takes realtime models only; its list has its own spec.
    if (item.task === "telefun_live") continue;
    // Helium's audio input is not verified, so Telefun assessment (audio)
    // does not offer it; Hydrogen is no longer offered anywhere.
    expect(
      item.eligible.some(
        (model: { id: string }) => model.id === "gemini-helium",
      ),
    ).toBe(item.task !== "telefun_assessment");
    expect(
      item.eligible.some(
        (model: { id: string }) => model.id === "gemini-4-hydrogen",
      ),
    ).toBe(false);
    const neon = item.eligible.find(
      (model: { id: string }) => model.id === "gemini-4-neon",
    );
    expect(neon).toMatchObject({ hasPricing: true });
  }
});

test("KETIK settings and sessions retain Neon, Helium, and Flash", async () => {
  const request = (path: string, method = "GET", body?: unknown) =>
    tnaApiRequest(app, `http://localhost/api/v1/ketik${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${trainer.token}`,
        "Content-Type": "application/json",
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  for (const model of [
    "gemini-4-neon",
    "gemini-helium",
    "gemini-3.8-flash",
  ]) {
    expect(
      (
        await request("/settings", "PUT", {
          ...DEFAULT_KETIK_SETTINGS,
          selectedModel: model,
        })
      ).status,
    ).toBe(200);
    const response = await request("/sessions", "POST", {
      requestId: randomUUID(),
    });
    expect(response.status).toBe(200);
    const session = (await response.json()).data;
    try {
      expect(session.config.selectedModel).toBe(model);
    } finally {
      expect(
        (
          await createAdmin(env)
            .from("ketik_sessions")
            .delete()
            .eq("id", session.id)
        ).error,
      ).toBeNull();
    }
  }
});

async function verifyMissingGemini4Pricing(modelId: string) {
  const db = createAdmin(env);
  const pricing = await db
    .from("ai_pricing_settings")
    .select("*")
    .eq("model_id", modelId);
  expect(pricing.error).toBeNull();
  const guarded = globalThis.fetch;
  const providerPaths: string[] = [];
  let sessionId: string | undefined;
  try {
    expect(
      (await db.from("ai_pricing_settings").delete().eq("model_id", modelId))
        .error,
    ).toBeNull();
    const response = await call("PUT", "/monitoring/models/default_text", {
      modelId,
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe("MODEL_NO_PRICING");
    globalThis.fetch = (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.hostname === "generativelanguage.googleapis.com") {
        providerPaths.push(url.pathname);
        return Promise.resolve(
          Response.json({
            candidates: [
              {
                content: {
                  role: "model",
                  parts: [{ text: "Saya membutuhkan bantuan." }],
                },
                finishReason: "STOP",
              },
            ],
            usageMetadata: {
              promptTokenCount: 10,
              candidatesTokenCount: 5,
              totalTokenCount: 15,
            },
          }),
        );
      }
      return guarded(req);
    };
    const request = (path: string, method: string, body: unknown) =>
      tnaApiRequest(app, `http://localhost/api/v1/ketik${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${trainer.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    expect(
      (
        await request("/settings", "PUT", {
          ...DEFAULT_KETIK_SETTINGS,
          selectedModel: modelId,
          responsePacingMode: "training_fast",
        })
      ).status,
    ).toBe(200);
    const start = await request("/sessions", "POST", {
      requestId: randomUUID(),
    });
    expect(start.status).toBe(200);
    sessionId = (await start.json()).data.id;
    const turn = await request(`/sessions/${sessionId}/turns`, "POST", {
      requestId: randomUUID(),
      expectedVersion: 0,
      text: "Selamat pagi.",
    });
    expect(turn.status).toBe(200);
    expect(providerPaths).toHaveLength(1);
    expect(providerPaths[0]).toContain(modelId);
    const logs = await db
      .from("ai_usage_logs")
      .select(
        "model_id,input_tokens,output_tokens,input_price_usd_per_million,output_price_usd_per_million,estimated_cost_usd",
      )
      .eq("user_id", trainer.userId);
    expect(logs.error).toBeNull();
    expect(logs.data).toEqual([
      expect.objectContaining({
        model_id: modelId,
        input_tokens: 10,
        output_tokens: 5,
        input_price_usd_per_million: 0,
        output_price_usd_per_million: 0,
        estimated_cost_usd: 0,
      }),
    ]);
  } finally {
    globalThis.fetch = guarded;
    if (sessionId)
      expect(
        (await db.from("ketik_sessions").delete().eq("id", sessionId)).error,
      ).toBeNull();
    expect(
      (await db.from("ai_usage_logs").delete().eq("user_id", trainer.userId))
        .error,
    ).toBeNull();
    if (pricing.data?.length)
      expect(
        (await db.from("ai_pricing_settings").insert(pricing.data)).error,
      ).toBeNull();
  }
}

for (const modelId of Object.keys(gemini4StandardRates)) {
  test(`${modelId} with missing pricing logs real tokens at zero cost and cannot be saved as a policy`, () =>
    verifyMissingGemini4Pricing(modelId));
}

test("Telefun policy can select verified Neon, not Helium, while retaining Flash default", async () => {
  const db = createAdmin(env);
  const previous = await db
    .from("ai_pricing_settings")
    .select("*")
    .eq("model_id", "gemini-4-neon")
    .maybeSingle();
  expect(previous.error).toBeNull();
  try {
    expect(
      (
        await db.from("ai_pricing_settings").upsert(
          {
            model_id: "gemini-4-neon",
            input_price_usd_per_million: 3,
            output_price_usd_per_million: 15,
            cached_input_text_price_usd_per_million: 0.15,
          },
          { onConflict: "model_id" },
        )
      ).error,
    ).toBeNull();
    const response = await call(
      "PUT",
      "/monitoring/models/telefun_assessment",
      { modelId: "gemini-4-neon" },
    );
    expect(response.status, await response.clone().text()).toBe(200);
    const list = await call("GET", "/monitoring/models").then((r) => r.json());
    const item = list.data.items.find(
      (row: { task: string }) => row.task === "telefun_assessment",
    );
    expect(item).toMatchObject({
      modelId: "gemini-4-neon",
      source: "policy",
      codeDefault: "gpt-6.3-astra",
    });
    expect(item.eligible.map((model: { id: string }) => model.id)).toEqual(
      expect.arrayContaining(["gemini-4-neon", "gemini-3.8-flash"]),
    );
    expect(
      item.eligible.map((model: { id: string }) => model.id),
    ).not.toContain("gemini-helium");
  } finally {
    runSql(
      env,
      `DELETE FROM ai_model_policy WHERE task='telefun_assessment' AND updated_by='${trainer.userId}';`,
    );
    if (previous.data)
      expect(
        (await db.from("ai_pricing_settings").upsert(previous.data)).error,
      ).toBeNull();
    else
      expect(
        (
          await db
            .from("ai_pricing_settings")
            .delete()
            .eq("model_id", "gemini-4-neon")
        ).error,
      ).toBeNull();
    (
      await import("../../api/src/lib/ai-model-policy")
    ).invalidateAiModelPolicyCache();
  }
});
