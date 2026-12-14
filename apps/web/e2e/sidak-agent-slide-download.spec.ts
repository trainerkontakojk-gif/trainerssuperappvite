import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { readPdfPages } from "./helpers/pdfReadback";
import {
  APP_ORIGIN,
  assertLocalDevOnlyTarget,
  openAgentDetail,
  startAudit,
} from "./helpers/sidakAgentReportFixture";

test.beforeAll(assertLocalDevOnlyTarget);

/** Jendela laporan di respons API (dipakai browser untuk Ranking tim). */
const PERIOD = { year: 2026, startMonth: 1, endMonth: 12 };

/**
 * Staf: browser meminta Ranking tim untuk slide kuadran. Tim kosong di sini,
 * jadi slide kuadran dilewati dan deck tetap seperti respons API (slide
 * kuadran diuji di sidak-agent-slide-quadrant.spec.ts).
 */
async function openWithEmptyTeamRanking(page: Page) {
  await openAgentDetail(page, startAudit());
  await page.route(`${APP_ORIGIN}/api/v1/sidak/ranking?*`, (route) =>
    route.fulfill({ json: { success: true, data: { rankings: [] } } }),
  );
}

test("mengunduh PPTX yang bisa diedit dan PDF slide yang bisa dicari", async ({
  page,
}, testInfo) => {
  await openWithEmptyTeamRanking(page);
  const receivedQueries: Record<string, string>[] = [];
  await page.route(
    `${APP_ORIGIN}/api/v1/sidak/agents/agent-1/slide-report?*`,
    async (route) => {
      const query = Object.fromEntries(
        new URL(route.request().url()).searchParams,
      );
      receivedQueries.push(query);
      await route.fulfill({
        json: {
          success: true,
          data: {
            photoUrl: null,
            period: PERIOD,
            slides: [
              {
                kind: "cover",
                title: "Agen Contoh",
                subtitle: "Customer Care Agent · Layanan Call",
                facts: [["Cakupan", "2 sesi audit · 1 tiket · 3 parameter"]],
                notes: "",
              },
              {
                kind: "comparison",
                title: `Perbandingan ketidaksesuaian dengan ${query.teamLabel}`,
                table: {
                  headers: [
                    "Parameter",
                    "Agen",
                    "Rata-rata tim",
                    "vs tim",
                    "Rata-rata Layanan Call",
                    "vs Seluruh Layanan Call",
                  ],
                  rows: [["Total temuan", "3", "2", "+50,0%", "1", "+200,0%"]],
                },
                footer: "Data sintetis",
                notes: "",
              },
            ],
          },
        },
      });
    },
  );

  for (const [label, extension] of [
    ["Slide (PPTX)", "pptx"],
    ["Slide (PDF 16:9)", "slide.pdf"],
  ]) {
    await page.getByRole("button", { name: "Unduh Laporan" }).click();
    await page.getByRole("menuitem", { name: label, exact: false }).click();
    const dialog = page.getByRole("dialog", { name: label });
    await dialog
      .getByRole("textbox", { name: "Sebutan tim (opsional)" })
      .fill("tim Contoh");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Unduh slide" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(
      new RegExp(`_2026\\.${extension.replace(".", "\\.")}$`),
    );
    const file = testInfo.outputPath(`audit.${extension}`);
    await download.saveAs(file);
    if (extension === "pptx") {
      const cover = execFileSync(
        "unzip",
        ["-p", file, "ppt/slides/slide1.xml"],
        { encoding: "utf8" },
      );
      const comparison = execFileSync(
        "unzip",
        ["-p", file, "ppt/slides/slide2.xml"],
        { encoding: "utf8" },
      );
      expect(cover).toContain("<a:t>Agen Contoh</a:t>");
      expect(comparison).toContain("<a:tbl>");
      expect(cover).not.toContain("<p:pic>");
      expect(comparison).not.toContain("<p:pic>");
      expect(comparison).toContain("<a:t>+50,0%</a:t>");
    } else {
      const pages = readPdfPages(readFileSync(file)).texts;
      expect(pages).toHaveLength(2);
      expect(pages[0]).toContain("Agen Contoh");
      expect(pages[1]).toContain("+50,0%");
    }
  }
  expect(receivedQueries).toEqual([
    { year: "2026", service: "call", teamLabel: "tim Contoh" },
    { year: "2026", service: "call", teamLabel: "tim Contoh" },
  ]);
});

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agt",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

/** Payload sintetis setahun: 12 bulan skor, tren, dan kisi kalender. */
function yearSlides() {
  const offset = 3; // 1 Januari 2026 jatuh Kamis.
  const days = Array.from({ length: 365 }, (_, index) => ({
    column: Math.floor((offset + index) / 7),
    weekday: (offset + index) % 7,
    level: index % 5,
    future: index > 337,
  }));
  const parameterRows = ["Salam pembuka", "Verifikasi data"].map((name) => [
    name,
    ...MONTHS.map((_, index) => String(index % 4)),
    { text: "Naik", tone: "bad" },
  ]);
  return [
    {
      kind: "cover",
      title: "Agen Setahun",
      subtitle: "Customer Care Agent · Layanan Call",
      facts: [["Periode audit", "Januari – Desember 2026"]],
      notes: "",
    },
    {
      kind: "score",
      title: "Skor audit per bulan",
      team: "Telepon",
      batch: "Contoh",
      headline: {
        label: "Skor November 2026",
        value: "94,20",
        status: "Sedikit di bawah target",
        tone: "warning",
        change: "Naik 1,0 poin dari Oktober",
      },
      ranks: [{ label: "Peringkat di batch", value: "3 / 9" }],
      rankNote: "Paling sedikit temuan, Jan–Des 2026",
      minimum: 70,
      target: 95,
      bars: MONTHS.map((label, index) => ({
        label: label + (index === 11 ? "*" : ""),
        score: 84 + index,
        value: `${84 + index},${10 + index}`,
        status: "Di bawah",
        tone: index === 11 ? "open" : index > 10 ? "good" : "warning",
        detail: "5 sesi",
      })),
      footer: "Data sintetis",
      notes: "",
    },
    {
      kind: "trend",
      title: "Tren temuan per bulan",
      lede: "Temuan per bulan.",
      bars: MONTHS.map((label, index) => ({
        label,
        critical: index % 3,
        nonCritical: 2,
        tickets: `${index + 1} tiket`,
        perTicket: "1,5/tiket",
      })),
      table: null,
      footer: "Data sintetis",
      notes: "",
    },
    {
      kind: "parameterTrend",
      title: "Parameter per bulan",
      table: {
        headers: ["Parameter", ...MONTHS, "Arah"],
        rows: parameterRows,
      },
      footer: "Data sintetis",
      notes: "",
    },
    {
      kind: "calendar",
      title: "Kalender temuan",
      weeks: 53,
      months: MONTHS.map((label, index) => ({
        label,
        column: Math.ceil(
          (offset +
            [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][index]) /
            7,
        ),
      })),
      days,
      legend: [
        { label: "0", level: 0 },
        { label: "1", level: 1 },
        { label: "2", level: 2 },
        { label: "3", level: 3 },
        { label: "4+", level: 4 },
      ],
      weekdays: [
        "Senin",
        "Selasa",
        "Rabu",
        "Kamis",
        "Jumat",
        "Sabtu",
        "Minggu",
      ].map((label, index) => ({
        label,
        parameters: index + 1,
        tickets: 1,
        highest: index === 6,
      })),
      footer: "Data sintetis",
      notes: "",
    },
    {
      kind: "durationTrend",
      title: "Durasi per bulan",
      bars: MONTHS.map((label, index) =>
        index === 1
          ? { label, detail: "2 tiket", seconds: null, value: "–" }
          : {
              label,
              detail: `${index + 3} tiket`,
              seconds: 540 + index * 30,
              value: `${9 + Math.floor(index / 2)}:${index % 2 ? "30" : "00"}`,
            },
      ),
      references: [
        { label: "Tim Contoh", seconds: 676, value: "11:16" },
        { label: "Layanan Call", seconds: 641, value: "10:41" },
      ],
      footer: "Data sintetis",
      notes: "",
    },
  ];
}

test("deck setahun memuat 12 bulan skor, tren dan durasi serta kalender satu kisi", async ({
  page,
}, testInfo) => {
  await openWithEmptyTeamRanking(page);
  await page.route(
    `${APP_ORIGIN}/api/v1/sidak/agents/agent-1/slide-report?*`,
    (route) =>
      route.fulfill({
        json: { success: true, data: { photoUrl: null, period: PERIOD, slides: yearSlides() } },
      }),
  );

  for (const [label, extension] of [
    ["Slide (PPTX)", "pptx"],
    ["Slide (PDF 16:9)", "slide.pdf"],
  ]) {
    await page.getByRole("button", { name: "Unduh Laporan" }).click();
    await page.getByRole("menuitem", { name: label, exact: false }).click();
    const dialog = page.getByRole("dialog", { name: label });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Unduh slide" }).click(),
    ]);
    const file = testInfo.outputPath(`setahun.${extension}`);
    await download.saveAs(file);
    const texts =
      extension === "pptx"
        ? [1, 2, 3, 4, 5, 6].map((index) =>
            [
              ...execFileSync(
                "unzip",
                ["-p", file, `ppt/slides/slide${index}.xml`],
                {
                  encoding: "utf8",
                },
              ).matchAll(/<a:t>([^<]*)<\/a:t>/g),
            ]
              .map((match) => match[1])
              .join("\n"),
          )
        : readPdfPages(readFileSync(file)).texts;
    expect(texts).toHaveLength(6);
    const [, score, trend, parameters, calendar, durations] = texts;
    for (const [index, month] of MONTHS.entries()) {
      expect(score).toContain(`${84 + index},${10 + index}`);
      expect(trend).toContain(`${index + 1} tiket`);
      expect(parameters).toContain(month);
      expect(calendar).toContain(month);
    }
    expect(score).toContain("Des*");
    expect(score).not.toContain("…");
    expect(trend).not.toContain("…");
    // Kisi kalender tanpa angka tanggal: satu-satunya angka berasal dari
    // legenda dan kartu "Temuan per hari".
    expect(calendar).not.toMatch(/\b(1[0-9]|2[0-9]|3[01])\b/);
    expect(calendar).toContain("Temuan per hari");
    expect(calendar).toContain("Tertinggi");
    for (const [index, month] of MONTHS.entries()) {
      expect(durations).toContain(month);
      if (index !== 1) expect(durations).toContain(`${index + 3} tiket`);
    }
    expect(durations).toContain("2 tiket");
    expect(durations).toContain("Tim Contoh");
    expect(durations).toContain("10:41");
    expect(durations).not.toContain("…");
  }
});

test("PPTX dan PDF Chat menampilkan jam layanan sepanjang tahun", async ({
  page,
}, testInfo) => {
  await openWithEmptyTeamRanking(page);
  await page.getByRole("combobox", { name: "Pilihan layanan audit" }).click();
  await page.getByRole("option", { name: "Chat", exact: true }).click();
  await page.route(
    `${APP_ORIGIN}/api/v1/sidak/agents/agent-1/slide-report?*`,
    (route) => {
      expect(new URL(route.request().url()).searchParams.get("service")).toBe(
        "chat",
      );
      return route.fulfill({
        json: {
          success: true,
          data: {
            photoUrl: null,
            period: PERIOD,
            slides: [
              {
                kind: "serviceHours",
                title: "Jam layanan pada tiket dengan ketidaksesuaian",
                lede: "Pagi 07:00–10:59 · Siang 11:00–14:59 · Sore 15:00–16:59",
                table: {
                  headers: [
                    "Bulan",
                    "Pagi",
                    "Siang",
                    "Sore",
                    "Di luar jam",
                    "Tanpa jam",
                  ],
                  rows: MONTHS.map((month, index) => [
                    month,
                    String(index + 1),
                    "3",
                    "2",
                    "1",
                    "0",
                  ]),
                },
                notes: "",
              },
            ],
          },
        },
      });
    },
  );

  for (const [label, extension] of [
    ["Slide (PPTX)", "pptx"],
    ["Slide (PDF 16:9)", "pdf"],
  ]) {
    await page.getByRole("button", { name: "Unduh Laporan" }).click();
    await page.getByRole("menuitem", { name: label, exact: false }).click();
    const dialog = page.getByRole("dialog", { name: label });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Unduh slide" }).click(),
    ]);
    const file = testInfo.outputPath(`jam-layanan.${extension}`);
    await download.saveAs(file);
    const slide =
      extension === "pptx"
        ? execFileSync("unzip", ["-p", file, "ppt/slides/slide1.xml"], {
            encoding: "utf8",
          })
        : readPdfPages(readFileSync(file)).texts[0];
    if (extension === "pptx") expect(slide).toContain("<a:tbl>");
    for (const label of [
      "Jam layanan",
      "Pagi",
      "Siang",
      "Sore",
      "Di luar jam",
      "Tanpa jam",
      ...MONTHS,
    ]) {
      expect(slide).toContain(label);
    }
  }
});
