import { defineConfig } from "@playwright/test";

// Explicit API-only verification: no root dev servers or inherited frontend/
// provider targets. Real-backend specs guard their Supabase endpoints as loopback.
//
// Keep projects with different Supabase targets separate. API modules read
// the Supabase env once at import, including when it points at a local stub.
// Playwright never shares a worker process between projects, so each project
// imports the API with its own env.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60000,
  reporter: "list",
  outputDir: "./test-results/api",
  projects: [
    // First on purpose: it waits out a real 60 s connection timeout, so with
    // several workers (CI) it must start before the short projects.
    {
      name: "telefun-call-limits",
      testMatch: "telefun-call-limits-api.spec.ts",
    },
    {
      name: "leader-access-atomic-real-backend",
      testMatch: "leader-access-atomic-api.spec.ts",
    },
    {
      name: "pdkt-replier-attribution-real-backend",
      testMatch: "pdkt-replier-attribution-api.spec.ts",
    },
    {
      name: "pdkt-resilience-real-backend",
      testMatch: "pdkt-resilience-api.spec.ts",
    },
    {
      name: "pdkt-review-evidence-real-backend",
      testMatch: "pdkt-review-evidence-api.spec.ts",
    },
    {
      name: "ketik-review-worker-real-backend",
      testMatch: "ketik-review-worker-api-*.spec.ts",
    },
    {
      // Same spec, worker embedded in the real API process (see the spec header).
      name: "ketik-review-worker-embedded-real-backend",
      testMatch: "ketik-review-worker-api-*.spec.ts",
    },
    {
      name: "practice-staff-history-real-backend",
      testMatch: "practice-staff-history-api.spec.ts",
    },
    {
      name: "ketik-history-real-backend",
      testMatch: "ketik-history-api.spec.ts",
    },
    {
      name: "telefun-month-count-real-backend",
      testMatch: "telefun-month-count-api.spec.ts",
    },
    {
      name: "telefun-live-policy-real-backend",
      testMatch: "telefun-live-policy-api.spec.ts",
    },
    {
      name: "telefun-default-model-real-backend",
      testMatch: "telefun-default-model-api.spec.ts",
    },
    {
      name: "telefun-history-list-real-backend",
      testMatch: "telefun-history-list-api.spec.ts",
    },
    {
      name: "telefun-language-evidence-stub",
      testMatch: "telefun-language-evidence-api.spec.ts",
    },
    {
      name: "telefun-coaching-model-stub",
      testMatch: "telefun-coaching-model-api.spec.ts",
    },
    {
      name: "telefun-astra-scoring-stub",
      testMatch: "telefun-astra-scoring-api.spec.ts",
    },
    {
      name: "telefun-annotations-real-backend",
      testMatch: "telefun-annotations-api.spec.ts",
    },
    {
      name: "telefun-hydrogen-audio-real-backend",
      testMatch: "telefun-hydrogen-audio-api.spec.ts",
    },
    {
      name: "telefun-scoring-real-backend",
      testMatch: "telefun-scoring-api.spec.ts",
    },
    {
      name: "telefun-scoring-queue-real-backend",
      testMatch: "telefun-scoring-queue-api-*.spec.ts",
    },
    {
      name: "scenario-attachments-real-backend",
      testMatch: "scenario-attachments-api.spec.ts",
    },
    {
      name: "kegiatan-real-backend",
      testMatch: "kegiatan-api.spec.ts",
    },
    {
      name: "user-controls-real-backend",
      testMatch: ["user-controls-api.spec.ts", "account-controls-api.spec.ts"],
    },
    {
      name: "sidak-forecast-periods-stub",
      testMatch: "sidak-forecast-periods-api.spec.ts",
    },
    {
      name: "sidak-forecast-method-stub",
      testMatch: "sidak-forecast-method-api.spec.ts",
    },
    {
      name: "sidak-forecast-cross-year-stub",
      testMatch: "sidak-forecast-cross-year-api.spec.ts",
    },
    {
      name: "sidak-forecast-refresh-all-stub",
      testMatch: "sidak-forecast-refresh-all-api.spec.ts",
    },
    {
      name: "sidak-ranking-matrix-stub",
      testMatch: "sidak-ranking-matrix-api.spec.ts",
    },
    {
      name: "agent-priority-stub",
      testMatch: "agent-priority-api.spec.ts",
    },
    {
      name: "tna-load-parallel-stub",
      testMatch: "tna-load-parallel-api.spec.ts",
    },
    {
      name: "sidak-available-years-stub",
      testMatch: "sidak-available-years-api.spec.ts",
    },
    {
      name: "api-warm-start-stub",
      testMatch: "api-warm-start-api.spec.ts",
    },
    {
      name: "running-period-stub",
      testMatch: "running-period-api.spec.ts",
    },
    {
      name: "sidak-session-selection-stub",
      testMatch: "sidak-session-selection-api.spec.ts",
    },
    {
      name: "openai-ketik-pdkt-stub",
      testMatch: "openai-ketik-pdkt-api.spec.ts",
    },
    { name: "gate-stub", testMatch: "access-matrix-api.spec.ts" },
    { name: "error-leak-stub", testMatch: "api-error-leak-api.spec.ts" },
    {
      name: "profiler-people-search-stub",
      testMatch: "profiler-people-search-api.spec.ts",
    },
    {
      name: "profiler-nik-check-stub",
      testMatch: "profiler-nik-check-api.spec.ts",
    },
    {
      name: "profiler-folder-delete-stub",
      testMatch: "profiler-folder-delete-api.spec.ts",
    },
    {
      name: "profiler-photo-cleanup-stub",
      testMatch: "profiler-photo-cleanup-api.spec.ts",
    },
    { name: "dev-database-guard", testMatch: "dev-database-guard-api.spec.ts" },
    {
      name: "telefun-idle-orphans-real-backend",
      testMatch: "telefun-idle-orphans-api.spec.ts",
    },
    {
      name: "gemini-egress-proxy",
      testMatch: "gemini-egress-proxy-api.spec.ts",
    },
    {
      name: "service-stop-signal",
      testMatch: "service-stop-signal-api.spec.ts",
    },
    {
      name: "service-rolling-drain",
      testMatch: "service-rolling-drain-api.spec.ts",
    },
    {
      name: "gemini-failure-usage-stub",
      testMatch: "gemini-failure-usage-api.spec.ts",
    },
    {
      name: "gemini-cache-writes-stub",
      testMatch: "gemini-cache-writes-api.spec.ts",
    },
    {
      name: "telefun-live-transcript-fidelity-stub",
      testMatch: "telefun-live-transcript-fidelity-api.spec.ts",
    },
    {
      name: "telefun-relay-providers-stub",
      testMatch: "telefun-relay-providers-api.spec.ts",
    },
    { name: "subdomain-robots", testMatch: "subdomain-robots-api.spec.ts" },
    {
      name: "cloudflare-worker-guard",
      testMatch: "cloudflare-worker-guard-api.spec.ts",
    },
    {
      name: "pdkt-consumer-email-stub",
      testMatch: "pdkt-consumer-email-api.spec.ts",
    },
    { name: "rate-limit-stub", testMatch: "rate-limit-client-ip-api.spec.ts" },
    {
      name: "rate-limit-per-user-stub",
      testMatch: "rate-limit-per-user-api.spec.ts",
    },
    {
      name: "monitoring-account-usage-stub",
      testMatch: "monitoring-account-usage-api.spec.ts",
    },
    {
      name: "ketik-integrity-real-backend",
      testMatch: "ketik-integrity-api.spec.ts",
    },
    {
      name: "ketik-errors-real-backend",
      testMatch: "ketik-errors-api.spec.ts",
    },
    {
      name: "ketik-assignment-real-backend",
      testMatch: "ketik-assignment-api.spec.ts",
    },
    {
      name: "ketik-session-real-backend",
      testMatch: "ketik-session-api-*.spec.ts",
    },
    {
      name: "ketik-consumer-close-real-backend",
      testMatch: "ketik-consumer-close-api.spec.ts",
    },
    {
      name: "ketik-consumer-prompt-real-backend",
      testMatch: "ketik-consumer-prompt-api.spec.ts",
    },
    {
      name: "sumopod-models-real-backend",
      testMatch: "sumopod-models-api.spec.ts",
    },
    {
      name: "ketik-settings-image-alt-real-backend",
      testMatch: "ketik-settings-image-alt-api.spec.ts",
    },
    { name: "tna-real-backend", testMatch: "tna-*-api.spec.ts" },
    {
      name: "user-peserta-link-real-backend",
      testMatch: "user-peserta-link-api.spec.ts",
    },
    {
      name: "profiler-import-real-backend",
      testMatch: "profiler-import-api.spec.ts",
    },
    {
      name: "profiler-photo-real-backend",
      testMatch: "profiler-photo-api.spec.ts",
    },
    {
      name: "practice-quota-real-backend",
      testMatch: "practice-quota-api.spec.ts",
    },
    {
      name: "practice-limits-real-backend",
      testMatch: "practice-limits-admin-api.spec.ts",
    },
    {
      name: "db-guard-real-backend",
      testMatch: [
        "exposed-function-guard-api.spec.ts",
        "profiler-sidak-employment-api.spec.ts",
        "leader-scope-repair-api.spec.ts",
        "pdkt-mailbox-delete-active-account-api.spec.ts",
      ],
    },
    {
      name: "sidak-time-real-backend",
      testMatch: [
        "sidak-temuan-time-db-guard.spec.ts",
        "sidak-temuan-time-api-contract.spec.ts",
        "sidak-heatmap-time-profile-api.spec.ts",
      ],
    },
    {
      name: "sidak-temuan-dates",
      testMatch: "sidak-temuan-dates-api-*.spec.ts",
    },
    {
      name: "sidak-unmapped-indicator-real-backend",
      testMatch: "sidak-unmapped-indicator-api.spec.ts",
    },
    {
      name: "sidak-publish-atomic-real-backend",
      testMatch: "sidak-publish-atomic-api.spec.ts",
    },
    {
      name: "sidak-supersede-guard-real-backend",
      testMatch: "sidak-supersede-guard-api.spec.ts",
    },
    {
      name: "sidak-period-usage-real-backend",
      testMatch: "sidak-period-usage-api.spec.ts",
    },
    {
      name: "sidak-heatmap-filter-real-backend",
      testMatch: "sidak-heatmap-filter-api.spec.ts",
    },
    {
      name: "sidak-dashboard-brief-real-backend",
      testMatch: "sidak-dashboard-brief-api.spec.ts",
    },
    {
      name: "sidak-agent-directory-cache-real-backend",
      testMatch: "sidak-agent-directory-cache-api.spec.ts",
    },
    {
      name: "sidak-temuan-row-cache-real-backend",
      testMatch: "sidak-temuan-row-cache-api.spec.ts",
    },
    {
      name: "sidak-dashboard-kpi-real-backend",
      testMatch: "sidak-dashboard-kpi-api.spec.ts",
    },
    {
      name: "sidak-year-picker-real-backend",
      testMatch: "sidak-year-picker-api.spec.ts",
    },
    {
      name: "sidak-period-rollover-real-backend",
      testMatch: "sidak-period-rollover-api.spec.ts",
    },
    {
      name: "sidak-management-reports-real-backend",
      testMatch: "sidak-management-reports-api.spec.ts",
    },
    {
      name: "sidak-team-history-real-backend",
      testMatch: "sidak-team-history-api.spec.ts",
    },
    {
      name: "profiler-team-move-real-backend",
      testMatch: "profiler-team-move-api.spec.ts",
    },
    {
      name: "sidak-staff-agent-months-real-backend",
      testMatch: "sidak-staff-agent-months-api.spec.ts",
    },
    {
      name: "profiler-folder-restrict-real-backend",
      testMatch: "profiler-folder-restrict-api.spec.ts",
    },
    {
      name: "activity-logs-lockdown-real-backend",
      testMatch: "activity-logs-lockdown-api.spec.ts",
    },
    {
      name: "auth-check-cache-real-backend",
      testMatch: "auth-check-cache-api.spec.ts",
    },
    {
      name: "account-lifecycle-policy-real-backend",
      testMatch: "account-lifecycle-policy-api.spec.ts",
    },
    {
      name: "rls-initplan-fk-indexes-real-backend",
      testMatch: "rls-initplan-fk-indexes-api.spec.ts",
    },
    {
      name: "qa-dashboard-summary-lockdown-real-backend",
      testMatch: "qa-dashboard-summary-lockdown-api.spec.ts",
    },
    {
      name: "telefun-coaching-annotations-lockdown-real-backend",
      testMatch: "telefun-coaching-annotations-lockdown-api.spec.ts",
    },
    {
      name: "sidak-profiler-read-lockdown-real-backend",
      testMatch: "sidak-profiler-read-lockdown-api.spec.ts",
    },
    {
      name: "profiles-photo-function-lockdown-real-backend",
      testMatch: "profiles-photo-function-lockdown-api.spec.ts",
    },
    {
      name: "merged-permissive-policies-real-backend",
      testMatch: "merged-permissive-policies-api.spec.ts",
    },
    {
      name: "rls-fixture-catalog-real-backend",
      testMatch: "rls-fixture-catalog-api.spec.ts",
    },
    {
      name: "auth-signup-requested-role-real-backend",
      testMatch: "auth-signup-requested-role-api.spec.ts",
    },
    {
      name: "access-groups-view-guard-real-backend",
      testMatch: "access-groups-view-guard-api.spec.ts",
    },
    {
      name: "function-search-path-real-backend",
      testMatch: "function-search-path-api.spec.ts",
    },
    {
      name: "function-move-legacy-definer-real-backend",
      testMatch: "function-move-legacy-definer-api.spec.ts",
    },
    {
      name: "tna-fk-index-real-backend",
      testMatch: "tna-fk-index-api.spec.ts",
    },
    {
      name: "sidak-temuan-tahun-trigger-real-backend",
      testMatch: "sidak-temuan-tahun-trigger-api.spec.ts",
    },
    {
      name: "prod-parity-triggers-real-backend",
      testMatch: "prod-parity-triggers-api.spec.ts",
    },
    {
      name: "monitoring-legacy-results-real-backend",
      testMatch: "monitoring-legacy-results-api.spec.ts",
    },
    {
      name: "monitoring-numbers-real-backend",
      testMatch: "monitoring-numbers-api.spec.ts",
    },
    {
      name: "monitoring-pricing-schedule-real-backend",
      testMatch: "monitoring-pricing-schedule-api.spec.ts",
    },
    {
      name: "monitoring-models-real-backend",
      testMatch: "monitoring-models-api-*.spec.ts",
    },
    {
      name: "monitoring-riwayat-real-backend",
      testMatch: "monitoring-riwayat-api.spec.ts",
    },
    {
      name: "monitoring-biaya-real-backend",
      testMatch: "monitoring-biaya-api.spec.ts",
    },
    {
      name: "home-attention-real-backend",
      testMatch: "home-attention-api.spec.ts",
    },
    {
      name: "sidak-parallel-paging-real-backend",
      testMatch: "sidak-parallel-paging-api.spec.ts",
    },
    {
      name: "agent-self-real-backend",
      testMatch: "agent-self-api.spec.ts",
    },
    {
      name: "telefun-schema-real-backend",
      testMatch: "telefun-schema-contract-api.spec.ts",
    },
    {
      name: "pdkt-evaluation-errors-real-backend",
      testMatch: "pdkt-evaluation-error-api.spec.ts",
    },
    {
      name: "pdkt-privacy-real-backend",
      testMatch: "pdkt-mailbox-privacy-api.spec.ts",
    },
    {
      name: "simulation-assignments-real-backend",
      testMatch: "simulation-assignments-api.spec.ts",
    },
    {
      name: "live-rooms-real-backend",
      testMatch: "live-rooms-api.spec.ts",
    },
    {
      name: "klasik-real-backend",
      testMatch: "klasik-api.spec.ts",
    },
    {
      name: "klasik-assignments-real-backend",
      testMatch: "klasik-assignments-api.spec.ts",
    },
    {
      name: "klasik-walkin-real-backend",
      testMatch: "klasik-walkin-api.spec.ts",
    },
    {
      // Needs storage-api, which CI and the bootstrap script leave out.
      name: "klasik-documents-real-backend",
      testMatch: "klasik-documents-api.spec.ts",
    },
    {
      name: "pdkt-practice-access-real-backend",
      testMatch: "pdkt-practice-access-api.spec.ts",
    },
  ],
});
