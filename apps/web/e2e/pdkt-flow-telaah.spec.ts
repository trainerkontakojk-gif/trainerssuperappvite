/**
 * PDKT — landing + modal workspace (hermetic).
 *
 * Modul terbesar tanpa E2E (plan 025 Wave 3, spec #10–#12). Semua `/api` dimock;
 * mutasi data nyata tetap milik spec backend loopback.
 *
 * Fixture memakai `data: null` / `[]`, yaitu keadaan pengguna baru tanpa
 * settings tersimpan — bentuk yang sama dengan yang diasumsikan unit test
 * `pdkt-landing` (`useApi` mengembalikan `data: null`). Handler asli juga
 * membalas `null` saat `readPdktSettings` tidak menemukan settings.
 */

import { expect, test } from "@playwright/test";
import {
  APP_ORIGIN,
  expectHermetic,
  waitForMockedApi,
} from "./helpers/hermeticShell";
import { assertLocalDevOnlyTargetAt as assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { findLowContrastText, setDocumentTheme } from "./helpers/textContrast";
import { findTextBelowFloor } from "./helpers/typographyFloor";
import type { SessionHistory } from "../src/routes/pdkt/utils/sessionHistory";
import {
  REPLIED_MAIL,
  EVALUATED_HISTORY,
  pdktMocks,
  workspaceMarker,
  openWorkspace,
  stageNav,
} from "./helpers/pdktFlowHarness";

test.describe("PDKT (hermetic)", () => {
  test.beforeAll(async () => {
    await assertLocalDevOnlyTarget(APP_ORIGIN);
  });

  test("bukti Telaah responsif", { tag: "@hp" }, async ({ page }) => {
    const audit = await openWorkspace(
      page,
      pdktMocks(EVALUATED_HISTORY, [REPLIED_MAIL]),
    );
    await workspaceMarker(page).click();
    await page
      .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
      .click();
    await page.getByRole("button", { name: "Lihat telaah" }).click();
    await waitForMockedApi(audit, [`/pdkt/mailbox/${REPLIED_MAIL.list.id}`]);

    const source = page.getByRole("region", {
      name: "Bukti email",
      exact: true,
    });
    const menu = page.getByRole("button", { name: "Aksi lain", exact: true });
    await expect(page.getByTestId("pdkt-review-score")).toHaveText("85");
    await expect(menu).toBeVisible();
    const mobile = (page.viewportSize()?.width ?? 0) < 1024;
    if (mobile) {
      await expect(source).toBeHidden();
      const trigger = page.getByRole("button", { name: "Email", exact: true });
      expect((await trigger.boundingBox())?.height).toBeGreaterThanOrEqual(44);
      await trigger.press("Enter");
      const sheet = page.getByRole("dialog", { name: "Bukti email" });
      await expect(sheet).toBeVisible();
      await expect(
        sheet.getByRole("button", { name: "Tutup", exact: true }),
      ).toBeFocused();
      await sheet
        .getByRole("button", { name: "Email konsumen", exact: true })
        .click();
      await expect(
        sheet.getByRole("region", { name: "Email konsumen" }),
      ).toContainText(REPLIED_MAIL.detail.inbound_email.body);
      await setDocumentTheme(page, "dark");
      await page.screenshot({
        path: test.info().outputPath("bukti-gelap.png"),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await expect(trigger).toBeFocused();
    } else {
      await expect(source).toBeVisible();
      await menu.press("Tab");
      await expect(source.locator(":focus")).toHaveCount(1);
    }
    await setDocumentTheme(page, "light");
    await expectHermetic(audit);
  });

  test("tahap Telaah: skor, rincian, catatan bernomor, dan contoh balasan", async ({
    page,
  }) => {
    const runtimeErrors: string[] = [];
    page.on("pageerror", (error) => runtimeErrors.push(error.message));
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        !message.text().includes("net::ERR_FAILED")
      )
        runtimeErrors.push(message.text());
    });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const reply = "Terima kasih, kami cek transaksinya.";
    const matchedQuote = "kami cek transaksinya";
    const start = reply.indexOf(matchedQuote);
    const inboundBody =
      "Saldo terpotong tetapi transaksi gagal.\n\nKapan saldo kembali? Mohon nomor tiket.";
    const consumerPoints = [
      {
        quote: "Kapan saldo kembali?",
        summary: "Waktu pengembalian saldo",
        status: "partial",
        reason: "Belum ada batas waktu.",
        start: inboundBody.indexOf("Kapan"),
        end: inboundBody.indexOf("Kapan") + "Kapan saldo kembali?".length,
        replyQuote: "kami",
        replyEnd: start + 4,
      },
      {
        quote: "Saldo terpotong tetapi transaksi gagal.",
        summary: "Transaksi gagal",
        status: "answered",
        reason: null,
        start: 0,
        end: "Saldo terpotong tetapi transaksi gagal.".length,
        replyQuote: "kami",
        replyEnd: start + 4,
      },
      {
        quote: "Mohon nomor tiket.",
        summary: "Nomor tiket pengaduan",
        status: "unanswered",
        reason: "Nomor tiket belum diberikan.",
        start: inboundBody.indexOf("Mohon"),
        end: inboundBody.length,
        replyQuote: null,
        replyEnd: null,
      },
      {
        quote: "Mohon status laporan.",
        summary: "Status laporan",
        status: "unanswered",
        reason: "Status belum diberikan.",
        start: null,
        end: null,
        replyQuote: null,
        replyEnd: null,
      },
    ];
    const base = EVALUATED_HISTORY[0].evaluation as Record<string, unknown>;
    const history = [
      {
        ...EVALUATED_HISTORY[0],
        evaluation: {
          ...base,
          consumerPoints,
          scoreBreakdown: {
            recipientDirectionScore: 90,
            normativeResponseScore: 70,
            clarityScore: 85,
            typoScore: 88,
            templateComplianceScore: 82,
          },
          edu: {
            dimensionTips: {
              normative: "Tuliskan batas waktu tindak lanjut.",
              clarity: "Pecah kalimat panjang meski skor kejelasan tinggi.",
            },
            dimensionExplanations: {
              clarity: {
                reason:
                  "Pembuka jelas tetapi kalimat tindak lanjut terlalu panjang.",
                quote: matchedQuote,
              },
            },
            actionItems: [
              {
                dimension: "normative",
                text: "Sebut kanal pengaduan resmi.",
                example: "Silakan hubungi 157.",
                quote: matchedQuote,
                priorityRank: 1,
              },
              {
                dimension: "clarity",
                text: "Pecah kalimat pembuka.",
                priorityRank: 2,
              },
            ],
            suggestedRewrite: {
              body: "Terima kasih, kami cek transaksi Ibu.",
              highlights: ["transaksi Ibu"],
            },
          },
          expectedAnswerAlignment: {
            category: "Hampir sesuai",
            reason: "Solusi benar tetapi tanpa batas waktu.",
          },
          annotations: [
            {
              quote: matchedQuote,
              dimension: "normative",
              note: "Tambahkan pengantar sebelum masuk ke topik transaksi.",
              kind: "transition",
              example: "Selanjutnya, terkait transaksi Ibu, …",
              start,
              end: start + matchedQuote.length,
            },
            {
              quote: "nomor tiket pengaduan",
              dimension: "clarity",
              note: "Tambahkan nomor tiket supaya konsumen bisa menindaklanjuti.",
              start: null,
              end: null,
            },
          ],
        },
      },
    ] as unknown as SessionHistory[];
    const reviewedMail = {
      ...REPLIED_MAIL,
      detail: {
        ...REPLIED_MAIL.detail,
        inbound_email: {
          ...REPLIED_MAIL.detail.inbound_email,
          body: inboundBody,
        },
      },
    };
    const audit = await openWorkspace(page, pdktMocks(history, [reviewedMail]));

    await workspaceMarker(page).click();
    await page
      .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
      .click();
    await page.getByRole("button", { name: "Lihat telaah" }).click();
    await waitForMockedApi(audit, [`/pdkt/mailbox/${REPLIED_MAIL.list.id}`]);

    await expect(
      page.getByText("Balasan untuk Rina", { exact: true }),
    ).toBeVisible({ timeout: 20000 });
    await expect(
      page.getByRole("heading", { name: "Kotak masuk" }),
    ).toHaveCount(0);
    await expect(stageNav(page).locator('[aria-current="step"]')).toHaveText(
      /Telaah/,
    );

    const summary = page.getByRole("region", { name: "Ringkasan skor" });
    await expect(summary.getByTestId("pdkt-review-score")).toHaveText("85");
    const result = page.getByRole("region", {
      name: "Hasil telaah",
      exact: true,
    });
    const main = result.getByRole("region", { name: "Perbaiki ini dulu" });
    await expect(main).toContainText("Sebut kanal pengaduan resmi.");
    await expect(main).toContainText("Silakan hubungi 157.");
    await expect(main).toContainText("Kualitas OJK");
    await expect(main).toContainText("Pecah kalimat pembuka.");
    // Langkah perbaikan menunjuk kalimatnya di balasan tanpa perlu menggulir
    // mencari sendiri; langkah tanpa kutipan tidak diberi tautan.
    await expect(main).toContainText(`Di balasan Anda: “${matchedQuote}”`);
    await expect(
      main.getByRole("link", { name: "Lihat kalimat ini di balasan" }),
    ).toHaveCount(1);
    await expect(result).toContainText(
      "Kesesuaian dengan kunci jawaban: Hampir sesuai",
    );
    await expect(summary).toContainText("3 menit 45 detik");

    const breakdown = result.getByRole("list", { name: "Skor per aspek" });
    const rows = breakdown.getByRole("listitem");
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText("Arah penerima");
    await expect(rows.nth(0)).toContainText("90");
    await expect(breakdown.getByText("Perlu perbaikan")).toHaveCount(1);
    await expect(rows.nth(1)).toContainText("Perlu perbaikan");
    await expect(rows.nth(1)).toContainText(
      "Tuliskan batas waktu tindak lanjut.",
    );
    await expect(breakdown.locator("details[open]")).toHaveCount(0);
    await rows.nth(1).locator("summary").click();
    await rows.nth(2).locator("summary").click();
    await rows.nth(0).locator("summary").click();
    await expect(rows.nth(2)).toContainText(
      "Pecah kalimat panjang meski skor kejelasan tinggi.",
    );
    await expect(rows.nth(2)).toContainText(
      "Pembuka jelas tetapi kalimat tindak lanjut terlalu panjang.",
    );
    await expect(rows.nth(2)).toContainText(matchedQuote);
    await expect(rows.nth(0)).toContainText(
      "Alasan penilaian dengan kutipan belum tersedia",
    );
    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      expect(
        await findLowContrastText(breakdown, {
          selector: "p, span, blockquote, h3",
          leafOnly: true,
        }),
      ).toEqual([]);
    }
    await breakdown.screenshot({
      path: test.info().outputPath("pdkt-score-explanations.png"),
    });

    const answer = page.getByRole("region", { name: "Balasan Anda" });
    const marks = answer.locator("mark");
    await expect(marks).toHaveCount(1);
    await expect(marks.first()).toHaveText(`${matchedQuote}1`);
    await expect(answer).toContainText("Terima kasih,");

    const fixes = main.getByRole("list", { name: "Catatan pada balasan" });
    const notes = fixes.getByRole("listitem");
    await expect(notes).toHaveCount(2);
    await expect(notes.nth(0)).toContainText(
      "Tambahkan pengantar sebelum masuk ke topik transaksi.",
    );
    await expect(notes.nth(1)).toContainText("Tidak ditandai di balasan");
    await expect(notes.nth(0)).toContainText("Kalimat penghubung");
    await expect(notes.nth(0)).toContainText(
      "Kalimat yang lebih tepat“Selanjutnya, terkait transaksi Ibu, …”",
    );

    // Penanda dan catatan saling tertaut; pembaca layar mendengar "catatan 1",
    // bukan angka yang menempel di kata terakhir.
    const markLink = answer.getByRole("link", { name: "Lihat catatan 1" });
    // Lompatan hanya menggulir area Telaah; kerangka aplikasi di atasnya
    // (overflow tersembunyi, tidak bisa digulir balik) tidak boleh bergeser.
    // Layar pendek memaksa lompatan benar-benar menggulir.
    const viewport = page.viewportSize();
    await page.setViewportSize({ width: 1280, height: 560 });
    const shiftedShell = () =>
      summary.evaluate((el) => {
        const shifted: string[] = [];
        let node: Element | null = el.closest("[data-review-scroll]");
        if (!node) return ["data-review-scroll tidak ada"];
        for (node = node.parentElement; node; node = node.parentElement) {
          if (node.scrollTop !== 0)
            shifted.push(`${node.tagName}.${node.className}`);
        }
        if (window.scrollY !== 0) shifted.push("window");
        return shifted;
      });
    await main
      .getByRole("link", { name: "Lihat kalimat ini di balasan" })
      .click();
    await expect(markLink).toBeFocused();
    expect(await shiftedShell()).toEqual([]);
    await markLink.click();
    await expect(notes.nth(0).locator("details")).toHaveAttribute("open", "");
    await expect(notes.nth(0).locator("summary")).toBeFocused();
    expect(await shiftedShell()).toEqual([]);
    await expect(fixes.getByRole("link")).toHaveCount(1);
    await fixes
      .getByRole("link", { name: `Di balasan Anda “${matchedQuote}”` })
      .click();
    await expect(markLink).toBeFocused();
    expect(await shiftedShell()).toEqual([]);
    if (viewport) await page.setViewportSize(viewport);

    const comparison = page.getByRole("region", {
      name: "Bukti email",
      exact: true,
    });
    const tab = (name: string) =>
      comparison.getByRole("button", { name, exact: true });
    await tab("Email konsumen").click();
    const consumer = comparison.getByRole("region", { name: "Email konsumen" });
    await expect(consumer).toContainText(
      "Saldo terpotong tetapi transaksi gagal.",
    );
    await expect(answer).toBeHidden();
    const points = page.getByRole("region", {
      name: "Pertanyaan konsumen",
      exact: true,
    });
    const pointRows = points.getByRole("listitem");
    await expect(consumer.locator("mark")).toHaveCount(3);
    await expect(pointRows).toHaveCount(4);
    await expect(points).toContainText("1 dari 4 terjawab");
    await expect(pointRows.nth(0)).toContainText("Belum terjawab");
    await expect(pointRows.nth(1)).toContainText("Tidak ditandai di email");
    await expect(pointRows.nth(2)).toContainText("Sebagian");
    const answeredPoint = pointRows.nth(3);
    await expect(answeredPoint).toContainText("Terjawab");
    // Paragraf email tetap seperti sebelum ditelaah (EmailBody: satu <p> per
    // paragraf, leading-6 = 21px pada root 14px); status tidak hanya
    // dibedakan lewat warna.
    await expect(consumer.locator("p")).toHaveCount(2);
    await expect(consumer.locator("p").first()).toHaveCSS(
      "line-height",
      "21px",
    );
    expect(
      await consumer
        .locator("mark")
        .evaluateAll((els) =>
          els.map((el) => getComputedStyle(el).textDecorationStyle),
        ),
    ).toEqual(["solid", "dashed", "dotted"]);
    for (const row of await pointRows.all())
      await row.locator("summary").click();
    const pointListSizes = await points.getByRole("link").evaluateAll((els) =>
      els.map((el) => ({
        width: (el as HTMLElement).offsetWidth,
        height: (el as HTMLElement).offsetHeight,
      })),
    );
    expect(pointListSizes.length).toBeGreaterThan(0);
    expect(
      pointListSizes.filter(({ width, height }) => width < 44 || height < 44),
    ).toEqual([]);
    // Label huruf di dalam teks tidak merenggangkan baris, tetapi area
    // sentuhnya tetap 44px: keempat sudut kotak 44px mengenai link-nya.
    for (const tabName of ["Email konsumen", "Balasan Anda"]) {
      await tab(tabName).click();
      const links =
        tabName === "Email konsumen"
          ? consumer.locator("mark a")
          : answer.getByRole("link", { name: /^Lihat poin konsumen/ });
      const count = await links.count();
      expect(count).toBeGreaterThan(0);
      for (let index = 0; index < count; index++) {
        const link = links.nth(index);
        await link.scrollIntoViewIfNeeded();
        const fit = await link.evaluate((el) => {
          const text = el.closest("p") as HTMLElement;
          const box = el.getBoundingClientRect();
          const cx = box.left + box.width / 2;
          const cy = box.top + box.height / 2;
          const centerHit = document.elementFromPoint(cx, cy);
          // Target yang bersebelahan boleh berbagi area sentuh (pengecualian
          // jarak WCAG 2.5.8); yang tidak boleh adalah sudut jatuh ke teks biasa.
          const misses = [
            [-21, -21],
            [21, -21],
            [-21, 21],
            [21, 21],
          ].filter(([dx, dy]) => {
            const hit = document.elementFromPoint(cx + dx, cy + dy);
            return !hit?.closest("a");
          });
          return {
            height: box.height,
            lineHeight: parseFloat(getComputedStyle(text).lineHeight),
            centerOnSelf: Boolean(centerHit && el.contains(centerHit)),
            misses: misses.length,
          };
        });
        expect(fit.height).toBeLessThanOrEqual(fit.lineHeight);
        expect(fit.centerOnSelf).toBe(true);
        expect(fit.misses).toBe(0);
      }
    }

    await tab("Email konsumen").click();
    const pointMark = consumer.getByRole("link", {
      name: "Lihat poin konsumen A, terjawab",
      exact: true,
    });
    await expect(pointMark).toHaveText("A");
    await pointMark.click();
    await expect(answeredPoint.locator("summary")).toBeFocused();
    await points
      .getByRole("link", {
        name: "Di email konsumen “Saldo terpotong tetapi transaksi gagal.”",
        exact: true,
      })
      .click();
    await expect(pointMark).toBeFocused();
    await tab("Balasan Anda").click();
    const replyPoint = answer.getByRole("link", {
      name: "Lihat poin konsumen A, terjawab",
      exact: true,
    });
    await expect(replyPoint).toHaveText("A");
    await expect(
      answer.getByRole("link", {
        name: "Lihat poin konsumen B, sebagian",
        exact: true,
      }),
    ).toHaveText("B");
    // Titik sisip yang berada di dalam catatan dipindahkan ke akhir, tanpa mark baru.
    await expect(answer.locator("mark a")).toHaveCount(1);
    await expect(marks).toHaveCount(1);
    await replyPoint.click();
    await expect(answeredPoint.locator("summary")).toBeFocused();
    const evidenceBox = await comparison.boundingBox();
    const resultBox = await page
      .getByRole("region", { name: "Hasil telaah", exact: true })
      .boundingBox();
    expect(evidenceBox!.x + evidenceBox!.width).toBeLessThanOrEqual(
      resultBox!.x,
    );

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(comparison).toBeHidden();
    await page.getByRole("button", { name: "Email", exact: true }).click();
    await tab("Email konsumen").click();
    await expect(consumer).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: test.info().outputPath("pdkt-telaah-mobile.png"),
    });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 800 });

    const other = main.locator("details", { hasText: "1 temuan lain" });
    await expect(other).not.toContainText("Ejaan:");
    await expect(other).not.toContainText("transkasi");
    await expect(other).not.toContainText("Kalimat pembuka terlalu panjang");
    await expect(other).toContainText("Isi yang kurang:");
    await expect(other).toContainText("Belum menyebut kanal pengaduan resmi");
    await page.getByText("Catatan umum AI", { exact: true }).click();
    await expect(page.getByText("Jawaban relevan dan jelas.")).toBeVisible();

    // Teks abu di kotak oranye "Perbaiki ini dulu" dan label rincian tetap terbaca.
    for (const theme of ["light", "dark"] as const) {
      await setDocumentTheme(page, theme);
      await tab("Balasan Anda").click();
      for (const region of [summary, breakdown, main, points, answer]) {
        const low = await findLowContrastText(region, {
          selector: "span, p, dt, dd, q, a, strong, mark",
          leafOnly: true,
        });
        expect(low, `${theme}: ${low.join("\n")}`).toEqual([]);
      }
      await tab("Email konsumen").click();
      // Mark berisi tautan anak; scan khusus ini turut mengukur teks kutipannya.
      expect(
        await findLowContrastText(consumer, {
          selector: "mark",
          leafOnly: false,
        }),
      ).toEqual([]);
    }
    for (const region of [consumer, points, main]) {
      expect(await findTextBelowFloor(region)).toEqual([]);
    }
    await tab("Balasan Anda").click();
    expect(await findTextBelowFloor(answer)).toEqual([]);
    await setDocumentTheme(page, "light");
    await comparison.screenshot({
      path: test.info().outputPath("pdkt-telaah-desktop.png"),
    });

    const rewrite = page.getByText("Terima kasih, kami cek transaksi Ibu.");
    await expect(rewrite).toBeHidden();
    await tab("Contoh balasan").click();
    await expect(rewrite).toBeVisible();
    await expect(page.getByText("Bagian yang disorot hijau")).toBeVisible();

    // Kontrol halaman Telaah minimal 44px (root 14px: min-h-11 hanya 38,5px).
    const heights = await page
      .locator("button:visible, summary:visible")
      .evaluateAll((els) =>
        els
          // Isi tahap Telaah saja; header workspace bersama bukan bagian halaman ini.
          .filter((el) => el.closest("[data-review-scroll]") !== null)
          .map((el) => [
            el.textContent?.trim(),
            el.getBoundingClientRect().height,
          ]),
      );
    expect(heights.length).toBeGreaterThan(3);
    expect(heights.filter(([, h]) => (h as number) < 44)).toEqual([]);

    expect(runtimeErrors).toEqual([]);

    // Kembali ke kotak masuk tidak membuka ulang email yang sama.
    await page
      .getByRole("button", { name: "Kotak masuk", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Kotak masuk", level: 2 }),
    ).toBeVisible();
    await expect(
      page.getByText("Balasan untuk Rina", { exact: true }),
    ).toHaveCount(0);
    expectHermetic(audit);
  });

  test(
    "skor per aspek di atas temuan, sejajar, dan temuan lain satu baris",
    { tag: "@hp" },
    async ({ page }) => {
      const body = REPLIED_MAIL.detail.emails_thread[0].body;
      const quote = "kami cek transaksinya";
      const evaluation = EVALUATED_HISTORY[0].evaluation!;
      const audit = await openWorkspace(
        page,
        pdktMocks(
          [
            {
              ...EVALUATED_HISTORY[0],
              evaluation: {
                ...evaluation,
                scoreBreakdown: {
                  ...evaluation.scoreBreakdown!,
                  normativeResponseScore: 60,
                },
                annotations: [
                  {
                    kind: "issue",
                    dimension: "normative",
                    quote,
                    note: "Batas waktu pengecekan belum disebutkan.",
                    example: "Kami cek paling lambat 2 hari kerja.",
                    start: body.indexOf(quote),
                    end: body.indexOf(quote) + quote.length,
                  },
                ],
              },
            },
          ],
          [REPLIED_MAIL],
        ),
      );
      await workspaceMarker(page).click();
      await page
        .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
        .click();
      await page.getByRole("button", { name: "Lihat telaah" }).click();
      const result = page.getByRole("region", {
        name: "Hasil telaah",
        exact: true,
      });
      await expect(result.getByTestId("pdkt-review-score")).toHaveText("85", {
        timeout: 20000,
      });
      const scores = result.getByRole("list", { name: "Skor per aspek" });
      const bars = await scores.locator("summary").evaluateAll((rows) =>
        rows.map((row) => {
          const box = row.children[1].getBoundingClientRect();
          return `${Math.round(box.left)}/${Math.round(box.width)}`;
        }),
      );
      expect(bars).toHaveLength(5);
      expect(new Set(bars).size).toBe(1);

      const fixes = result.getByRole("region", { name: "Perbaiki ini dulu" });
      const scoresBox = (await scores.boundingBox())!;
      expect(scoresBox.y + scoresBox.height).toBeLessThanOrEqual(
        (await fixes.boundingBox())!.y,
      );
      // Hanya langkah utama yang terbuka.
      await expect(
        fixes.getByText("Sebut kanal pengaduan resmi."),
      ).toBeVisible();
      await expect(result.locator("details[open]")).toHaveCount(0);
      await page.screenshot({
        path: test.info().outputPath("skor-di-atas.png"),
      });

      const quality = scores.getByRole("listitem").nth(1);
      await expect(quality.locator("summary")).toContainText("Perlu perbaikan");
      await quality.locator("summary").click();
      await expect(
        quality.getByText("Alasan penilaian dengan kutipan belum tersedia"),
      ).toBeVisible();
      const example = fixes.getByText("Kami cek paling lambat 2 hari kerja.");
      await expect(example).toBeHidden();
      await fixes.getByText("Batas waktu pengecekan belum disebutkan.").click();
      await expect(example).toBeVisible();
      await setDocumentTheme(page, "dark");
      await page.screenshot({
        path: test.info().outputPath("skor-terbuka-gelap.png"),
      });
      await expectHermetic(audit);
    },
  );

  test("telaah tanpa consumerPoints mempertahankan email lama dan menyembunyikan temuan kosong", async ({
    page,
  }) => {
    const history = [
      {
        ...EVALUATED_HISTORY[0],
        evaluation: {
          ...EVALUATED_HISTORY[0].evaluation,
          annotations: [],
          contentGaps: [],
        },
      },
    ];
    const audit = await openWorkspace(page, [
      ...pdktMocks(history, [REPLIED_MAIL]),
      {
        method: "GET",
        path: /\/api\/v1\/pdkt\/history\/eval\//,
        body: {
          success: true,
          data: {
            evaluation_status: "processing",
            evaluation: null,
            evaluation_error: null,
          },
        },
      },
      {
        method: "POST",
        path: "/api/v1/pdkt/history/retry-eval",
        body: { success: true, data: null },
      },
    ]);
    await workspaceMarker(page).click();
    await page
      .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
      .click();
    await page.getByRole("button", { name: "Lihat telaah" }).click();
    await waitForMockedApi(audit, [`/pdkt/mailbox/${REPLIED_MAIL.list.id}`]);
    await page
      .getByRole("button", { name: "Email konsumen", exact: true })
      .click();
    const consumer = page.getByRole("region", {
      name: "Email konsumen",
      exact: true,
    });
    await expect(consumer).toContainText(
      REPLIED_MAIL.detail.inbound_email.body,
    );
    await expect(consumer.locator("mark")).toHaveCount(0);
    await expect(
      page.getByRole("region", { name: "Pertanyaan konsumen", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("region", {
        name: "Telaah lama tanpa penanda",
        exact: true,
      }),
    ).toHaveCount(0);
    await expect(page.getByText(/temuan lain$/)).toHaveCount(0);
    await page.getByText("Catatan umum AI", { exact: true }).click();
    await expect(page.getByText("Jawaban relevan dan jelas.")).toBeVisible();
    // Poin konsumen kosong dinyatakan terbuka dan bisa ditelaah ulang, bukan
    // hilang diam-diam.
    const notice = page.getByRole("region", {
      name: "Telaah tanpa poin konsumen",
      exact: true,
    });
    await expect(notice).toContainText("poin mana yang sudah dan belum");
    const retry = page.waitForRequest((request) =>
      request.url().endsWith("/api/v1/pdkt/history/retry-eval"),
    );
    await notice.getByRole("button", { name: "Telaah ulang" }).click();
    expect((await retry).postDataJSON()).toEqual({
      historyId: "pdkt-evaluated-1",
    });
    expectHermetic(audit);
  });

  test("telaah lama tanpa penanda kalimat bisa ditelaah ulang", async ({
    page,
  }) => {
    // EVALUATED_HISTORY dibuat sebelum penanda kalimat ada: tanpa `annotations`.
    const audit = await openWorkspace(page, [
      ...pdktMocks(EVALUATED_HISTORY, [REPLIED_MAIL]),
      {
        method: "GET",
        path: /\/api\/v1\/pdkt\/history\/eval\//,
        body: {
          success: true,
          data: {
            evaluation_status: "processing",
            evaluation: null,
            evaluation_error: null,
          },
        },
      },
      {
        method: "POST",
        path: "/api/v1/pdkt/history/retry-eval",
        body: { success: true, data: null },
      },
    ]);
    await workspaceMarker(page).click();
    await page
      .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
      .click();
    await page.getByRole("button", { name: "Lihat telaah" }).click();

    const notice = page.getByRole("region", {
      name: "Telaah lama tanpa penanda",
    });
    await expect(notice).toBeVisible({ timeout: 20000 });
    await expect(notice).toContainText("belum menandai kalimat");
    const legacyFindings = page.locator("details", {
      hasText: "3 temuan lain",
    });
    await expect(legacyFindings).toContainText("Ejaan:");
    await expect(legacyFindings).toContainText("Kejelasan:");
    await expect(
      page.getByRole("region", { name: "Pertanyaan konsumen", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("list", { name: "Catatan pada balasan" }),
    ).toHaveCount(0);

    const retry = page.waitForRequest((request) =>
      request.url().endsWith("/api/v1/pdkt/history/retry-eval"),
    );
    await notice.getByRole("button", { name: "Telaah ulang" }).click();
    expect((await retry).postDataJSON()).toEqual({
      historyId: "pdkt-evaluated-1",
    });
    await expect(
      page.getByRole("status").filter({ hasText: "Sedang ditelaah AI" }),
    ).toBeVisible();
    expectHermetic(audit);
  });

  test("tahap Telaah gagal bisa dicoba lagi", async ({ page }) => {
    const failed = [
      {
        ...EVALUATED_HISTORY[0],
        evaluation: null,
        // Bentuk respons API /pdkt/history memakai snake_case.
        evaluation_status: "failed",
        evaluation_error: "Model AI sedang sibuk.",
      },
    ] as unknown as SessionHistory[];
    const audit = await openWorkspace(page, [
      ...pdktMocks(failed, [REPLIED_MAIL]),
      {
        method: "GET",
        path: /\/api\/v1\/pdkt\/history\/eval\//,
        body: {
          success: true,
          data: {
            evaluation_status: "failed",
            evaluation: null,
            evaluation_error: "Model AI sedang sibuk.",
          },
        },
      },
      {
        method: "POST",
        path: "/api/v1/pdkt/history/retry-eval",
        body: { success: true, data: null },
      },
    ]);
    await workspaceMarker(page).click();
    await page
      .getByRole("button", { name: new RegExp(REPLIED_MAIL.list.subject) })
      .click();
    await page.getByRole("button", { name: "Lihat telaah" }).click();

    // Galat dari server/AI tidak ditampilkan; peserta melihat pesan tetap.
    await expect(
      page.getByText("AI belum bisa menelaah balasan ini."),
    ).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Telaah gagal", { exact: true })).toBeVisible();
    await expect(page.getByText("Model AI sedang sibuk.")).toHaveCount(0);
    const retry = page.waitForRequest((request) =>
      request.url().endsWith("/api/v1/pdkt/history/retry-eval"),
    );
    await page.getByRole("button", { name: "Coba lagi" }).click();
    expect((await retry).postDataJSON()).toEqual({
      historyId: "pdkt-evaluated-1",
    });
    await expect(
      page.getByRole("status").filter({ hasText: "Sedang ditelaah AI" }),
    ).toBeVisible();
    expectHermetic(audit);
  });
});
