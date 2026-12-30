import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

const appPort = Number(process.env.PORT) || 3005;

/**
 * Only `vite build --mode e2e` (browser E2E in CI) writes this file. It states
 * the env baked into the bundle, so the E2E preflight can refuse any other
 * build. A production build never contains it.
 */
function e2eBuildMarker(): Plugin {
  let env: Record<string, unknown> = {};
  return {
    name: "e2e-build-marker",
    apply: (_config, { command, mode }) =>
      command === "build" && mode === "e2e",
    // Names each lazy chunk after its source file (src/routes/dashboard.tsx.js),
    // so a spec can hold one page's code back, and keeps asset names readable,
    // as on the dev server.
    config: () => ({
      build: {
        rolldownOptions: {
          output: {
            assetFileNames: "assets/[name][extname]",
            chunkFileNames: ({ facadeModuleId }) => {
              const file = facadeModuleId
                ? path.relative(__dirname, facadeModuleId.split("?")[0]!)
                : "";
              return file.startsWith("src/")
                ? `${file}.js`
                : "assets/[name]-[hash].js";
            },
          },
        },
      },
    }),
    configResolved(config) {
      env = config.env;
    },
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "e2e-build.json",
        source: JSON.stringify(env),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), e2eBuildMarker()],
  envDir: path.resolve(__dirname, "../../"),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@trainers/api": path.resolve(__dirname, "../../apps/api/src"),
    },
  },
  server: {
    port: appPort,
    allowedHosts: [".trycloudflare.com", ".lhr.life"],
    proxy: {
      "/api": {
        // No `VITE_` prefix, so it never enters the bundle. Browser E2E points
        // it at a dead loopback port (`e2e/helpers/e2eTargets.ts`).
        target: process.env.API_PROXY_TARGET ?? "http://localhost:3001",
        changeOrigin: true,
      },
    },
  },
  preview: {
    host: "0.0.0.0",
    port: appPort,
    strictPort: true,
  },
  build: {
    chunkSizeWarningLimit: 2500,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "vite-preload",
              test: /^\0vite\/preload-helper\.js$/,
            },
            {
              name: "vendor-react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/,
            },
            {
              name: "vendor-data",
              test: /[\\/]node_modules[\\/](@tanstack|@supabase|zustand|sonner)[\\/]/,
            },
            {
              name: "vendor-charts",
              test: /[\\/]node_modules[\\/](recharts|d3-|internmap)[\\/]/,
            },
            {
              name: "vendor-export",
              test: /[\\/]node_modules[\\/](exceljs|xlsx|jspdf|pptxgenjs)[\\/]/,
            },
            {
              name: "vendor-capture",
              test: /[\\/]node_modules[\\/](html2canvas|dompurify)[\\/]/,
            },
          ],
        },
      },
    },
  },
});
