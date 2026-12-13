# Merge duplicate permissive RLS policies (Supabase advisor 0006)

Lane D (RLS migration). Source: read-only prod advisor check 2026-12-12
(Performance Advisor: 98 `multiple_permissive_policies` warnings on 15 tables).

## Requirement

- No `public` table keeps two permissive policies for the same role (`anon`,
  `authenticated`) and action. Postgres evaluates every permissive policy for
  every row and ORs them, so two policies cost two checks per row.
- Access stays exactly the same for `anon`, `agent`, `leader`, `trainer`, `admin`
  and `service_role`.
- Out of scope: the 61/68 `*_security_definer_function_executable` warnings.
  Revoking EXECUTE is barred by the crash-mitigation contract in
  `docs/architecture.md`; those functions already reject callers in their body
  (`app_internal.assert_service_role()` or a caller check), which
  `exposed-function-guard-api.spec.ts` enforces.

## Design

- One `DO` block driven by a per-table plan (source policy names, new name per
  action). For each action the new USING is the OR of every source's USING that
  applies to it (a FOR ALL source applies to all four), and the new WITH CHECK
  is the OR of each source's WITH CHECK or, when it has none, its USING. That is
  exactly how Postgres combines permissive policies, so the predicate is the
  same. Duplicate expressions are listed once.
- Sources are read from `pg_policies`, so prod-only policies (leader/agent/trainer
  policies on `profiler_peserta` and `qa_temuan`, the `reports` table) are merged
  on prod and skipped on a clean replay. The block refuses to merge a restrictive
  source or one scoped to a role other than `public`/`authenticated`.
- New policies are `TO authenticated`: every source condition needs a signed-in
  user, so `anon` was already denied. `trainer_activities_public_read` keeps
  `anon` (landing page) and the authenticated read becomes one policy
  `is_published OR is_admin_or_trainer()`.
- The dropped definitions are saved as a COMMENT on each table's first merged
  policy; the rollback recreates them from it (prod-only included) and drops the
  merged policies. No data loss.
- New names: SIDAK tables keep `read_all` / `read_admin_trainer` for SELECT and
  get `write_trainer_insert/update/delete`; `profiles_select`, `profiles_update`;
  `leader_access_requests_*`, `leader_access_request_groups_*`; `reports_select`;
  `trainer_activities_read`.

Roles touched: policies for `anon`, `authenticated`, `public`; no grants change.

## Tasklist

- [x] RED: `apps/web/e2e/merged-permissive-policies-api.spec.ts` (real local backend):
      catalog check fails on main, access matrix passes on main
- [x] Migration `20261212073000_merge_permissive_policies.sql` + rollback + README row
- [x] Replay locally, spec GREEN; existing name checks in
      `sidak-profiler-read-lockdown-api.spec.ts` and
      `profiles-photo-function-lockdown-api.spec.ts` updated to the new names
- [x] Rollback restores the old policies (catalog check RED again, access matrix still GREEN)
- [x] Prod: diterapkan 2026-12-13 atas OK Fajar (lewat `execute_sql`, satu transaksi
      dengan baris `supabase_migrations.schema_migrations` versi `20261212073000`).
      Gladi resik dulu di Supabase lokal yang katalog policy-nya dibuat identik dengan
      prod (hash md5 seluruh `pg_policies` public `cf5da289…`, 90 policy): maju jadi 105
      policy (`3f697391…`), rollback kembali tepat ke `cf5da289…`. Prod sesudah apply:
      105 policy, hash `3f697391…`, advisor `multiple_permissive_policies` 98 → 0.
      Uji peran di prod (baca saja, hitung baris): admin/trainer melihat semua
      `profiles` dan `qa_temuan`, agent hanya profil sendiri dan temuannya, anon hanya
      `trainer_activities` yang terbit, semua peran membaca `qa_periods`.
      Drift prod yang sudah ada sebelum migration dan tidak diubah olehnya: leader
      yang membaca `qa_temuan`/`profiler_peserta` langsung error 42883 karena
      `leader_can_access_peserta` memanggil `public.get_leader_approved_scope_items`
      yang sudah pindah ke `app_internal`; policy `telefun_coaching_summary` dan
      `telefun_replay_annotations` tidak ada di prod (RLS aktif, jadi tertutup).
