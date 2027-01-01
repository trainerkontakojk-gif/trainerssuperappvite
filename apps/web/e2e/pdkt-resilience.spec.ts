import {
  expect,
  test,
  type Locator,
  type Page,
  type TestInfo,
} from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  openHermeticShell,
  practiceQuotaMock,
  waitForMockedApi,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt } from "./helpers/sidakJadwalShiftingHarness";
import { DEFAULT_AI_MODEL_ID } from "@trainers/types";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import { findTargetsBelow } from "./helpers/touchTarget";

async function verifyRecoveryNotice(
  page: Page,
  notice: Locator,
  info: TestInfo,
  name: string,
) {
  for (const theme of ["light", "dark"] as const) {
    await setDocumentTheme(page, theme);
    expect(await findTargetsBelow(page, notice)).toEqual([]);
    expect(
      await findLowContrastText(notice, {
        selector: "p,div,button",
        leafOnly: true,
      }),
    ).toEqual([]);
    await notice.screenshot({ path: info.outputPath(`${name}-${theme}.png`) });
  }
  const retry = notice.getByRole("button", { name: "Coba lagi" });
  await retry.focus();
  await expect(retry).toBeFocused();
}

const scenario = {
  id: "resilience",
  title: "Tagihan setelah lunas",
  description: "Tagihan masih masuk.",
  category: "Pinjaman",
  isActive: true,
};
const consumer = { id: "calm", name: "Tenang", description: "Tenang" };
const settings = {
  scenarios: [scenario],
  consumerTypes: [consumer],
  enableImageGeneration: false,
  globalConsumerTypeId: "calm",
  selectedModel: DEFAULT_AI_MODEL_ID,
  consumerNameMentionPattern: "none",
  writingStyleMode: "training",
};
function mail(status: "open" | "replied", historyId: string | null = null) {
  const inbound = {
    id: "inbound",
    from: "budi@mail.test",
    to: "",
    subject: scenario.title,
    body: "Mohon periksa tagihan saya.",
    timestamp: "2026-10-16T01:00:00Z",
    isAgent: false,
  };
  return {
    id: "resilience-mail",
    user_id: "user-1",
    status,
    history_id: historyId,
    created_at: inbound.timestamp,
    last_activity_at: inbound.timestamp,
    sender_name: "Budi",
    sender_email: inbound.from,
    subject: inbound.subject,
    snippet: inbound.body,
    inbound_email: inbound,
    emails_thread:
      status === "replied"
        ? [
            inbound,
            {
              ...inbound,
              id: "reply",
              body: "Kami memeriksa tagihan Anda.",
              isAgent: true,
            },
          ]
        : [],
    permissions: { can_delete: true },
    simulationSubject: { type: "self" },
  };
}
const completed = {
  id: "resilience-history",
  timestamp: "2026-10-16T01:00:00Z",
  config: null,
  emails: [],
  evaluation_status: "completed",
  evaluation: {
    score: 85,
    feedback: "Balasan jelas.",
    typos: [],
    clarityIssues: [],
    contentGaps: [],
    scoreBreakdown: {
      recipientDirectionScore: 90,
      normativeResponseScore: 80,
      clarityScore: 85,
      typoScore: 88,
      templateComplianceScore: 82,
    },
  },
};
function mocks(
  item: ReturnType<typeof mail> | null,
  history: unknown[] = [],
): ApiMock[] {
  return [
    {
      method: "GET",
      path: "/api/v1/pdkt/settings",
      headers: { "x-settings-version": "absent" },
      body: { success: true, data: settings },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/scenarios",
      body: { success: true, data: [scenario] },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/consumer-types",
      body: { success: true, data: [consumer] },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/mailbox",
      body: { success: true, data: item ? [item] : [] },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/mailbox/resilience-mail",
      body: { success: true, data: item },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/history",
      body: { success: true, data: history },
    },
    {
      method: "GET",
      path: "/api/v1/pdkt/history/eval/resilience-history",
      body: {
        success: true,
        data: {
          evaluation_status: "completed",
          evaluation: completed.evaluation,
          evaluation_error: null,
        },
      },
    },
    {
      method: "GET",
      path: "/api/v1/ai/usage/summary",
      body: { success: true, data: null },
    },
    {
      method: "POST",
      path: "/api/v1/pdkt/generate-identity",
      body: {
        success: true,
        data: {
          name: "Budi",
          email: "budi@mail.test",
          city: "Bandung",
          bodyName: "Budi",
        },
      },
    },
    {
      method: "POST",
      path: "/api/v1/pdkt/session/create",
      body: {
        success: true,
        data: { id: "resilience-mail", message: mail("open").inbound_email },
      },
    },
  ];
}
test.beforeAll(() => assertLocalDevOnlyTargetAt(APP_ORIGIN));
for (const width of [390, 1280]) {
  test(`detail failure is recoverable with retry and Back at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const item = mail("open");
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1&email=resilience-mail",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/pdkt/mailbox/resilience-mail",
          status: 500,
          body: {
            success: false,
            error: { message: "private database detail" },
          },
        },
        ...mocks(item),
      ],
    });
    await waitForMockedApi(audit, ["GET /api/v1/pdkt/mailbox/resilience-mail"]);
    const failure = page
      .getByRole("alert")
      .filter({ hasText: "Email belum bisa dimuat" });
    await expect(failure).toBeVisible();
    await expect(failure).not.toContainText("private database detail");
    await expect(
      failure.getByRole("button", { name: "Kembali ke daftar email" }),
    ).toBeVisible();
    await verifyRecoveryNotice(page, failure, info, `detail-error-${width}`);
    await failure
      .getByRole("button", { name: "Kembali ke daftar email" })
      .click();
    await expect(page).not.toHaveURL(/email=/);
    await expect(failure).toHaveCount(0);
    await page
      .getByRole("button", { name: new RegExp(scenario.title) })
      .click();
    await expect(failure).toBeVisible();
    await page.route("**/api/v1/pdkt/mailbox/resilience-mail", (route) =>
      route.fulfill({ json: { success: true, data: item } }),
    );
    await failure.getByRole("button", { name: "Coba lagi" }).click();
    await expect(
      page.getByRole("region", { name: "Detail email" }),
    ).toContainText(item.inbound_email.body);
    expect(errors).toEqual([]);
    expectHermetic(audit);
  });

  test(`failed settings block defaults and recover without auto-creation at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 844 });
    let creates = 0;
    page.on("request", (request) => {
      if (request.url().includes("/pdkt/session/create")) creates++;
    });
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1",
      apiMocks: [
        {
          method: "GET",
          path: "/api/v1/pdkt/settings",
          status: 500,
          body: {
            success: false,
            error: { message: "private settings detail" },
          },
        },
        ...mocks(null),
      ],
    });
    const failure = page
      .getByRole("alert")
      .filter({ hasText: "Pengaturan belum bisa dimuat" });
    await expect(failure).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Email baru", exact: true }),
    ).toBeDisabled();
    await page.getByRole("button", { name: "Semua", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Buat email pertama", exact: true }),
    ).toBeDisabled();
    await verifyRecoveryNotice(page, failure, info, `settings-error-${width}`);
    const attempts = audit.mockedApi.filter(
      (request) => request === "GET /api/v1/pdkt/settings",
    ).length;
    await failure.getByRole("button", { name: "Coba lagi" }).click();
    await expect
      .poll(
        () =>
          audit.mockedApi.filter(
            (request) => request === "GET /api/v1/pdkt/settings",
          ).length,
      )
      .toBeGreaterThan(attempts);
    await expect(failure).toBeVisible();
    expect(creates).toBe(0);
    await page.route("**/api/v1/pdkt/settings", (route) =>
      route.fulfill({
        headers: { "x-settings-version": "absent" },
        json: { success: true, data: settings },
      }),
    );
    await failure.getByRole("button", { name: "Coba lagi" }).click();
    await expect(failure).toHaveCount(0);
    expect(creates).toBe(0);
    await page.getByRole("button", { name: "Email baru", exact: true }).click();
    const request = page.waitForRequest(
      (request) =>
        request.url().includes("/pdkt/session/create") &&
        request.method() === "POST",
    );
    await page
      .getByRole("dialog", { name: "Buat email baru" })
      .getByRole("button", { name: "Buat email", exact: true })
      .click();
    expect((await request).postDataJSON().enableImageGeneration).toBe(false);
    await waitForMockedApi(audit, ["POST /api/v1/pdkt/session/create"]);
    expectHermetic(audit);
  });
}

test("rejected re-review preserves the completed score and retry action", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
    apiMocks: [
      {
        method: "POST",
        path: "/api/v1/pdkt/history/retry-eval",
        status: 500,
        body: { success: false, error: { message: "private retry error" } },
      },
      ...mocks(mail("replied", completed.id), [completed]),
    ],
  });
  const score = page.getByTestId("pdkt-review-score");
  await expect(score).toHaveText("85");
  await page.getByRole("button", { name: "Telaah ulang", exact: true }).click();
  await waitForMockedApi(audit, ["POST /api/v1/pdkt/history/retry-eval"]);
  await expect(
    page.getByText(
      "Telaah belum bisa diulang. Coba lagi dalam beberapa saat.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect(score).toHaveText("85");
  await expect(
    page.getByRole("button", { name: "Telaah ulang", exact: true }),
  ).toBeVisible();
  expectHermetic(audit);
});

test(
  "failed re-review keeps the previous score, says so, and can be retried",
  { tag: "@hp" },
  async ({ page }, info) => {
    const retryEval = "POST /api/v1/pdkt/history/retry-eval";
    let outcome: Record<string, unknown> = {
      evaluation_status: "completed",
      evaluation: completed.evaluation,
      evaluation_error: null,
    };
    let processingPolls = 0;
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
      apiMocks: [
        {
          method: "POST",
          path: "/api/v1/pdkt/history/retry-eval",
          body: { success: true, message: "Evaluation retrying." },
        },
        ...mocks(mail("replied", completed.id), [completed]),
      ],
      beforeNavigate: async (target) => {
        await target.route(
          `**/api/v1/pdkt/history/eval/${completed.id}`,
          (route) => {
            if (outcome.evaluation_status === "processing") processingPolls++;
            return route.fulfill({ json: { success: true, data: outcome } });
          },
        );
        // Daftar riwayat membaca baris server yang sama dengan hasil telaah.
        await target.route(/\/api\/v1\/pdkt\/history(\?.*)?$/, (route) =>
          route.fulfill({
            json: { success: true, data: [{ ...completed, ...outcome }] },
          }),
        );
      },
    });
    const score = page.getByTestId("pdkt-review-score");
    const failure = page
      .getByRole("alert")
      .filter({ hasText: "Telaah ulang belum berhasil" });
    await expect(score).toHaveText("85");
    await expect(failure).toHaveCount(0);

    outcome = { ...outcome, evaluation_status: "processing" };
    const retry = page.getByRole("button", {
      name: "Telaah ulang",
      exact: true,
    });
    await retry.click();
    await waitForMockedApi(audit, [retryEval]);
    await expect(page.getByText("Sedang ditelaah AI…")).toBeVisible();

    await expect.poll(() => processingPolls, { timeout: 10_000 }).toBe(1);

    // Server mengembalikan hasil lama beserta kode kegagalan telaah ulang.
    outcome = {
      ...outcome,
      evaluation_status: "completed",
      evaluation_error: "ai_unavailable",
    };
    await expect(failure).toBeVisible({ timeout: 10_000 });
    await expect(failure).toContainText("Hasil sebelumnya tetap ditampilkan");
    await expect(score).toHaveText("85");
    await expect(page.getByText("Telaah gagal", { exact: true })).toHaveCount(
      0,
    );
    await expect(retry).toBeVisible();
    await page.screenshot({
      path: info.outputPath("telaah-ulang-gagal.png"),
      fullPage: true,
    });
    expectHermetic(audit);
  },
);

test(
  "stalled re-review still shows the previous score",
  { tag: "@hp" },
  async ({ page }) => {
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
      apiMocks: [
        {
          method: "GET",
          path: `/api/v1/pdkt/history/eval/${completed.id}`,
          body: {
            success: true,
            data: {
              evaluation_status: "processing",
              evaluation: completed.evaluation,
              evaluation_error: null,
              recovery: "retry_available",
            },
          },
        },
        ...mocks(mail("replied", completed.id), [
          { ...completed, evaluation_status: "processing" },
        ]),
      ],
    });
    await expect(page.getByTestId("pdkt-review-score")).toHaveText("85", {
      timeout: 15_000,
    });
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "Telaah ulang belum berhasil" }),
    ).toContainText("Hasil sebelumnya tetap ditampilkan");
    await expect(
      page.getByRole("button", { name: "Telaah ulang", exact: true }),
    ).toBeVisible();
    expectHermetic(audit);
  },
);

test("stalled review offers an explicit retry without claiming it failed", async ({
  page,
}) => {
  const pendingHistory = {
    ...completed,
    evaluation: null,
    evaluation_status: "processing",
  };
  const audit = await openHermeticShell(page, {
    path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
    apiMocks: [
      {
        method: "GET",
        path: `/api/v1/pdkt/history/eval/${completed.id}`,
        body: {
          success: true,
          data: {
            evaluation_status: "processing",
            evaluation: null,
            evaluation_error: null,
            recovery: "retry_available",
          },
        },
      },
      {
        method: "POST",
        path: "/api/v1/pdkt/history/retry-eval",
        body: { success: true, message: "Evaluation retrying." },
      },
      ...mocks(mail("replied", completed.id), [pendingHistory]),
    ],
  });
  await expect(
    page.getByText("Telaah belum selesai. Anda dapat mencoba lagi."),
  ).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("Telaah gagal", { exact: true })).toHaveCount(0);
  expect(
    audit.mockedApi.filter(
      (request) => request === "POST /api/v1/pdkt/history/retry-eval",
    ),
  ).toHaveLength(0);
  const pollingBeforeRetry = audit.mockedApi.filter((request) =>
    request.startsWith("GET /api/v1/pdkt/history/eval/"),
  ).length;
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await waitForMockedApi(audit, ["POST /api/v1/pdkt/history/retry-eval"]);
  await expect
    .poll(
      () =>
        audit.mockedApi.filter((request) =>
          request.startsWith("GET /api/v1/pdkt/history/eval/"),
        ).length,
      { timeout: 10000 },
    )
    .toBeGreaterThan(pollingBeforeRetry);
  await expect(
    page.getByRole("button", { name: "Coba lagi", exact: true }),
  ).toHaveCount(0);
  expectHermetic(audit);
});

test("deleted history is an honest terminal state rather than ongoing evaluation", async ({
  page,
}, info) => {
  const audit = await openHermeticShell(page, {
    path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
    apiMocks: mocks(mail("replied")),
  });
  await waitForMockedApi(audit, ["GET /api/v1/pdkt/mailbox/resilience-mail"]);
  await expect(
    page.getByText("Telaah sudah dihapus", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Sedang ditelaah AI…", { exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Coba lagi", exact: true }),
  ).toHaveCount(0);
  expect(
    audit.mockedApi.filter((request) => request.includes("/history/eval/")),
  ).toEqual([]);
  await page.screenshot({
    path: info.outputPath("deleted-history.png"),
    fullPage: true,
  });
  expectHermetic(audit);
});

test("a new email refused by the daily limit shows the server's reason", async ({
  page,
}) => {
  const message =
    "Batas latihan PDKT hari ini sudah habis (3 dari 3). Jatah baru mulai pukul 00.00 WIB.";
  const audit = await openHermeticShell(page, {
    path: "/pdkt?ruang=1",
    apiMocks: [
      {
        method: "POST",
        path: "/api/v1/pdkt/session/create",
        status: 429,
        body: {
          success: false,
          error: { code: "PRACTICE_LIMIT_REACHED", message },
        },
      },
      ...mocks(null),
    ],
  });
  await page.getByRole("button", { name: "Email baru", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Buat email baru" })
    .getByRole("button", { name: "Buat email", exact: true })
    .click();
  await expect(page.getByText(message)).toBeVisible();
  await waitForMockedApi(audit, ["POST /api/v1/pdkt/session/create"]);
  expectHermetic(audit);
});

test("the inbox shows today's remaining new emails and turns Email baru off when they are used up", async ({
  page,
}) => {
  const left = await openHermeticShell(page, {
    path: "/pdkt?ruang=1",
    auth: { role: "agent" },
    apiMocks: [
      practiceQuotaMock({ pdkt: { limit: 3, used: 2 } }),
      ...mocks(null),
    ],
  });
  const newEmail = page.getByRole("button", {
    name: "Email baru",
    exact: true,
  });
  await expect(
    page.getByText(
      "Sisa hari ini 1 dari 3 email baru. Dihitung lagi besok pukul 00.00 WIB.",
    ),
  ).toBeVisible();
  await expect(newEmail).toBeEnabled();
  expectHermetic(left);

  const out = await openHermeticShell(page, {
    path: "/pdkt?ruang=1",
    auth: { role: "agent" },
    apiMocks: [
      practiceQuotaMock({ pdkt: { limit: 3, used: 3 } }),
      ...mocks(null),
    ],
  });
  const reason =
    "Jatah PDKT hari ini sudah habis (3 dari 3). Bisa mulai lagi besok pukul 00.00 WIB.";
  await expect(page.getByText(reason)).toBeVisible();
  await expect(newEmail).toBeDisabled();
  await expect(newEmail).toHaveAccessibleDescription(reason);
  // Settings stay usable; only creating a new email is limited.
  await page.getByRole("button", { name: "Menu lainnya" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Pengaturan" }),
  ).toBeEnabled();
  expectHermetic(out);
});

test("partial mailbox deletion keeps the refused email and reports both counts", async ({
  page,
}) => {
  test.setTimeout(60000);
  const allowed = { ...mail("open"), subject: "Boleh dihapus" };
  const refused = {
    ...mail("open"),
    id: "refused-mail",
    subject: "Tetap di kotak masuk",
  };
  let rows = [allowed, refused];
  let writes = 0;
  const audit = await openHermeticShell(page, {
    path: "/pdkt?ruang=1",
    apiMocks: mocks(null),
    expectedThirdPartyHosts: ["ojk.go.id"],
    beforeNavigate: async () => {
      await page.route("**/api/v1/pdkt/mailbox**", async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname;
        if (req.method() === "POST" && path.endsWith("/batch-delete")) {
          writes++;
          expect(req.postDataJSON().ids.sort()).toEqual(
            [allowed.id, refused.id].sort(),
          );
          rows = [refused];
          await route.fulfill({
            json: {
              success: true,
              data: {
                successCount: 1,
                failureCount: 1,
                errors: ["fixture-permission-changed"],
              },
            },
          });
        } else if (req.method() === "GET" && path === "/api/v1/pdkt/mailbox") {
          await route.fulfill({ json: { success: true, data: rows } });
        } else if (
          req.method() === "GET" &&
          (path.endsWith("/" + refused.id) || path.endsWith("/" + allowed.id))
        ) {
          await route.fulfill({
            json: {
              success: true,
              data: path.endsWith("/" + refused.id) ? refused : allowed,
            },
          });
        } else {
          await route.fallback();
        }
      });
    },
  });
  const list = page.getByRole("complementary", { name: "Kotak masuk" });
  await expect(page.getByRole("button", { name: "Menu lainnya" })).toBeVisible({
    timeout: 20000,
  });
  await page.getByRole("button", { name: "Menu lainnya" }).click();
  await page.getByRole("menuitem", { name: "Pilih beberapa" }).click();
  await page
    .getByRole("checkbox", { name: "Pilih Boleh dihapus", exact: true })
    .check();
  await page
    .getByRole("checkbox", { name: "Pilih Tetap di kotak masuk", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Hapus 2 email", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Hapus 2 email?", exact: true })
    .getByRole("button", { name: "Hapus email", exact: true })
    .click();
  await expect.poll(() => writes).toBe(1);
  await expect(
    page.getByText(/1 email dihapus\. 1 email tidak bisa dihapus/),
  ).toBeVisible();
  await expect(list.getByText(refused.subject, { exact: true })).toBeVisible();
  await expect(list.getByText(allowed.subject, { exact: true })).toBeHidden();
  expectHermetic(audit);
});

const NO_REASON =
  "Alasan penilaian dengan kutipan belum tersedia untuk aspek ini.";

for (const [label, marks, canRerun] of [
  [
    "complete review states a missing explanation without advising a re-review",
    {
      annotations: [],
      consumerPoints: [
        {
          quote: "Mohon periksa tagihan saya.",
          summary: "Periksa tagihan",
          status: "answered",
          reason: null,
        },
      ],
    },
    false,
  ],
  ["incomplete review advises a re-review together with its button", {}, true],
] as const) {
  test(label, { tag: "@hp" }, async ({ page }, info) => {
    const reviewed = {
      ...completed,
      evaluation: { ...completed.evaluation, ...marks },
    };
    const audit = await openHermeticShell(page, {
      path: "/pdkt?ruang=1&email=resilience-mail&tahap=telaah",
      apiMocks: [
        {
          method: "GET",
          path: `/api/v1/pdkt/history/eval/${completed.id}`,
          body: {
            success: true,
            data: {
              evaluation_status: "completed",
              evaluation: reviewed.evaluation,
              evaluation_error: null,
            },
          },
        },
        ...mocks(mail("replied", completed.id), [reviewed]),
      ],
    });
    const breakdown = page.getByRole("list", { name: "Skor per aspek" });
    const aspects = breakdown.locator("details");
    await expect(aspects).toHaveCount(5);
    for (const aspect of await aspects.all()) {
      if (!(await aspect.evaluate((element) => element.hasAttribute("open"))))
        await aspect.locator("summary").click();
      await expect(aspect.getByText(NO_REASON)).toBeVisible();
    }
    await expect(breakdown.getByText(NO_REASON)).toHaveCount(5);
    const button = page.getByRole("button", {
      name: "Telaah ulang",
      exact: true,
    });
    const advice = breakdown.getByText("Telaah ulang dapat melengkapinya.");
    await expect(button).toHaveCount(canRerun ? 1 : 0);
    await expect(advice).toHaveCount(canRerun ? 5 : 0);
    if (canRerun)
      await expect(
        page.getByRole("region", { name: "Telaah lama tanpa penanda" }),
      ).toContainText("Telaah ulang untuk melihat tandanya");
    await page.screenshot({
      path: info.outputPath("saran-telaah-ulang.png"),
      fullPage: true,
    });
    expectHermetic(audit);
  });
}
