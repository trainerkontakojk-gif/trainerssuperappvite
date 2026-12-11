import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createAdmin, createUserWithJwt, readLoopbackEnv, runSql } from "./helpers/sidakRealBackend";

const env = readLoopbackEnv();

test("the account lifecycle guard is installed on protected row policies", () => {
  const state = JSON.parse(runSql(env, `
    SELECT json_build_object(
      'privateHelper', to_regprocedure('app_internal.active_profile_role()') IS NOT NULL,
      'roles', (
        SELECT count(*) FROM pg_proc
        WHERE oid IN ('public.is_admin()'::regprocedure, 'public.is_admin_or_trainer()'::regprocedure)
          AND prosrc LIKE '%app_internal.active_profile_role()%'
      ),
      'reorderChecksLifecycle', (
        SELECT prosrc LIKE '%app_internal.active_profile_role()%'
        FROM pg_proc WHERE oid = 'public.bulk_reorder_profiler_peserta(jsonb)'::regprocedure
      ),
      'tables', (
        SELECT coalesce(json_agg(tablename ORDER BY tablename), '[]'::json)
        FROM pg_policies
        WHERE schemaname = 'public' AND policyname = 'require_active_account'
          AND permissive = 'RESTRICTIVE' AND cmd = 'ALL'
          AND roles = ARRAY['authenticated']::name[]
          AND qual LIKE '%app_internal.active_profile_role()%'
          AND with_check LIKE '%app_internal.active_profile_role()%'
      )
    );
  `));
  expect(state).toEqual({
    privateHelper: true,
    roles: 2,
    reorderChecksLifecycle: true,
    tables: [
      "access_group_items", "access_groups", "leader_access_request_groups",
      "leader_access_requests", "profiler_folders", "profiler_peserta",
      "profiler_tim_list", "profiler_years", "qa_dashboard_agent_period_summary",
      "qa_dashboard_period_summary", "qa_indicators", "qa_periods",
      "qa_service_rule_indicators", "qa_service_rule_versions", "qa_service_weights",
      "qa_temuan",
    ],
  });
});

test("the protected read follows the current profile while own-profile status stays readable", async () => {
  const installed = runSql(env, "SELECT to_regprocedure('app_internal.active_profile_role()') IS NOT NULL;");
  expect(installed).toBe("t");

  const admin = createAdmin(env);
  const user = await createUserWithJwt(env, "trainer", randomUUID());
  const client = createClient(env.apiUrl, env.anonKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${user.token}` } },
  });
  const today = runSql(env, "SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date;");
  const yesterday = runSql(env, "SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date - 1;");
  const draftId = randomUUID();
  const publishedId = randomUUID();
  try {
    const activities = await admin.from("trainer_activities").insert(
      [draftId, publishedId].map((id) => ({
        id,
        year: 2026,
        program: "ketik",
        kind: "poster",
        title: "E2E account lifecycle",
        image_url: "https://example.test/poster.png",
        drive_url: "https://drive.google.com/drive/folders/test-fixture",
        is_published: id === publishedId,
        created_by: user.userId,
      })),
    );
    expect(activities.error).toBeNull();
    for (const [name, profile, visible] of [
      ["last active day", { status: "active", is_deleted: false, active_until: today }, true],
      ["pending", { status: "pending", is_deleted: false, active_until: null }, false],
      ["inactive", { status: "inactive", is_deleted: false, active_until: null }, false],
      ["soft-deleted", { status: "active", is_deleted: true, active_until: null }, false],
      ["expired", { status: "active", is_deleted: false, active_until: yesterday }, false],
      ["restored", { status: "active", is_deleted: false, active_until: null }, true],
    ] as const) {
      const updated = await admin.from("profiles").update(profile).eq("id", user.userId);
      expect(updated.error, name).toBeNull();
      const rows = await client.from("profiler_peserta").select("id").limit(1);
      expect(rows.error, name).toBeNull();
      expect(rows.data, name).toHaveLength(visible ? 1 : 0);
      const kegiatan = await client.from("trainer_activities").select("id")
        .in("id", [draftId, publishedId]);
      expect(kegiatan.error, name).toBeNull();
      expect(kegiatan.data?.map(({ id }) => id).sort(), name)
        .toEqual(visible ? [draftId, publishedId].sort() : [publishedId]);
      const own = await client.from("profiles").select("status").eq("id", user.userId).single();
      expect(own.error, name).toBeNull();
      expect(own.data?.status, name).toBe(profile.status);
    }
  } finally {
    const activities = await admin.from("trainer_activities").delete().in("id", [draftId, publishedId]);
    expect(activities.error).toBeNull();
    const removed = await admin.auth.admin.deleteUser(user.userId);
    expect(removed.error).toBeNull();
  }
});
