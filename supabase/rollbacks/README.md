# Migration Rollback Scripts

## Execution Order

Rollback scripts MUST be executed in **reverse** order of the forward migration sequence.
The most recently applied migration is rolled back first, and `000_profiles_core` is rolled back last.

| #      | Rollback Script                                                                    | Dependency                                                                                                                                                                                                              |
| ------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New | `rollback_20261231010000_telefun_tinyasr.sql` | DATA LOSS: TinyASR policy history and session flags. Revert the API first. |
| New | `rollback_20261226030000_pdkt_soft_delete_active_account.sql` | No data loss. Restores the role-only check, so pending, deleted and expired accounts can delete PDKT emails through the RPC again. |
| New | `rollback_20261224160000_simulation_assignments.sql` | DATA LOSS: drops every scenario assigned to a participant (KETIK, Telefun). Revert API and web first. Also reopens every PDKT email to all accounts with PDKT access. |
| New | `rollback_20261223110000_profiler_employment.sql` | DATA LOSS: removes resignation history and audit events. Export first and revert API and web before rollback. |
| New    | `rollback_20261213161500_internalize_leader_scope_checks.sql` | No data loss. Restores public functions without active role guard. Roll back both leader migrations together in one transaction to avoid exposing them. |
| New    | `rollback_20261213160000_repair_leader_scope_references.sql` | No data loss. Restores legacy leader references, including error 42883 while the helper is internal. |
| New    | `rollback_20261213064947_telefun_coaching_annotations_lockdown.sql`               | No data loss. Restores the replayed authenticated grant and the client policies on Telefun coaching summaries and replay annotations; does not restore the anon grant production carried before. No client code needs either. |
| New    | `rollback_20261212073000_merge_permissive_policies.sql`                            | No data loss. Recreates the separate permissive policies (prod-only ones included, from the backup COMMENT the migration saved) and drops the merged ones. Access is identical either way. |
| New    | `rollback_20261211150000_api_usage_daily.sql`                                       | DATA LOSS: drops the per-account API usage summary (Monitoring, Pemakaian akun). Revert the API and web first. |
| New    | `rollback_20261211120000_pdkt_mailbox_practice_access.sql`                         | No data loss. Restores the shared PDKT mailbox read policy for every signed-in account and removes the reply trigger, so accounts with PDKT limit 0 can read and answer shared emails again. Revert the API guard together. |
| New    | `rollback_20261211003609_private_profiler_photos.sql`                                | No data loss. Restores public delivery of existing Profiler photo URLs and removes the client policy restriction. This reopens public access. |
| New    | `rollback_20261211003400_enforce_active_account_rls.sql`                              | No data loss. Restores the role-only checks in both helpers and the participant reorder RPC, and removes the restrictive account policies. |
| New    | `rollback_20261204094008_add_gemini_4_neon_pricing.sql`                            | Removes the unchanged Neon seed rate after Neon model policies and app code are reverted. Preserve pricing that predates the migration. |
| New    | `rollback_20261203080015_sidak_period_usage_rpc.sql`                               | No data loss. Restore the previous API before dropping the period usage RPC. |
| New    | `rollback_20261201110000_signup_requested_role.sql`                               | No data loss: restores `handle_new_user` from `20261006120000` (signup role always the column default `agent`) and the `profiles` self-insert policy from `20261201090000`; profiles created meanwhile keep their requested role. New signups end as `agent` again with either web build; signup keeps working. |
| New    | `rollback_20261201090000_profiles_photo_function_drift_lockdown.sql`              | No data loss: restores the replayed public SELECT policy on `profiler-foto` (`20260604100000`) and removes the codified `profiles` self-insert policy, so a web build from before `20261201110000` gets `42501` on signup and shows its error again, on prod too (the forward migration dropped prod's own insert policies; later builds do not insert); does not recreate the prod-only open storage/profile policies, table-wide UPDATE, or anon grants. |
| New    | `rollback_20261130140000_sidak_profiler_read_all_lockdown.sql`                    | No-op, no data loss: the replayed state before and after the migration is the same (`read_admin_trainer` from `015`, no `read_all`); does not recreate the prod-only open `read_all` policy. |
| New    | `rollback_20261130130000_qa_dashboard_summary_lockdown.sql`                       | No data loss: restores the replayed grant and trainer/admin policies on the two SIDAK dashboard caches and EXECUTE on the refresh function for client roles; does not recreate the prod-only open policies or the prod-only indicator table grants. |
| New    | `rollback_20261130120000_activity_logs_lockdown.sql`                              | No data loss: restores the `004_admin_core` grant (SELECT, INSERT for authenticated) and trainer/admin policy; does not recreate the prod-only open policies or full grant. |
| New    | `rollback_20261126120000_add_temuan_jam_durasi.sql`                             | DATA LOSS: drops service times and call durations; export values and revert API/web and external writers first. |
| New    | `rollback_20261123130000_qa_temuan_year_versions.sql`                              | No data loss: drops derived per-year cache versions and triggers; revert the API first.                                                                                                                                 |
| New    | `rollback_20261123120000_ai_thinking_level_policy.sql`                             | DATA LOSS: drops thinking-level policies and audit history; revert API/web first.                                                                                                                                       |
| New    | `rollback_20261118120000_ketik_deferred_consumer_replies.sql`                      | Stop chat writes and restore the prior API first. Drops unpublished payloads and retires held/queued requests. Preserves published transcripts and history.                                                             |
| New    | `rollback_20261116180000_ketik_consumer_close_transition.sql`                      | No data loss: stop chat writes while restoring the three session RPCs from `20261116160000`; preserves sessions, messages and ledgers.                                                                                  |
| New    | `rollback_20261116170000_ketik_review_job_transitions.sql`                         | No data loss: pause review mutations; restores the three prior review RPCs and drops the helper. Current API remains compatible; published scores, reviews and jobs are preserved.                                      |
| New    | `rollback_20261116160000_ketik_session_status_transitions.sql`                     | No data loss: stop chat writes and restore the previous API first; restores six prior RPCs and drops the two new transition/failure functions; preserves session/history/ledger data.                                   |
| New    | `rollback_20261114130615_add_gemini_4_hydrogen_pricing.sql`                        | Removes only unchanged Hydrogen seed pricing; rejects active Hydrogen policies. Revert Hydrogen selections/API first; preserve pre-existing prices. Flash and usage history remain intact.                              |
| New    | `rollback_20261114121440_ai_model_policy_atomic_reset.sql`                         | No data loss: removes atomic reset RPC and restores original setter; revert API first.                                                                                                                                  |
| New    | `rollback_20261113160000_ai_model_policy.sql`                                      | DATA LOSS: drops model policy and audit history; revert API/web and atomic-reset migration first.                                                                                                                       |
| New    | `rollback_20261109210000_qa_temuan_is_countable.sql`                               | No data loss: drops the derived countability column and function; revert API readers first                                                                                                                              |
| New    | `rollback_20261109120000_trainer_activities_more_programs.sql`                     | Fails while Knowledge Sharing/New Hire rows exist: revert the API first, then move or delete those rows (data loss)                                                                                                     |
| New    | `rollback_20261109090000_tna_fk_indexes.sql`                                       | No data loss: drops the ten TNA foreign key indexes (advisor lint 0001 returns); no code depends on them                                                                                                                |
| New    | `rollback_20261108000000_leader_access_transitions.sql`                            | No data loss: drops the transactional leader-access RPC; revert the API first                                                                                                                                           |
| New    | `rollback_20261107181115_sidak_atomic_rule_publish.sql`                            | No data loss: drops the atomic publish RPC; revert the API first, or every SIDAK rule publish fails                                                                                                                     |
| New    | `rollback_20261107120000_tna_phase5_catalog.sql`                                   | Fails closed if any program was created or changed through the catalog writers or any plan has a program snapshot; drops the phase 5 writers, triggers, and columns (no function body to restore); revert the API first |
| New    | `rollback_20261104120000_tna_phase3_practice.sql`                                  | Fails closed if any practice target or practice snapshot exists (would be lost); restores Phase 1 plan writers and Phase 2 completion writer/participant guard; revert the API first                                    |
| New    | `rollback_20261104090000_telefun_scoring_permanent_failure.sql`                    | Minor data loss: drops the permanent-failure marker, so those failed rows become eligible for automatic retry again (bounded by the attempt budget); revert the API first                                               |
| New    | `rollback_20261103100000_move_legacy_unguarded_definer_functions.sql`              | No data loss: moves `consume_rate_limit` and `get_service_trend_dashboard` back to `public` with anon/authenticated EXECUTE, re-exposing them to the anon key; no repo code calls either                                |
| New    | `rollback_20261103090000_pin_function_search_path.sql`                             | No data loss: unpins `search_path` on `set_updated_at()` and the production-only QA/role helpers again (advisor lint 0011 returns); no code depends on the pinned path                                                  |
| New    | `rollback_20261029150511_trainer_activities.sql`                                   | DATA LOSS: drops trainer activity rows; revert API and web first. After the SQL, delete the bucket through Storage API only if empty; non-empty buckets and objects remain.                                             |
| New    | `rollback_20261023090000_pdkt_reply_replier_attribution.sql`                       | No data loss: restores creator-derived attribution for future replies only; revert API/web first; existing history and mailbox snapshots stay unchanged                                                                 |
| New    | `rollback_20261021090000_ketik_post_expiry_closing.sql`                            | No data loss: appends and replies stop again at expiry or consumer close, so the agent cannot send closing messages and no closing reply is generated; revert the API and web first                                     |
| New    | `rollback_20261020170000_ketik_history_consumer_nik_email.sql`                     | DATA LOSS: restores finish/history pagination RPCs then drops stored NIK/email; revert the API and web first                                                                                                            |
| New    | `rollback_20261020160000_ketik_durable_agent_messages.sql`                         | DATA LOSS: drops the response ledger and agent context counter, so a discarded/retried AI reply is no longer visible; finish active KETIK sessions and revert the API first                                             |
| New    | `rollback_20261020090000_access_groups_view_security_invoker.sql`                  | No data loss: reopens every access group to any signed-in user; the API reads the view as service_role and is unaffected                                                                                                |
| New    | `rollback_20261018210000_account_active_until.sql`                                 | DATA LOSS: drops every account end date (accounts become unlimited); revert API and web first                                                                                                                           |
| New    | `rollback_20261018200000_user_controls.sql`                                        | Loses the per-session KETIK re-score counts (agents could re-score again); revert the API first                                                                                                                         |
| New    | `rollback_20261018190000_practice_today_summary.sql`                               | No data loss: drops the today summary for the Batas latihan page; revert the API first                                                                                                                                  |
| New    | `rollback_20261018170000_practice_quota_status.sql`                                | No data loss: drops the quota status and limit helpers, restores the earlier consume function; revert the API first                                                                                                     |
| New    | `rollback_20261018150000_practice_quota.sql`                                       | DATA LOSS: drops practice limit rules, overrides and usage; SECURITY: restores owner writes on telefun_history; revert API and Telefun first                                                                            |
| New    | `rollback_20261018130000_profiler_peserta_akun_link.sql`                           | DATA LOSS: drops account-to-participant links and log targets; revert the API first                                                                                                                                     |
| New    | `rollback_20261016153729_pdkt_history_integrity_privacy.sql`                       | SECURITY: restores owner inserts and private JSON reads; projected API remains compatible; no data loss                                                                                                                 |
| New    | `rollback_20261013120000_pdkt_mailbox_hide_snapshot_columns.sql`                   | SECURITY: re-exposes PDKT scenario answer key and consumer character to every authenticated user                                                                                                                        |
| New    | `rollback_20261012150000_tna_need_previous_plan.sql`                               | Restore guard-first Phase 1 need writer; preserve existing links/data; disable API link feature first; apply before Phase 2 foundation rollback                                                                         |
| New    | `rollback_20261011130000_tna_phase2_evaluation.sql`                                | Fails closed if evaluation, cancellation, participant-session, or predecessor-link data exists; restore Phase 1 RPC/trigger behavior only when reversible                                                               |
| New    | `rollback_20261010120000_add_telefun_coaching_summary_annotation_columns.sql`      | No-op by design: production had these columns before the migration; never drop them                                                                                                                                     |
| Latest | `rollback_20260622150000_repair_telefun_scoring_lifecycle_contract.sql`            | DATA LOSS: revert API and back up scoring data first                                                                                                                                                                    |
| 1      | `rollback_20260619090000_telefun_live_per_minute_billing.sql`                      | Restores pre-per-minute billing view, then drops nullable Telefun billing columns.                                                                                                                                      |
| 2      | `rollback_20260612000000_fix_profiles_rls_recursion.sql`                           | Independently reversible                                                                                                                                                                                                |
| 3      | `rollback_20260611201000_telefun_scoring_retry_queue.sql`                          | Independently reversible                                                                                                                                                                                                |
| 4      | `rollback_20260611200000_telefun_scoring_lifecycle.sql`                            | Independently reversible                                                                                                                                                                                                |
| 5      | `rollback_20260611100000_fix_telefun_coaching_summary_rpc_contract.sql`            | Requires prior rollback of [19] (20260523000000)                                                                                                                                                                        |
| 6      | `rollback_20260605100000_atomic_monitoring_history_delete.sql`                     | Independently reversible                                                                                                                                                                                                |
| 7      | `rollback_20260604100000_restore_profiler_foto_bucket.sql`                         | Independently reversible                                                                                                                                                                                                |
| 8      | `rollback_20260603100000_pdkt_fix_soft_delete_rpc.sql`                             | Fixes `soft_delete_pdkt_mailbox_item` with `COALESCE`. Reverting #8 also reverts this.                                                                                                                                  |
| 9      | `rollback_20260603090000_pdkt_shared_mailbox_policy.sql`                           | Restores pre-shared PDKT mailbox policy/RPC behavior                                                                                                                                                                    |
| 10     | `rollback_20260602000000_fix_bulk_reorder_profiler_peserta_auth.sql`               | Requires prior rollback of [34] (005)                                                                                                                                                                                   |
| 11     | `rollback_20260527000002_add_unique_index_ketik_review_jobs_session_id.sql`        | Independently reversible                                                                                                                                                                                                |
| 12     | `rollback_20260527000001_add_simulation_duration_to_ketik_history.sql`             | Independently reversible                                                                                                                                                                                                |
| 13     | `rollback_20260527000000_add_unique_index_qa_temuan_duplicate_input.sql`           | Independently reversible                                                                                                                                                                                                |
| 14     | `rollback_20260526090000_reharden_mv_qa_period_summary_after_contract_restore.sql` | Requires prior rollback of [17] (20260525000200)                                                                                                                                                                        |
| 15     | `rollback_20260525000500_telefun_history_add_metadata_columns.sql`                 | Requires prior rollback of [19] (20260523000000)                                                                                                                                                                        |
| 16     | `rollback_20260525000400_telefun_history_add_feedback.sql`                         | Independently reversible                                                                                                                                                                                                |
| 17     | `rollback_20260525000300_telefun_history_add_consumer_contact_columns.sql`         | Requires prior rollback of [19] (20260523000000)                                                                                                                                                                        |
| 18     | `rollback_20260525000200_restore_mv_qa_period_summary_contract.sql`                | Independently reversible                                                                                                                                                                                                |
| 19     | `rollback_20260525000100_sidak_dashboard_summary_vite_schema_refresh.sql`          | Independently reversible                                                                                                                                                                                                |
| 20     | `rollback_20260523000000_telefun_parity_extensions.sql`                            | ⚠️ DATA LOSS: drops telefun_coaching_summary + telefun_replay_annotations tables                                                                                                                                        |
| 21     | `rollback_20260522093000_profiler_unique_constraints.sql`                          | Independently reversible                                                                                                                                                                                                |
| 22     | `rollback_20260520054101_add_is_deleted_to_profiles.sql`                           | Independently reversible                                                                                                                                                                                                |
| 23     | `rollback_017_harden_mv_qa_period_summary.sql`                                     | Independently reversible                                                                                                                                                                                                |
| 24     | `rollback_016_harden_profiles_rls.sql`                                             | Restores pre-016 policies and `UPDATE (role, is_deleted)` grants from [31]                                                                                                                                              |
| 25     | `rollback_015_tighten_sidak_rls.sql`                                               | Independently reversible                                                                                                                                                                                                |
| 26     | `rollback_014_storage_buckets.sql`                                                 | Removes `foto-avatar` and `export-reports`; buckets must be empty first                                                                                                                                                 |
| 27     | `rollback_013_refresh_mv_function.sql`                                             | Independently reversible                                                                                                                                                                                                |
| 28     | `rollback_012_ai_usage_status_error.sql`                                           | Independently reversible                                                                                                                                                                                                |
| 29     | `rollback_011_materialized_view_dashboard.sql`                                     | Requires prior rollback of [26] (013)                                                                                                                                                                                   |
| 30     | `rollback_010_activity_logs_index.sql`                                             | Independently reversible                                                                                                                                                                                                |
| 31     | `rollback_009_storage_rls_policies.sql`                                            | Independently reversible                                                                                                                                                                                                |
| 32     | `rollback_008_profile_admin_policies.sql`                                          | Independently reversible                                                                                                                                                                                                |
| 33     | `rollback_007_report_archives.sql`                                                 | Independently reversible                                                                                                                                                                                                |
| 34     | `rollback_006_create_user_settings.sql`                                            | Independently reversible                                                                                                                                                                                                |
| 35     | `rollback_005_carbon_copy_parity.sql`                                              | Independently reversible                                                                                                                                                                                                |
| 36     | `rollback_004_admin_core.sql`                                                      | Independently reversible                                                                                                                                                                                                |
| 37     | `rollback_003_telefun_core.sql`                                                    | Requires prior rollback of [34] (005)                                                                                                                                                                                   |
| 38     | `rollback_002_ketik_pdkt_core.sql`                                                 | Requires prior rollback of [34, 36] (005, 003)                                                                                                                                                                          |
| 39     | `rollback_001_sidak_core.sql`                                                      | Requires prior rollback of [28] (011)                                                                                                                                                                                   |
| 40     | `rollback_000_profiles_core.sql`                                                   | Requires prior rollback of [32, 33, 34, 35, 36, 37, 38, 31] (007-001, 008)                                                                                                                                              |

## Usage

```bash
# Execute a single rollback (example: rollback migration 013)
psql "$DATABASE_URL" -f supabase/rollbacks/rollback_013_refresh_mv_function.sql

# Execute the 23 latest rollbacks (from 20260622150000 → 20260520054101)
for f in \
  rollback_20260622150000_repair_telefun_scoring_lifecycle_contract.sql \
  rollback_20260619090000_telefun_live_per_minute_billing.sql \
  rollback_20260612000000_fix_profiles_rls_recursion.sql \
  rollback_20260611201000_telefun_scoring_retry_queue.sql \
  rollback_20260611200000_telefun_scoring_lifecycle.sql \
  rollback_20260611100000_fix_telefun_coaching_summary_rpc_contract.sql \
  rollback_20260605100000_atomic_monitoring_history_delete.sql \
  rollback_20260604100000_restore_profiler_foto_bucket.sql \
  rollback_20260603100000_pdkt_fix_soft_delete_rpc.sql \
  rollback_20260603090000_pdkt_shared_mailbox_policy.sql \
  rollback_20260602000000_fix_bulk_reorder_profiler_peserta_auth.sql \
  rollback_20260527000002_add_unique_index_ketik_review_jobs_session_id.sql \
  rollback_20260527000001_add_simulation_duration_to_ketik_history.sql \
  rollback_20260527000000_add_unique_index_qa_temuan_duplicate_input.sql \
  rollback_20260526090000_reharden_mv_qa_period_summary_after_contract_restore.sql \
  rollback_20260525000500_telefun_history_add_metadata_columns.sql \
  rollback_20260525000400_telefun_history_add_feedback.sql \
  rollback_20260525000300_telefun_history_add_consumer_contact_columns.sql \
  rollback_20260525000200_restore_mv_qa_period_summary_contract.sql \
  rollback_20260525000100_sidak_dashboard_summary_vite_schema_refresh.sql \
  rollback_20260523000000_telefun_parity_extensions.sql \
  rollback_20260522093000_profiler_unique_constraints.sql \
  rollback_20260520054101_add_is_deleted_to_profiles.sql; do
  psql "$DATABASE_URL" -f "supabase/rollbacks/$f"
done

# Execute ALL rollbacks in order (CAUTION: destroys all application data)
for f in \
  rollback_20260622150000_repair_telefun_scoring_lifecycle_contract.sql \
  rollback_20260619090000_telefun_live_per_minute_billing.sql \
  rollback_20260612000000_fix_profiles_rls_recursion.sql \
  rollback_20260611201000_telefun_scoring_retry_queue.sql \
  rollback_20260611200000_telefun_scoring_lifecycle.sql \
  rollback_20260611100000_fix_telefun_coaching_summary_rpc_contract.sql \
  rollback_20260605100000_atomic_monitoring_history_delete.sql \
  rollback_20260604100000_restore_profiler_foto_bucket.sql \
  rollback_20260603100000_pdkt_fix_soft_delete_rpc.sql \
  rollback_20260603090000_pdkt_shared_mailbox_policy.sql \
  rollback_20260602000000_fix_bulk_reorder_profiler_peserta_auth.sql \
  rollback_20260527000002_add_unique_index_ketik_review_jobs_session_id.sql \
  rollback_20260527000001_add_simulation_duration_to_ketik_history.sql \
  rollback_20260527000000_add_unique_index_qa_temuan_duplicate_input.sql \
  rollback_20260526090000_reharden_mv_qa_period_summary_after_contract_restore.sql \
  rollback_20260525000500_telefun_history_add_metadata_columns.sql \
  rollback_20260525000400_telefun_history_add_feedback.sql \
  rollback_20260525000300_telefun_history_add_consumer_contact_columns.sql \
  rollback_20260525000200_restore_mv_qa_period_summary_contract.sql \
  rollback_20260525000100_sidak_dashboard_summary_vite_schema_refresh.sql \
  rollback_20260523000000_telefun_parity_extensions.sql \
  rollback_20260522093000_profiler_unique_constraints.sql \
  rollback_20260520054101_add_is_deleted_to_profiles.sql \
  rollback_017_harden_mv_qa_period_summary.sql \
  rollback_016_harden_profiles_rls.sql \
  rollback_015_tighten_sidak_rls.sql \
  rollback_014_storage_buckets.sql \
  rollback_013_refresh_mv_function.sql \
  rollback_012_ai_usage_status_error.sql \
  rollback_011_materialized_view_dashboard.sql \
  rollback_010_activity_logs_index.sql \
  rollback_009_storage_rls_policies.sql \
  rollback_008_profile_admin_policies.sql \
  rollback_007_report_archives.sql \
  rollback_006_create_user_settings.sql \
  rollback_005_carbon_copy_parity.sql \
  rollback_004_admin_core.sql \
  rollback_003_telefun_core.sql \
  rollback_002_ketik_pdkt_core.sql \
  rollback_001_sidak_core.sql \
  rollback_000_profiles_core.sql; do
  psql "$DATABASE_URL" -f "supabase/rollbacks/$f"
done
```

## Important Notes

- **Always back up production data** before executing any rollback script.
- Scripts with ⚠️ DATA LOSS warnings will permanently delete table data.
- Each script includes a verification query at the end to confirm successful rollback.
- Test rollbacks in a staging environment before applying to production.
- `rollback_014_storage_buckets.sql` restores the pre-migration state by deleting
  the `foto-avatar` and `export-reports` buckets. It fails without changing
  anything if either bucket still contains objects. Back up and remove those
  objects before retrying the rollback.
- `rollback_016_harden_profiles_rls.sql` does not restore broad table-level
  `UPDATE` access for `authenticated`. It revokes `UPDATE (full_name)`, restores
  `UPDATE (role, is_deleted)` from migration `008_profile_admin_policies.sql`,
  and restores the original own/admin-trainer update policies.
- `rollback_20261017090000_backfill_qa_temuan_tahun.sql` is a no-op. The
  forward migration only fills NULL `qa_temuan.tahun` from the period year;
  nulling them again would re-hide batch findings from score readers, and
  backfilled rows cannot be told apart from rows written later.
- `rollback_20261017120000_qa_temuan_fill_tahun_trigger.sql` drops
  `trg_fill_tahun` and `public.fill_tahun_from_period()`. No data loss: filled
  `tahun` values stay. On prod it also removes the trigger that existed there
  before the migration, so inserts that omit `tahun` store NULL again.
- `rollback_20261017130000_profiles_self_role_guard.sql` drops
  `guard_profile_sensitive_columns` and `prevent_self_role_status_change()`.
  No data loss. Column grants on `profiles` still block direct self-updates.
- `rollback_20261017130100_simulation_activity_log_triggers.sql` drops the
  three `on_*_history_insert` triggers and `log_*_activity()` functions.
  Logged rows stay; new simulation sessions are no longer logged.
- `rollback_20261017130200_updated_at_triggers_mailbox_review_jobs.sql` drops
  the `updated_at` triggers on `pdkt_mailbox_items` and `ketik_review_jobs`
  and `handle_pdkt_mailbox_updated_at()`. No data loss.
- `rollback_20261017130300_results_legacy_table.sql` drops `results`.
  **Data loss: local/E2E only.** On prod the table predates the repo and holds
  legacy Telefun sessions; revert its grant/policy changes by hand instead.
- `rollback_20261017150000_ketik_settle_review_drop_legacy_results.sql`
  restores the `settle_ketik_review` body that also updates `results`. No data
  loss, but with `results` present every KETIK review publish fails again.
- `rollback_20261017160000_qa_temuan_tahun_id_index.sql` drops the SIDAK
  dashboard year index. Independently reversible, no data loss.
- `rollback_20261017220000_ai_pricing_schedule.sql` drops the AI price
  schedule. DATA LOSS: schedules not yet in effect (including Gemini 3.8 Flash
  from 2027-01-01) are lost; logged costs are unchanged. API and Telefun fall
  back to current prices when the table is missing.
- `rollback_20261018090000_monitoring_sessions.sql` drops the Monitoring
  session view, its paging function and the `profiler_peserta.trainer_id`
  index. No data loss; the API falls back to reading every session.
- `rollback_20261113100000_efek_tna_plan_link.sql` restores the original
  `efek_save_sessions`, then drops `efek_sessions.tna_plan_id` and its index.
  Data loss: every EFEK session ↔ TNA plan link is removed; sessions and plans
  themselves are kept. Roll back the API/web first, since they select
  `tna_plans(...)` through that column.
- `rollback_20261123120000_ai_thinking_level_policy.sql` drops all configured
  thinking levels and their audit history. Revert API/web code first; policy
  and audit rows are intentionally lost.
- `rollback_20261207071825_practice_staff_history.sql` drops the
  `practice_staff_history` view. Revert the API `/v1/practice/history` route
  first; no data is lost.
- `rollback_20261209120000_profiler_peserta_batch_name_restrict.sql` restores `profiler_peserta.batch_name`
  `ON DELETE CASCADE`. No data is lost by the rollback itself, but afterwards
  deleting a folder, team, or year again deletes its participants and their QA
  findings; keep the API check (`FOLDER_NOT_EMPTY`) in place.
- `rollback_20261209130000_practice_staff_history_search_subject.sql` restores the
  `practice_staff_history` search text without the participant name. No data
  is lost; the staff history search stops matching participants.
- `rollback_20261209160000_rls_auth_initplan_and_fk_indexes.sql` unwraps
  `(SELECT auth.uid())` / `(SELECT auth.role())` in every public RLS policy and
  drops the six foreign key indexes. No data loss and no access change; queries
  go back to evaluating the auth call per row.
- `rollback_20261210060243_telefun_live_policy.sql` removes the global Gemini
  Live context policy and its RPC. DATA LOSS: the saved setting and all its
  audit rows are dropped. Revert the application code first. The context cap
  returns to its enabled default.
- `rollback_20261215100000_sidak_scoring_policy.sql` removes the SIDAK
  session-selection setting ("Nilai terburuk riil" or "Ikuti aturan QA") and
  its RPC. DATA LOSS: the saved setting and all its audit rows are dropped.
  Revert the application code first. SIDAK scoring returns to its default
  (all sessions in the period can be picked).
- `rollback_20261224120000_add_gpt63_astra_pricing.sql` removes only the
  unchanged GPT 6.3 Astra pricing row. Reset any Monitoring model policy that
  uses it first; the rollback refuses otherwise. Usage history stays.
- `rollback_20261224170000_pdkt_mailbox_monitors.sql` removes the "Pantau email
  PDKT" permission. DATA LOSS: every granted permission is dropped, and those
  accounts lose sight of emails for other participants. Revert the API and web
  first: the user page reads this table.
- `rollback_20261225100000_live_rooms.sql` removes live viewing rooms. DATA
  LOSS: every room, its code, guest link and participant list is dropped; KETIK
  chats and history stay. Revert the API first: it reads these tables each time
  a KETIK session starts.
- `rollback_20261225140000_live_rooms_pdkt_and_scenarios.sql` removes
  PDKT rooms and the scenario per participant. DATA LOSS: PDKT rooms are
  dropped; a KETIK room keeps only the first participant's scenario. Emails,
  replies and chats stay. Revert the API and web first.
- `rollback_20261229200000_klasik_cases.sql` removes the KLASIK practice cases
  and packages. DATA LOSS: every case and package trainers made is dropped.
  Session reports are independent of case rows. Removed packages cannot be resumed. The private
  `klasik-documents` bucket and its files stay: empty and delete it in the
  dashboard. Revert the API and web first: KLASIK reads both tables.
- `rollback_20261229220000_klasik_sessions.sql` drops all KLASIK practice history. Export decisions and revert API and web first.
- `rollback_20261230080000_klasik_rooms.sql` removes rooms and empty memberships. Saved decisions remain as private history. Revert web and API first.
- `rollback_20261230130000_klasik_walkins.sql` drops every saved KLASIK Walk-in and its verification. The photos stay in the private `klasik-walkins` bucket and may show real people: empty and delete it in the dashboard first. Revert web and API before running it.
- `rollback_20261230150000_klasik_assignments.sql` drops which KLASIK package each participant was given; packages and practice history stay. Revert web and API before running it.
- `rollback_20270101090000_profiler_team_history.sql` drops every recorded former team, so findings count for each participant's latest team again. Export the table and revert the API first: SIDAK reads it.
- `rollback_20270102090000_move_profiler_peserta.sql` drops the function that moves participants from a QA period on. Recorded former teams stay. Revert the API first: moving participants in KTP calls it.
