import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import globals from 'globals';

const MODEL_ID_SELECTORS = [
  {
    selector: 'Literal[value=/^(gemini|gpt|claude|mimo)-(?!live$)/]',
    message:
      'Jangan tulis model id langsung. Ambil dari AI_TASK_DEFINITIONS (packages/types/src/ai-model-policy.ts) atau helper di apps/api/src/lib/ai-models.ts, supaya kebijakan model dan monitoring biaya tetap satu sumber.',
  },
  {
    selector: 'TemplateElement[value.raw=/^(gemini|gpt|claude|mimo)-(?!live$)/]',
    message:
      'Jangan tulis model id langsung. Ambil dari AI_TASK_DEFINITIONS (packages/types/src/ai-model-policy.ts) atau helper di apps/api/src/lib/ai-models.ts, supaya kebijakan model dan monitoring biaya tetap satu sumber.',
  },
];


// Design system v2: ukuran huruf dan warna lewat token (lihat docs/design.md).
// Root font 14px membuat kelas rem Tailwind lebih kecil dari namanya, dan warna
// palet mentah tidak ikut mode gelap/kontras token.
const LEGACY_TEXT_SIZE = /(?:^|[\s"'`:])text-(?:xs|sm|base|lg|2xl|3xl)(?=$|[\s"'`/])/;
const RAW_PALETTE =
  /(?:^|[\s"'`:])(?:text|bg|border(?:-[trblxy])?|ring|fill|stroke|from|to|via|divide|outline|decoration)-(?:red|rose|amber|yellow|orange|emerald|green|blue|sky|indigo|slate|gray|zinc|neutral|stone|violet|purple|pink|teal|cyan|lime|fuchsia)-\d{2,3}(?=$|[\s"'`/])/;

// Skala Tailwind ikut root 14px: `h-11` hanya 38,5px, bukan 44px.
const SHORT_TOUCH_TARGET =
  /(?:^|[\s"'`:!])(?:(?:min-|max-)?[hw]|size)-11(?=$|[\s"'`!])/;

function classPatternRule(pattern, message) {
  return {
    meta: { type: 'suggestion', schema: [] },
    create(context) {
      const check = (node, text) => {
        if (typeof text === 'string' && pattern.test(text)) context.report({ node, message });
      };
      return {
        Literal: (node) => check(node, node.value),
        TemplateElement: (node) => check(node, node.value.raw),
      };
    },
  };
}

const designPlugin = {
  rules: {
    'no-legacy-text-size': classPatternRule(
      LEGACY_TEXT_SIZE,
      'Pakai token ukuran huruf: text-caption (12px), text-label (13px), text-body (14px), text-h3 (16px), text-h2 (22px), text-h1 (28px). Kelas rem Tailwind (text-xs/sm/base/lg/2xl/3xl) mengecil karena root 14px. Lihat docs/design.md bagian Tipografi.',
    ),
    'no-raw-palette-color': classPatternRule(
      RAW_PALETTE,
      'Pakai token warna (text-foreground/fg2/muted-foreground, text-destructive-text, success, warning, info, bg-card/surface/muted, border-border) supaya mode gelap dan kontras ikut. Lihat docs/design.md bagian Warna.',
    ),
    'no-short-touch-target': classPatternRule(
      SHORT_TOUCH_TARGET,
      'Kelas -11 (h-11, min-h-11, min-w-11, size-11) hanya 38,5px karena root 14px. Untuk target sentuh 44px tulis min-h-[44px] atau size-[44px]; di SelectTrigger dan TabsList pakai min-h-[44px], karena tinggi bawaannya mengalahkan h-[44px]. Lihat docs/design.md.',
    ),
  },
};

const TEST_FILES = ['**/*.{test,spec,e2e}.{ts,tsx}', '**/__tests__/**', '**/e2e/**'];

const SUPABASE_DIRECT_MESSAGE =
  'apps/web membaca dan menulis data lewat API (Hono RPC), bukan langsung ke Supabase: validasi, otorisasi, dan logika bisnis ada di backend. Tambahkan route di apps/api lalu panggil dari @/lib/api/rpc-client.';

export default tseslint.config(
  // Global ignores
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-e2e/**',
      'reference-repo/**',
      'plan/**',
      '**/.turbo/**',
      'docs/**',
      '.codex-plugin/**',
      'scripts/**',
      '**/apply-migration.js',
    ],
  },

  // Base config for all JavaScript/TypeScript files
  eslint.configs.recommended,
  ...tseslint.configs.recommended,

  // Common rules for all source files
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },

  // React-specific (apps/web only)
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-hooks/set-state-in-effect': 'off',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '(^|/)useApi(?:\\.[cm]?[jt]sx?)?$',
              caseSensitive: true,
              importNames: ['getApi', 'postApi', 'putApi', 'patchApi', 'deleteApi'],
              message:
                'Wrapper ini sudah dihapus. Gunakan klien Hono RPC dari @/lib/api/rpc-client.',
            },
          ],
        },
      ],
    },
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
  },

  // Node.js apps (api + telefun)
  {
    files: [
      'apps/api/src/**/*.ts',
      'apps/telefun/src/**/*.ts',
    ],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },

  // Provider client SDKs stay behind the API usage-logging wrappers.
  {
    files: ['apps/api/src/**/*.ts', 'apps/telefun/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@google/genai',
              importNames: ['GoogleGenAI'],
              allowTypeImports: true,
              message:
                'Panggil AI hanya melalui wrapper di apps/api/src/lib (gemini.ts / openai.ts / sumopod.ts). Wrapper mencatat logAiUsage() memakai UsageContext dan userId; client SDK langsung melewatkan pencatatan biaya. Import type/enum seperti Type atau Modality tetap boleh.',
            },
            {
              name: 'openai',
              importNames: ['default', 'OpenAI'],
              allowTypeImports: true,
              message:
                'Panggil AI hanya melalui wrapper di apps/api/src/lib (gemini.ts / openai.ts / sumopod.ts). Wrapper mencatat logAiUsage() memakai UsageContext dan userId; client SDK langsung melewatkan pencatatan biaya. Import type/enum seperti Type atau Modality tetap boleh.',
            },
          ],
        },
      ],
    },
  },

  // Gemini's usage-logging wrapper is the sole runtime client-construction site.
  // It remains restricted from importing the separate OpenAI SDK.
  {
    files: ['apps/api/src/lib/gemini.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'openai',
              importNames: ['default', 'OpenAI'],
              allowTypeImports: true,
              message:
                'Panggil AI hanya melalui wrapper di apps/api/src/lib (gemini.ts / openai.ts / sumopod.ts). Wrapper mencatat logAiUsage() memakai UsageContext dan userId; client SDK langsung melewatkan pencatatan biaya. Import type/enum seperti Type atau Modality tetap boleh.',
            },
          ],
        },
      ],
    },
  },

  // Literal model IDs belong in the model registries or task policy.
  {
    files: ['apps/*/src/**/*.{ts,tsx}', 'packages/*/src/**/*.ts'],
    ignores: [
      'packages/types/src/ai-models.ts',
      'packages/types/src/ai-model-policy.ts',
      'apps/api/src/lib/ai-models.ts',
      'apps/api/src/lib/ai-usage.ts',
      '**/*.{test,spec,e2e}.{ts,tsx}',
      '**/__tests__/**',
      '**/e2e/**',
    ],
    rules: {
      'no-restricted-syntax': ['error', ...MODEL_ID_SELECTORS],
    },
  },

  // Responses never carry an error's own text: database and provider messages
  // would reach the client. Same rule list as above plus the response guard.
  {
    files: [
      'apps/api/src/app.ts',
      'apps/api/src/routes/**/*.ts',
      'apps/api/src/middleware/**/*.ts',
      'apps/telefun/src/**/*.ts',
    ],
    ignores: ['**/*.{test,spec,e2e}.{ts,tsx}', '**/__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...MODEL_ID_SELECTORS,
        {
          selector:
            'Property[key.name=/^(message|error)$/] MemberExpression[property.name="message"]',
          message:
            'Jangan kirim teks error (x.message) ke klien: pesan database/provider ikut bocor. Pakai publicErrorMessage(err, "<pesan ramah>") dari apps/api/src/lib/user-facing-error.ts, dan lempar UserFacingError untuk pesan yang memang ditulis untuk pengguna.',
        },
      ],
    },
  },

  // Direct Supabase table/RPC/storage access from the browser is limited to
  // the auth bootstrap files and the approved Telefun recording upload.
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: [
      ...TEST_FILES,
      'apps/web/src/lib/fetchAuthProfile.ts',
      'apps/web/src/hooks/useAccessStatus.ts',
      'apps/web/src/routes/account.tsx',
      'apps/web/src/routes/waiting-approval.tsx',
      'apps/web/src/routes/telefun/sessionFinalizer.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        ...MODEL_ID_SELECTORS,
        {
          selector: "CallExpression[callee.object.name='supabase'][callee.property.name=/^(from|rpc|schema)$/]",
          message: SUPABASE_DIRECT_MESSAGE,
        },
        {
          selector: "MemberExpression[object.name='supabase'][property.name='storage']",
          message: SUPABASE_DIRECT_MESSAGE,
        },
      ],
    },
  },

  // Browser debug output reaches every user's console. Keep intentional
  // diagnostics on console.info/warn/error; remove console.log after debugging.
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: [...TEST_FILES],
    rules: {
      'no-console': ['error', { allow: ['info', 'warn', 'error'] }],
    },
  },

  // Design system v2: kelas ukuran huruf rem dan warna palet mentah ditolak.
  // Daftar ignores = berkas lama yang sengaja masih memakainya (ekspor slide KTP,
  // warna identitas modul/tim/kategori, isian pekat di bawah teks putih).
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: [...TEST_FILES, 'apps/web/src/routes/profiler/components/slides/**'],
    plugins: { design: designPlugin },
    rules: { 'design/no-legacy-text-size': 'error' },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: [
      ...TEST_FILES,
      'apps/web/src/routes/profiler/components/slides/**',
      'apps/web/src/components/ErrorBoundary.tsx',
      'apps/web/src/components/PdktEducationSections.tsx',
      'apps/web/src/components/sidak/forecast-status.ts',
      'apps/web/src/components/ui/Pagination.tsx',
      'apps/web/src/lib/app-config.ts',
      'apps/web/src/lib/scoring.ts',
      'apps/web/src/routes/ketik/components/SessionReplayModal.tsx',
      'apps/web/src/routes/profiler/utils/profilerFormatters.ts',
      'apps/web/src/routes/telefun/components/TelefunTranscript.tsx',
      'apps/web/src/routes/telefun/components/VoiceMetricCards.tsx',
    ],
    plugins: { design: designPlugin },
    rules: { 'design/no-raw-palette-color': 'error' },
  },

  // Target sentuh minimal 44px, tanpa pengecualian berkas.
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: [...TEST_FILES],
    plugins: { design: designPlugin },
    rules: { 'design/no-short-touch-target': 'error' },
  },

  // Vitest test files
  {
    files: ['**/*.test.{ts,tsx}', '**/__tests__/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        ...globals.vitest,
      },
    },
  },
);
