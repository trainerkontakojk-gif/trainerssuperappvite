import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["src/**/*.test.ts"],
    exclude: ["src/**/*.integration.test.ts", "node_modules"],
    // Dummy values that win over .env.local, so unit tests run on a clean
    // machine and can never reach a real database or AI provider.
    env: {
      VITE_SUPABASE_URL: "http://127.0.0.1:9",
      VITE_SUPABASE_ANON_KEY: "test-anon-key",
      SUPABASE_URL: "http://127.0.0.1:9",
      SUPABASE_ANON_KEY: "test-anon-key",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
      GEMINI_API_KEY: "test-gemini-key",
      GEMINI_PROXY_URL: "",
      OPENAI_API_KEY: "test-openai-key",
      OPENROUTER_API_KEY: "test-openrouter-key",
      // The KETIK unit tests describe the previous consumer prompt.
      KETIK_PROMPT: "lama",
    },
  },
});
