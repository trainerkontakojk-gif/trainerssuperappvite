import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  DEFAULT_KETIK_SETTINGS,
  type KetikSessionHistoryItem,
} from "@trainers/types";
import {
  openHermeticShell,
  expectHermetic,
  type ApiMock,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";

const history: KetikSessionHistoryItem[] = Array.from(
  { length: 205 },
  (_, i) => ({
    id: `23000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    date: new Date(Date.now() - i * 1000).toISOString(),
    scenarioTitle: `Latihan ${i}`,
    consumerName: i % 2 ? "Bu Rina" : "Pak Ali",
    reviewStatus: i % 2 ? "failed" : "pending",
    messages: [
      {
        id: "m1",
        sender: "consumer",
        text: `Transkrip sesi ${i}`,
        timestamp: new Date().toISOString(),
      },
    ],
  }),
);
function mocks(): ApiMock[] {
  return [
    {
      method: "GET",
      path: "/api/v1/ketik/settings",
      body: { success: true, data: DEFAULT_KETIK_SETTINGS },
    },
    {
      method: "GET",
      path: "/api/v1/ketik/history/summary",
      body: {
        success: true,
        data: {
          sessionsThisMonth: 205,
          reviewing: 0,
          average: null,
          focus: null,
          aspects: [],
          recent: [],
          followUps: [],
        },
      },
    },
    {
      method: "GET",
      path: "/api/v1/ketik/history",
      body: { success: true, data: history.slice(0, 20) },
    },
    {
      method: "GET",
      path: `/api/v1/ketik/history/${history[204].id}`,
      body: {
        success: true,
        data: { ...history[204], previousFinalScore: null },
      },
    },
  ];
}
async function dynamicPages(page: Page) {
  const requests: string[] = [];
  const control = {
    failExport: false,
    exportTooLarge: false,
    failDetail: false,
    slowSearch: false,
  };
  await page.route("**/api/v1/ketik/history**", async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/api/v1/ketik/history/summary") {
      await route.fallback();
      return;
    }
    requests.push(url.pathname + url.search);
    if (url.pathname !== "/api/v1/ketik/history") {
      const item = history.find((r) => url.pathname.endsWith(r.id));
      await route.fulfill({
        status: control.failDetail ? 500 : item ? 200 : 404,
        json: {
          success: !control.failDetail,
          data: item ? { ...item, previousFinalScore: null } : null,
        },
      });
      return;
    }
    const q = url.searchParams.get("q") ?? "";
    const status = url.searchParams.get("status") ?? "all";
    const limit = Number(url.searchParams.get("limit") ?? 20);
    const offset = Number(url.searchParams.get("cursor") ?? 0);
    const matched = history.filter(
      (s) =>
        s.scenarioTitle.toLowerCase().includes(q.toLowerCase()) ||
        s.consumerName.toLowerCase().includes(q.toLowerCase()),
    );
    const selected = matched.filter(
      (s) =>
        status === "all" ||
        s.reviewStatus === status ||
        (status === "not_started" && s.reviewStatus === "pending"),
    );
    if (limit === 100 && control.failExport && offset > 0) {
      await route.fulfill({
        status: 500,
        json: { success: false, error: { message: "Ekspor gagal" } },
      });
      return;
    }
    if (control.slowSearch && q === "Latihan 2")
      await new Promise((r) => setTimeout(r, 350));
    await route.fulfill({
      json: {
        success: true,
        data: {
          items: selected
            .slice(offset, offset + limit)
            .map(({ messages: _, ...s }) => s),
          nextCursor:
            offset + limit < selected.length ? String(offset + limit) : null,
          total:
            limit === 100 && control.exportTooLarge ? 10001 : selected.length,
          reviewedCount: 0,
          averageScore: null,
          counts: {
            all: matched.length,
            completed: 0,
            running: 0,
            failed: matched.filter((s) => s.reviewStatus === "failed").length,
            not_started: matched.filter((s) => s.reviewStatus === "pending")
              .length,
          },
        },
      },
    });
  });
  return { requests, control };
}

test.beforeAll(assertLocalDevOnlyTarget);
test("old deep-link loads detail independently of the first page and failed detail can retry", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: `/ketik?sesi=${history[204].id}&tahap=telaah`,
    apiMocks: mocks(),
    waitForUrl: /\/ketik/,
  });
  await expect(
    page
      .getByTestId("ketik-message-1")
      .getByText("Transkrip sesi 204", { exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(new RegExp(history[204].id));
  expectHermetic(audit);
  const { control } = await dynamicPages(page);
  control.failDetail = true;
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Sesi belum bisa dimuat");
  await expect(page).toHaveURL(new RegExp(history[204].id));
  control.failDetail = false;
  await page.getByRole("button", { name: "Coba lagi", exact: true }).click();
  await expect(
    page
      .getByTestId("ketik-message-1")
      .getByText("Transkrip sesi 204", { exact: true }),
  ).toBeVisible();
});

test("Telaah shows consumer and agent timestamps without inventing legacy times", async ({
  page,
}, info) => {
  const session = {
    ...history[204],
    messages: [
      {
        id: "consumer",
        sender: "consumer",
        text: "Pertanyaan konsumen",
        timestamp: "2026-06-09T03:04:07.000Z",
      },
      {
        id: "agent",
        sender: "agent",
        text: "Balasan agen",
        timestamp: "2026-06-09T03:06:49.000Z",
      },
      { id: "legacy", sender: "consumer", text: "Pesan lama tanpa waktu" },
      {
        id: "invalid",
        sender: "agent",
        text: "Pesan dengan waktu rusak",
        timestamp: "invalid",
      },
    ],
  };
  const apiMocks = mocks().map((mock) =>
    mock.path === `/api/v1/ketik/history/${session.id}`
      ? {
          ...mock,
          body: {
            success: true,
            data: { ...session, previousFinalScore: null },
          },
        }
      : mock,
  );
  const audit = await openHermeticShell(page, {
    path: `/ketik?sesi=${session.id}&tahap=telaah`,
    apiMocks,
    waitForUrl: /\/ketik/,
  });
  for (const [index, timestamp] of [
    "2026-06-09T03:04:07.000Z",
    "2026-06-09T03:06:49.000Z",
  ].entries()) {
    const time = page.getByTestId(`ketik-message-${index + 1}`).locator("time");
    await expect(time).toBeVisible();
    await expect(time).toHaveAttribute("datetime", timestamp);
    const expected = await page.evaluate(
      (value) =>
        new Date(value).toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      timestamp,
    );
    await expect(time).toHaveText(expected);
  }
  await expect(
    page.getByTestId("ketik-message-2").getByText("Respons agen: 2 mnt 42 dtk"),
  ).toBeVisible();
  // A message without a valid time has no response gap, and neither has
  // the one after it.
  for (const number of [1, 3, 4]) {
    await expect(
      page.getByTestId(`ketik-message-${number}`).getByText(/^Respons /),
    ).toHaveCount(0);
  }
  for (const number of [3, 4]) {
    await expect(page.getByTestId(`ketik-message-${number}`)).toBeAttached();
    await expect(
      page.getByTestId(`ketik-message-${number}`).locator("time"),
    ).toHaveCount(0);
  }
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    // Di HP percakapan dibuka lewat tombolnya.
    if (width < 1024)
      await page
        .getByRole("button", { name: "Percakapan", exact: true })
        .click();
    await page.getByTestId("ketik-message-1").scrollIntoViewIfNeeded();
    await expect(
      page.getByTestId("ketik-message-1").locator("time"),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`review-times-${width}.png`),
      fullPage: true,
    });
  }
  expectHermetic(audit);
});

test("Telaah shows agent and consumer response times between turns", async ({
  page,
}, info) => {
  const at = (time: string) => `2026-06-09T${time}.000Z`;
  const session = {
    ...history[204],
    messages: [
      {
        id: "a1",
        sender: "agent",
        text: "Selamat pagi",
        timestamp: at("03:00:00"),
      },
      {
        id: "c1",
        sender: "consumer",
        text: "Pagi, kak",
        timestamp: at("03:00:12"),
      },
      {
        id: "c2",
        sender: "consumer",
        text: "Tagihan dobel",
        timestamp: at("03:00:12"),
      },
      {
        id: "a2",
        sender: "agent",
        text: "Baik, saya cek",
        timestamp: at("03:01:05"),
      },
      {
        id: "a3",
        sender: "agent",
        text: "Mohon ditunggu",
        timestamp: at("03:01:30"),
      },
      { id: "c3", sender: "consumer", text: "Oke", timestamp: at("03:02:00") },
      {
        id: "a4",
        sender: "agent",
        text: "Sudah saya cek",
        timestamp: at("04:03:10"),
      },
    ],
  };
  const apiMocks = mocks().map((mock) =>
    mock.path === `/api/v1/ketik/history/${session.id}`
      ? {
          ...mock,
          body: {
            success: true,
            data: { ...session, previousFinalScore: null },
          },
        }
      : mock,
  );
  const audit = await openHermeticShell(page, {
    path: `/ketik?sesi=${session.id}&tahap=telaah`,
    apiMocks,
    waitForUrl: /\/ketik/,
  });
  const gaps: Record<number, string | null> = {
    1: null,
    2: "Respons konsumen: 12 dtk",
    3: null,
    4: "Respons agen: 53 dtk",
    5: null,
    6: "Respons konsumen: 30 dtk",
    7: "Respons agen: 1 jam 01 mnt 10 dtk",
  };
  for (const [number, gap] of Object.entries(gaps)) {
    const message = page.getByTestId(`ketik-message-${number}`);
    await expect(message).toBeAttached();
    if (gap)
      await expect(message.getByText(gap, { exact: true })).toBeVisible();
    else await expect(message.getByText(/^Respons /)).toHaveCount(0);
  }
  await expect(
    page.getByText(
      "Respons konsumen termasuk jeda simulasi dan waktu AI menyusun balasan.",
    ),
  ).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`review-response-gaps-${width}.png`),
      fullPage: true,
    });
  }
  expectHermetic(audit);
});

test("server pages, search, replay and full filtered CSV have honest progress/failure states", async ({
  page,
}, info) => {
  const audit = await openHermeticShell(page, {
    path: "/ketik/history",
    apiMocks: mocks(),
  });
  const { requests, control } = await dynamicPages(page);
  await page.reload();
  const table = page.getByRole("table", { name: "Daftar sesi KETIK" });
  await expect(table.getByRole("row")).toHaveCount(21);
  await page.getByRole("button", { name: "Berikutnya", exact: true }).click();
  await expect(table).toContainText("Latihan 20");
  await page.getByRole("button", { name: "Sebelumnya", exact: true }).click();
  await expect(table).toContainText("Latihan 0");
  const trigger = page.getByRole("button", {
    name: "Putar ulang Latihan 0",
    exact: true,
  });
  await trigger.click();
  await expect(page.getByRole("dialog")).toContainText("Transkrip sesi 0");
  const replayTime = page.getByRole("dialog").locator("time").first();
  await expect(replayTime).toBeVisible();
  const replayIso = await replayTime.getAttribute("datetime");
  await expect(replayTime).toHaveText(
    await page.evaluate(
      (value) =>
        new Date(value ?? "").toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      replayIso,
    ),
  );
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  control.slowSearch = true;
  await page.getByRole("searchbox").fill("Latihan 2");
  await page.getByRole("searchbox").fill("Latihan 204");
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Latihan 204");
  await page.getByRole("searchbox").fill("");
  await expect(table.getByRole("row")).toHaveCount(21);
  control.failExport = true;
  let downloads = 0;
  page.on("download", () => {
    downloads++;
  });
  await page.getByRole("button", { name: "Unduh CSV", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("CSV belum bisa diunduh");
  expect(downloads).toBe(0);
  control.failExport = false;
  control.exportTooLarge = true;
  await page.getByRole("button", { name: "Unduh CSV", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("CSV belum bisa diunduh");
  expect(downloads).toBe(0);
  control.exportTooLarge = false;
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh CSV", exact: true }).click();
  const download = await downloadEvent;
  const csv = await readFile((await download.path())!, "utf8");
  expect(csv.split("\r\n")).toHaveLength(206);
  expect(csv).toContain('"Latihan 204"');
  expect(requests.some((r) => r.includes("cursor=200"))).toBe(true);
  await page.getByRole("button", { name: /^Gagal/ }).click();
  await expect(table).not.toContainText("Latihan 0");
  const filteredDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Unduh CSV", exact: true }).click();
  expect(
    (await readFile((await (await filteredDownload).path())!, "utf8")).split(
      "\r\n",
    ),
  ).toHaveLength(103);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: info.outputPath(`history-${width}.png`),
      fullPage: true,
    });
    const pager = page.getByRole("navigation", { name: "Halaman riwayat" });
    await pager.scrollIntoViewIfNeeded();
    for (const button of await pager.getByRole("button").all())
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({
      path: info.outputPath(`history-pager-${width}.png`),
    });
  }
  expectHermetic(audit);
});

test(
  "account changes clear prior history counts and replay while the next account loads",
  { tag: "@dev-server" },
  async ({ page }) => {
    await openHermeticShell(page, {
      path: "/ketik/history",
      apiMocks: mocks(),
    });
    await dynamicPages(page);
    await page.reload();
    await expect(
      page.getByText("205 sesi · belum ada yang ditelaah", { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Putar ulang Latihan 0", exact: true })
      .click();
    await expect(page.getByRole("dialog")).toBeVisible();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/v1/ketik/history?*", async (route) => {
      await gate;
      await route.fulfill({
        json: {
          success: true,
          data: {
            items: [],
            total: 0,
            nextCursor: null,
            counts: {
              all: 0,
              completed: 0,
              running: 0,
              failed: 0,
              not_started: 0,
            },
            reviewedCount: 0,
            averageScore: null,
          },
        },
      });
    });
    try {
      await page.evaluate(async () => {
        const path = "/src/store/authStore.ts";
        const { useAuthStore } = await import(path);
        const state = useAuthStore.getState();
        state.setSession({
          ...state.session,
          user: { ...state.session.user, id: "account-2" },
        });
      });
      await expect(page.getByRole("dialog")).toBeHidden();
      await expect(
        page.getByText("Memuat riwayat…", { exact: true }),
      ).toBeAttached();
      await expect(
        page.getByText("205 sesi · belum ada yang ditelaah", { exact: true }),
      ).toBeHidden();
    } finally {
      release();
    }
    await expect(
      page.getByText("Belum ada sesi latihan", { exact: true }),
    ).toBeVisible();
  },
);

test("search waits for typing to pause before querying the server", async ({
  page,
}) => {
  const audit = await openHermeticShell(page, {
    path: "/ketik/history",
    apiMocks: mocks(),
  });
  const { requests } = await dynamicPages(page);
  await page.reload();
  const table = page.getByRole("table", { name: "Daftar sesi KETIK" });
  await expect(table.getByRole("row")).toHaveCount(21);
  const searches = () =>
    requests.filter((r) => /[?&]q=[^&]/.test(r) && !r.includes("limit=100"));

  await page.getByRole("searchbox").pressSequentially("Latihan 204", {
    delay: 40,
  });
  await expect(table.getByRole("row")).toHaveCount(2);
  await expect(table).toContainText("Latihan 204");

  // One query for the finished word, not one per keystroke.
  expect(searches()).toHaveLength(1);
  expect(searches()[0]).toContain("q=Latihan+204");
  expectHermetic(audit);
});

test("late replay detail cannot replace the newly selected session", async ({
  page,
}) => {
  test.setTimeout(60000);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let started = false;
  const oldPath = `/api/v1/ketik/history/${history[0].id}`;
  const audit = await openHermeticShell(page, {
    path: "/ketik/history",
    apiMocks: mocks(),
    beforeNavigate: async () => {
      await dynamicPages(page);
      await page.route(`**${oldPath}`, async (route) => {
        started = true;
        await gate;
        await route.fulfill({ json: { success: true, data: history[0] } });
      });
    },
  });
  try {
    await page
      .getByRole("button", { name: "Putar ulang Latihan 0", exact: true })
      .click();
    await expect.poll(() => started).toBe(true);
    await page
      .getByRole("button", { name: "Putar ulang Latihan 1", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByText("Transkrip sesi 1", { exact: true }),
    ).toBeVisible();
    const response = page.waitForResponse(
      (res) => new URL(res.url()).pathname === oldPath,
    );
    release();
    await (await response).finished();
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(
      dialog.getByText("Transkrip sesi 1", { exact: true }),
    ).toBeVisible();
    await expect(
      dialog.getByText("Transkrip sesi 0", { exact: true }),
    ).toBeHidden();
    expectHermetic(audit);
  } finally {
    release();
  }
});
