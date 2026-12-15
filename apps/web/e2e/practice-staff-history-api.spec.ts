import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import type { Hono } from "hono";
import {
  createAdmin,
  createUserWithJwt,
  installLoopbackFetchGuard,
  readLoopbackEnv,
} from "./helpers/sidakRealBackend";
import { tnaApiRequest } from "./helpers/tnaApi";

test("Admin and Trainer can read each other's practice history", async () => {
  const env = readLoopbackEnv();
  Object.assign(process.env, {
    NODE_ENV: "test",
    VITE_SUPABASE_URL: env.apiUrl,
    VITE_SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_ANON_KEY: env.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: env.serviceRoleKey,
  });
  const originalFetch = globalThis.fetch;
  installLoopbackFetchGuard();
  const db = createAdmin(env);
  const namespace = randomUUID();
  const users: string[] = [];
  try {
    const app = (await import("../../api/src/app")).default as unknown as Hono;
    const subjectName = `Peserta ${randomUUID()}`;
    const fixtures = [];
    for (const role of ["admin", "trainer", "agent", "leader"] as const) {
      const identity = await createUserWithJwt(env, role, namespace);
      users.push(identity.userId);
      fixtures.push({ ...identity, id: randomUUID() });
    }
    expect(
      (
        await db.from("ketik_history").insert(
          fixtures.map((fixture, index) => ({
            id: fixture.id,
            user_id: fixture.userId,
            scenario_title: namespace,
            consumer_name: "Fixture",
            messages: [],
            simulation_subject_name: index === 1 ? subjectName : null,
          })),
        )
      ).error,
    ).toBeNull();

    const [admin, trainer, agent, leader] = fixtures;
    const fields = fixtures.map((fixture) => ({
      id: fixture.id,
      user_id: fixture.userId,
    }));
    expect(
      (
        await db.from("pdkt_history").insert(
          fields.map((row) => ({
            ...row,
            config: {
              scenarios: [
                {
                  id: "fixture",
                  title: namespace,
                  expectedAnswer: "private fixture",
                },
              ],
            },
            emails: [
              {
                id: "inbound",
                from: "konsumen@example.test",
                to: "cs@example.test",
                subject: namespace,
                body: "Mohon bantuan.",
                isAgent: false,
                recipientContext: "private routing",
              },
            ],
          })),
        )
      ).error,
    ).toBeNull();
    expect(
      (
        await db.from("telefun_history").insert([
          ...fields.map((row) => ({
            ...row,
            scenario_title: namespace,
            consumer_name: "Fixture",
            status: "completed",
          })),
          {
            id: randomUUID(),
            user_id: trainer.userId,
            scenario_title: namespace,
            consumer_name: "Fixture",
            status: "active",
          },
        ])
      ).error,
    ).toBeNull();

    const legacyId = randomUUID();
    expect(
      (
        await db.from("results").insert(
          [legacyId, admin.id].map((id) => ({
            id,
            user_id: admin.userId,
            module: "telefun",
            score: 77,
            details: { scenario_title: namespace, duration: 120 },
            history: [],
          })),
        )
      ).error,
    ).toBeNull();

    for (const module of ["ketik", "pdkt", "telefun"]) {
      const request = (path: string, token: string) =>
        tnaApiRequest(
          app,
          `http://localhost/api/v1/practice/history/${module}${path}`,
          {
            headers: { Authorization: `Bearer ${token}` },
          },
        );
      for (const [viewer, owner] of [
        [admin, trainer],
        [trainer, admin],
      ]) {
        const list = await request(`?q=${namespace}`, viewer.token);
        expect(list.status).toBe(200);
        const data = (await list.json()).data;
        const expectedIds =
          module === "telefun"
            ? [admin.id, trainer.id, legacyId]
            : [admin.id, trainer.id];
        expect(data.total).toBe(expectedIds.length);
        expect(data.items.map(({ id }: { id: string }) => id).sort()).toEqual(
          expectedIds.sort(),
        );
        const detail = await request(`/${owner.id}`, viewer.token);
        expect(detail.status).toBe(200);
        const review = (await detail.json()).data;
        expect(review.user_id).toBe(owner.userId);
        if (module === "pdkt") expect(review.session.config).toBeNull();
        expect((await request(`/${agent.id}`, viewer.token)).status).toBe(404);
      }
      if (module === "telefun") {
        const legacy = await request(`/${legacyId}`, trainer.token);
        expect(legacy.status).toBe(200);
        expect((await legacy.json()).data.user_id).toBe(admin.userId);
      }
      for (const viewer of [agent, leader]) {
        expect((await request("", viewer.token)).status).toBe(403);
        expect((await request(`/${admin.id}`, viewer.token)).status).toBe(403);
      }
    }
    // KETIK Telaah hanya-baca: sesi dan status telaah dalam bentuk yang sama
    // dengan riwayat pemilik, hanya untuk sesi Admin/Trainer.
    const ketikRead = (path: string, token: string) =>
      tnaApiRequest(
        app,
        `http://localhost/api/v1/practice/history/ketik${path}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
    for (const [viewer, owner] of [
      [admin, trainer],
      [trainer, admin],
    ]) {
      const session = await ketikRead(`/${owner.id}/sesi`, viewer.token);
      expect(session.status).toBe(200);
      const detail = (await session.json()).data;
      expect(detail.id).toBe(owner.id);
      expect(detail.scenarioTitle).toBe(namespace);
      expect(Array.isArray(detail.messages)).toBe(true);
      const review = await ketikRead(`/${owner.id}/telaah`, viewer.token);
      expect(review.status).toBe(200);
      expect((await review.json()).data.resultReady).toBe(false);
      for (const suffix of ["sesi", "telaah"]) {
        expect(
          (await ketikRead(`/${agent.id}/${suffix}`, viewer.token)).status,
        ).toBe(404);
      }
    }
    for (const viewer of [agent, leader]) {
      for (const suffix of ["sesi", "telaah"]) {
        expect(
          (await ketikRead(`/${admin.id}/${suffix}`, viewer.token)).status,
        ).toBe(403);
      }
    }

    // PDKT Telaah hanya-baca: sesi dalam proyeksi yang sama dengan riwayat
    // pemilik (tanpa kunci jawaban dan routing penerima).
    const pdktRead = (path: string, token: string) =>
      tnaApiRequest(
        app,
        `http://localhost/api/v1/practice/history/pdkt${path}`,
        { headers: { Authorization: `Bearer ${token}` } },
      );
    for (const [viewer, owner] of [
      [admin, trainer],
      [trainer, admin],
    ]) {
      const session = await pdktRead(`/${owner.id}/sesi`, viewer.token);
      expect(session.status).toBe(200);
      const row = (await session.json()).data;
      expect(row.id).toBe(owner.id);
      expect(row.user_id).toBe(owner.userId);
      expect(row.user_email).toBeNull();
      expect(row.config).toEqual({ scenarios: [{ id: "fixture" }] });
      expect(row.emails).toEqual([
        {
          id: "inbound",
          from: "konsumen@example.test",
          to: "",
          subject: namespace,
          body: "Mohon bantuan.",
          isAgent: false,
        },
      ]);
      expect((await pdktRead(`/${agent.id}/sesi`, viewer.token)).status).toBe(
        404,
      );
    }
    for (const viewer of [agent, leader]) {
      expect((await pdktRead(`/${admin.id}/sesi`, viewer.token)).status).toBe(
        403,
      );
    }

    const bySubject = await tnaApiRequest(
      app,
      `http://localhost/api/v1/practice/history/ketik?q=${encodeURIComponent(subjectName)}`,
      { headers: { Authorization: `Bearer ${admin.token}` } },
    );
    expect(bySubject.status).toBe(200);
    expect(
      (await bySubject.json()).data.items.map(({ id }: { id: string }) => id),
    ).toEqual([trainer.id]);

    const userClient = createClient(env.apiUrl, env.anonKey, {
      global: { headers: { Authorization: `Bearer ${trainer.token}` } },
    });
    expect(
      (await userClient.from("practice_staff_history").select("id")).error,
    ).not.toBeNull();
    expect(
      (
        await db
          .from("profiles")
          .update({ role: "agent" })
          .eq("id", trainer.userId)
      ).error,
    ).toBeNull();
    const afterDemotion = await tnaApiRequest(
      app,
      `http://localhost/api/v1/practice/history/ketik/${trainer.id}`,
      { headers: { Authorization: `Bearer ${admin.token}` } },
    );
    expect(afterDemotion.status).toBe(404);
    for (const path of [
      "ketik/{id}/sesi",
      "ketik/{id}/telaah",
      "pdkt/{id}/sesi",
    ]) {
      expect(
        (
          await tnaApiRequest(
            app,
            `http://localhost/api/v1/practice/history/${path.replace("{id}", trainer.id)}`,
            { headers: { Authorization: `Bearer ${admin.token}` } },
          )
        ).status,
      ).toBe(404);
    }
  } finally {
    for (const id of users) {
      expect((await db.auth.admin.deleteUser(id)).error).toBeNull();
    }
    globalThis.fetch = originalFetch;
  }
});
