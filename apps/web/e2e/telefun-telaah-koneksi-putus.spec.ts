import { reviewAction } from "./helpers/reviewActions";
/**
 * Telefun — tahap Telaah saat nasib permintaan penilaian tidak diketahui
 * (hermetic). Koneksi yang putus atau respons yang tidak terbaca bukan telaah
 * gagal: halaman menanyakan keadaan sebenarnya ke server, tidak pernah
 * mengirim ulang permintaan berbayar, dan hasil lama tetap terlihat.
 */

import { expect, test, type Page } from "@playwright/test";
import { APP_ORIGIN, expectHermetic } from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import {
  FAILED_ROW,
  FULL_HISTORY,
  REVIEWED_ROW,
  annotatedAssessment,
  voiceAssessment,
  type TelefunRow,
} from "./helpers/telefunFixtures";
import { openTelaah } from "./helpers/telefunFlowHarness";

type ServerRow = TelefunRow & {
  scoring_claimed_at?: string;
  scoring_completed_at?: string;
};
type PostReply = "aborted" | { status: number; json?: unknown; html?: string };

const OLD_RESULT: ServerRow = {
  ...REVIEWED_ROW,
  scoring_claimed_at: "2026-12-01T03:00:00.000Z",
  scoring_completed_at: "2026-12-01T03:01:30.000Z",
};
const RERUNNING: ServerRow = {
  ...OLD_RESULT,
  scoring_status: "processing",
  scoring_claimed_at: "2026-12-02T03:00:00.000Z",
};
const NEW_RESULT: ServerRow = {
  ...RERUNNING,
  scoring_status: "completed",
  scoring_completed_at: "2026-12-02T03:01:30.000Z",
  score: 8.3,
  voice_assessment: annotatedAssessment({ overall: 8.3 }),
};
/** Telaah ulang gagal: server mengembalikan status selesai dengan hasil lama. */
const OLD_KEPT: ServerRow = { ...RERUNNING, scoring_status: "completed" };
/** Pekerja scoring menutup klaim basi dengan hasil lama dan waktu selesai baru. */
const OLD_SAVED_AGAIN: ServerRow = {
  ...OLD_KEPT,
  scoring_completed_at: "2026-12-02T03:12:00.000Z",
};

const FIRST_RESULT: ServerRow = {
  ...FAILED_ROW,
  score: 8.1,
  scoring_status: "completed",
  voice_assessment: voiceAssessment({ overall: 8.1 }),
};

/**
 * Buka Telaah dengan server tiruan yang keadaannya bisa diganti di tengah tes.
 * `row = "unreachable"` memutus pembacaan status.
 */
async function openWithServer(page: Page, start: ServerRow, reply: PostReply) {
  const server = {
    row: start as ServerRow | "unreachable",
    /** Keadaan server sesudah menerima POST; kosong = tidak berubah. */
    afterPost: undefined as ServerRow | "unreachable" | undefined,
    posts: 0,
    reads: 0,
  };
  const audit = await openTelaah(
    page,
    start,
    [
      {
        method: "GET",
        path: `/api/v1/telefun/history/${start.id}`,
        body: { success: true, data: start },
      },
    ],
    FULL_HISTORY.map((item) => (item.id === start.id ? start : item)),
  );
  // Route terakhir didahulukan Playwright, jadi menggantikan mock di atas.
  await page.route(`**/api/v1/telefun/history/${start.id}`, async (route) => {
    server.reads += 1;
    if (server.row === "unreachable") return route.abort("connectionfailed");
    return route.fulfill({ json: { success: true, data: server.row } });
  });
  await page.route(
    new RegExp(`/api/v1/telefun/score/${start.id}(/rerun)?$`),
    async (route) => {
      server.posts += 1;
      if (server.afterPost) server.row = server.afterPost;
      if (reply === "aborted") return route.abort("connectionreset");
      return reply.html
        ? route.fulfill({
            status: reply.status,
            contentType: "text/html",
            body: reply.html,
          })
        : route.fulfill({ status: reply.status, json: reply.json });
    },
  );
  return {
    server,
    audit,
    result: page.getByRole("region", { name: "Hasil telaah" }),
  };
}

type Opened = Awaited<ReturnType<typeof openWithServer>>;

async function startRerun(page: Page, { result }: Opened) {
  await expect(result.getByTestId("telefun-voice-score")).toHaveText("7,6", {
    timeout: 20000,
  });
  await (await reviewAction(page, "Telaah ulang")).click();
  await page
    .getByRole("dialog", { name: "Telaah ulang panggilan ini?" })
    .getByRole("button", { name: "Telaah ulang" })
    .click();
}

async function startAnalysis({ result, server }: Opened) {
  const button = result.getByRole("button", { name: "Telaah ulang" });
  await expect(button).toBeVisible({ timeout: 20000 });
  server.reads = 0;
  await button.click();
}

const score = ({ result }: Opened) => result.getByTestId("telefun-voice-score");

test.describe("Telefun Telaah: koneksi putus (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  test("telaah ulang: koneksi putus tetapi server selesai, hasil baru tampil", async ({
    page,
  }) => {
    const opened = await openWithServer(page, OLD_RESULT, "aborted");
    opened.server.afterPost = NEW_RESULT;
    await startRerun(page, opened);
    await expect(score(opened)).toHaveText("8,3");
    await expect(opened.result.getByRole("alert")).toHaveCount(0);
    expect(opened.server.posts).toBe(1);
    expectHermetic(opened.audit);
  });

  test(
    "telaah ulang: koneksi putus saat server masih bekerja, hasil lama tetap tampil sampai yang baru siap",
    { tag: "@hp" },
    async ({ page }) => {
      const opened = await openWithServer(page, OLD_RESULT, "aborted");
      opened.server.afterPost = RERUNNING;
      await startRerun(page, opened);
      const wait = opened.result.getByRole("status", {
        name: "Telaah ulang berjalan",
      });
      const check = opened.result.getByRole("button", {
        name: "Periksa status",
      });
      await expect(check).toBeVisible();
      await expect(wait).toBeVisible();
      await expect(score(opened)).toHaveText("7,6");
      await expect(opened.result.getByRole("alert")).toHaveCount(0);
      await page.screenshot({
        path: test.info().outputPath("telaah-ulang-menunggu.png"),
      });

      // Pemantau yang ada mengambil hasilnya tanpa tombol ditekan.
      opened.server.row = NEW_RESULT;
      await expect(score(opened)).toHaveText("8,3", { timeout: 15000 });
      await expect(wait).toHaveCount(0);
      expect(opened.server.posts).toBe(1);
      expectHermetic(opened.audit);
    },
  );

  for (const [title, row] of [
    ["server mempertahankan hasil lama", OLD_KEPT],
    ["pekerja menyimpan lagi hasil lama", OLD_SAVED_AGAIN],
  ] as const) {
    test(`telaah ulang: ${title}, tidak disebut berhasil`, async ({ page }) => {
      const opened = await openWithServer(page, OLD_RESULT, {
        status: 502,
        html: "<html><body>Bad Gateway</body></html>",
      });
      opened.server.afterPost = row;
      await startRerun(page, opened);
      const notice = opened.result.getByRole("alert");
      await expect(notice).toContainText("Telaah ulang belum berhasil");
      await expect(notice).toContainText("Hasil sebelumnya tetap ditampilkan");
      await expect(score(opened)).toHaveText("7,6");
      expect(opened.server.reads).toBeGreaterThan(0);
      expect(opened.server.posts).toBe(1);
      expectHermetic(opened.audit);
    });
  }

  test("telaah ulang: respons sukses tidak terbaca, keadaan server yang tampil", async ({
    page,
  }) => {
    const opened = await openWithServer(page, OLD_RESULT, {
      status: 200,
      json: { success: true, data: { score: "tidak terbaca" } },
    });
    opened.server.afterPost = OLD_KEPT;
    await startRerun(page, opened);
    await expect(opened.result.getByRole("alert")).toContainText(
      "Telaah ulang belum berhasil",
    );
    await expect(score(opened)).toHaveText("7,6");
    expectHermetic(opened.audit);
  });

  test("telaah ulang: kegagalan yang jelas dari server langsung tampil tanpa bertanya lagi", async ({
    page,
  }) => {
    const opened = await openWithServer(page, OLD_RESULT, {
      status: 502,
      json: {
        success: false,
        error: {
          code: "RERUN_FAILED",
          message: "Telaah ulang belum berhasil.",
          details: { previousKept: true },
        },
      },
    });
    await startRerun(page, opened);
    await expect(opened.result.getByRole("alert")).toContainText(
      "Telaah ulang belum berhasil",
    );
    await expect(score(opened)).toHaveText("7,6");
    expect(opened.server.reads).toBe(0);
    expectHermetic(opened.audit);
  });

  test(
    "telaah ulang: status tidak bisa diperiksa, bukan berhasil dan bukan gagal",
    { tag: "@hp" },
    async ({ page }) => {
      const opened = await openWithServer(page, OLD_RESULT, "aborted");
      opened.server.afterPost = "unreachable";
      await startRerun(page, opened);
      const notice = opened.result.getByRole("alert");
      await expect(notice).toContainText(
        "Status telaah ulang belum bisa diperiksa",
      );
      await expect(notice).toContainText("Hasil sebelumnya tetap ditampilkan");
      await expect(notice).not.toContainText("belum berhasil");
      await expect(score(opened)).toHaveText("7,6");
      await expect(await reviewAction(page, "Telaah ulang")).toBeDisabled();
      await page.keyboard.press("Escape");
      await page.screenshot({
        path: test.info().outputPath("telaah-ulang-status-tidak-diketahui.png"),
      });

      opened.server.row = NEW_RESULT;
      await notice.getByRole("button", { name: "Periksa status" }).click();
      await expect(score(opened)).toHaveText("8,3");
      await expect(notice).toHaveCount(0);
      expect(opened.server.posts).toBe(1);
      expectHermetic(opened.audit);
    },
  );

  test("telaah pertama: koneksi putus tetapi server selesai, skor tampil", async ({
    page,
  }) => {
    const opened = await openWithServer(page, FAILED_ROW, "aborted");
    opened.server.afterPost = FIRST_RESULT;
    await startAnalysis(opened);
    await expect(score(opened)).toHaveText("8,1");
    expect(opened.server.posts).toBe(1);
    expectHermetic(opened.audit);
  });

  test("telaah pertama: koneksi putus saat server masih menilai, halaman menunggu sampai skor ada", async ({
    page,
  }) => {
    const opened = await openWithServer(page, FAILED_ROW, "aborted");
    opened.server.afterPost = { ...FAILED_ROW, scoring_status: "processing" };
    await startAnalysis(opened);
    await expect(
      opened.result.getByRole("button", { name: "Periksa status" }),
    ).toBeVisible();
    await expect(
      opened.result.getByRole("heading", { name: "Sedang ditelaah" }),
    ).toBeVisible();
    await expect(opened.result.getByRole("alert")).toHaveCount(0);

    opened.server.row = FIRST_RESULT;
    await expect(score(opened)).toHaveText("8,1", { timeout: 15000 });
    expect(opened.server.posts).toBe(1);
    expectHermetic(opened.audit);
  });

  test("telaah pertama: respons sukses tidak terbaca, hasil diambil dari server", async ({
    page,
  }) => {
    const opened = await openWithServer(page, FAILED_ROW, {
      status: 200,
      json: { success: true, data: {} },
    });
    opened.server.afterPost = FIRST_RESULT;
    await startAnalysis(opened);
    await expect(score(opened)).toHaveText("8,1");
    expectHermetic(opened.audit);
  });

  test("telaah pertama: kegagalan yang jelas dari server langsung tampil tanpa bertanya lagi", async ({
    page,
  }) => {
    const opened = await openWithServer(page, FAILED_ROW, {
      status: 500,
      json: {
        success: false,
        error: {
          code: "ANALYSIS_ERROR",
          message: "Gagal melakukan analisis suara.",
        },
      },
    });
    await startAnalysis(opened);
    await expect(
      page.getByText("Telaah belum berhasil. Coba lagi beberapa saat lagi."),
    ).toBeVisible();
    await expect(opened.result.getByRole("alert")).toContainText(
      "Telaah belum berhasil",
    );
    expect(opened.server.reads).toBe(0);
    expectHermetic(opened.audit);
  });

  test("telaah pertama: status tidak bisa diperiksa, lalu Periksa status memuat hasil", async ({
    page,
  }) => {
    const opened = await openWithServer(page, FAILED_ROW, "aborted");
    opened.server.afterPost = "unreachable";
    await startAnalysis(opened);
    const notice = opened.result.getByRole("alert");
    await expect(notice).toContainText("Status telaah belum bisa diperiksa");
    await expect(notice).not.toContainText("belum berhasil");
    await expect(
      opened.result.getByRole("button", { name: "Telaah ulang" }),
    ).toHaveCount(0);

    opened.server.row = FIRST_RESULT;
    await notice.getByRole("button", { name: "Periksa status" }).click();
    await expect(score(opened)).toHaveText("8,1");
    expect(opened.server.posts).toBe(1);
    expectHermetic(opened.audit);
  });
});
