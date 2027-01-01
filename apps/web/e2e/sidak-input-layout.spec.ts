/**
 * E2E layout & konteks halaman Input Temuan SIDAK (`/sidak/input`).
 *
 * Kontrak yang dibuktikan: satu layar kerja (h1 + bar konteks Folder/Agen/
 * Periode/Layanan), agen bisa dicari, ganti konteks tanpa mundur, URL state,
 * satu pemilih layanan (Mix wajib pilih), ringkasan sesi dengan ambang target 95,
 * akses leader read-only, dan tanpa overflow horizontal.
 *
 * Hermetic: semua `/api` di-mock lewat harness fail-closed; tidak ada request
 * yang menyentuh database nyata. Data sintetis.
 */

import { expect, test, type Page } from "@playwright/test";
import { assertLocalDevOnlyTarget } from "./helpers/sidakJadwalShiftingHarness";
import { waitForMockedApi } from "./helpers/hermeticShell";
import {
  captured,
  expectIsolation,
  FIXTURE,
  openInputAudit,
  resetStore,
  seedTemuan,
  selectPeriod,
  startAudit,
  type HarnessAgent,
  type HarnessPeriod,
} from "./helpers/sidakTemuanDatesHarness";

const CRITICAL = FIXTURE.indicators[2]!;
const NON_CRITICAL = FIXTURE.indicators[0]!;

const FEB_PERIOD: HarnessPeriod = {
  id: "bbbbbbbb-2222-4222-8222-bbbbbbbbbb02",
  month: 2,
  year: 2026,
};

const BUDI: HarnessAgent = {
  id: "cccccccc-3333-4333-8333-ccccccccccc2",
  nama: "Budi Santoso",
  batch_name: "Batch Uji",
  tim: "Chat",
  jabatan: "Agent",
};
const CITRA: HarnessAgent = {
  id: "cccccccc-3333-4333-8333-ccccccccccc3",
  nama: "Citra Lestari",
  batch_name: "Batch Uji",
  tim: "Email",
  jabatan: "Agent",
};
const MIX_AGENT: HarnessAgent = {
  id: "cccccccc-3333-4333-8333-ccccccccccc4",
  nama: "Maya Mix",
  batch_name: "Batch Uji",
  tim: "Mix",
  jabatan: "Agent",
};

const trigger = (page: Page, name: string) =>
  page.getByRole("combobox", { name, exact: true });

test.beforeAll(async () => {
  await assertLocalDevOnlyTarget();
});

test.beforeEach(() => {
  resetStore();
});

test.describe("Input Temuan: satu layar kerja", () => {
  test("deep link membuka h1, bar konteks terisi, tanpa grid kartu pemilihan", async ({
    page,
  }) => {
    const audit = startAudit();
    await openInputAudit(page, audit);

    await expect(
      page.getByRole("heading", { level: 1, name: "Input temuan" }),
    ).toHaveCount(1);
    await expect(
      page.getByRole("group", { name: "Konteks audit" }),
    ).toBeVisible();
    await expect(trigger(page, "Tim")).toContainText("Batch Uji");
    await expect(trigger(page, "Agen")).toContainText(FIXTURE.agent.nama);
    await expect(trigger(page, "Layanan")).toContainText("Call");

    for (const id of [
      "folder-selection-grid",
      "agent-selection-grid",
      "period-selection-grid",
      "folder-selection-card",
      "agent-selection-card",
      "period-selection-card",
      "show-all-toggle",
    ]) {
      await expect(page.getByTestId(id), id).toHaveCount(0);
    }
    expectIsolation(audit);
  });

  test("halaman tanpa konteks tetap valid: h1 + bar konteks, agen terkunci", async ({
    page,
  }) => {
    const audit = startAudit();
    await openInputAudit(page, audit, { initialUrl: "/sidak/input" });

    await expect(
      page.getByRole("heading", { level: 1, name: "Input temuan" }),
    ).toBeVisible();
    await expect(trigger(page, "Tim")).toBeEnabled();
    await expect(trigger(page, "Agen")).toBeDisabled();
    await expect(trigger(page, "Periode")).toBeDisabled();
    await expect(trigger(page, "Layanan")).toBeDisabled();
    expectIsolation(audit);
  });

  test("petunjuk langkah menyorot kolom kosong pertama lalu pindah: Folder → Agen → Periode", async ({
    page,
  }) => {
    const audit = startAudit();
    await openInputAudit(page, audit, { initialUrl: "/sidak/input" });

    const guide = page.getByTestId("sidak-input-next-step");
    const expectNext = async (name: string) => {
      await expect(guide).toHaveCount(1);
      await expect(guide).toHaveAttribute("data-field", name);
      await expect(guide).toBeVisible();
      for (const field of ["Tim", "Agen", "Periode", "Layanan"]) {
        await expect(trigger(page, field), field).toHaveAttribute(
          "data-next-step",
          field === name ? "true" : "false",
        );
      }
    };

    await expectNext("Tim");

    await trigger(page, "Tim").click();
    await page.getByRole("option", { name: FIXTURE.folder.name }).click();
    await expectNext("Agen");

    await trigger(page, "Agen").click();
    await page
      .getByRole("option", { name: new RegExp(FIXTURE.agent.nama) })
      .click();
    await expectNext("Periode");

    await selectPeriod(page);
    await expect(guide).toHaveCount(0);
    await expect(trigger(page, "Periode")).toHaveAttribute(
      "data-next-step",
      "false",
    );
    expectIsolation(audit);
  });

  test("tim Mix: petunjuk langkah pindah ke Layanan setelah periode", async ({
    page,
  }) => {
    const audit = startAudit();
    await openInputAudit(page, audit, {
      agents: [MIX_AGENT],
      fixture: {
        ...FIXTURE,
        agent: MIX_AGENT,
        indicators: [...FIXTURE.indicators],
      },
    });
    // Agen dari deep link baru terpilih setelah daftar agen dimuat.
    await waitForMockedApi(audit, ["/sidak/agents"]);
    const guide = page.getByTestId("sidak-input-next-step");
    await expect(guide).toHaveAttribute("data-field", "Periode");

    await selectPeriod(page);
    await expect(guide).toHaveAttribute("data-field", "Layanan");
    await expect(trigger(page, "Layanan")).toHaveAttribute(
      "data-next-step",
      "true",
    );

    await trigger(page, "Layanan").click();
    await page.getByRole("option", { name: "Call", exact: true }).click();
    await expect(guide).toHaveCount(0);
    expectIsolation(audit);
  });

  test("agen tidak ditemukan: pesan jelas dan folder tetap terpilih", async ({
    page,
  }) => {
    const audit = startAudit();
    await openInputAudit(page, audit, {
      initialUrl: `/sidak/input?folder=${encodeURIComponent(FIXTURE.folder.name)}&agent_id=00000000-0000-4000-8000-000000000000`,
    });

    await expect(
      page.getByText("Agen tidak ditemukan. Silakan pilih manual."),
    ).toBeVisible();
    await expect(trigger(page, "Tim")).toContainText("Batch Uji");
    await expect(trigger(page, "Agen")).toBeEnabled();
    expectIsolation(audit);
  });
});

test.describe("Input Temuan: periode, URL state, dan pencarian agen", () => {
  test("memilih periode menampilkan ringkasan sesi dan daftar; reload mempertahankan konteks", async ({
    page,
  }) => {
    seedTemuan([
      {
        indicator_id: CRITICAL.id,
        nilai: 1,
        no_tiket: "TKT-URL-1",
        ketidaksesuaian: "Dokumen kurang",
      },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit);
    await selectPeriod(page);

    await expect(page.getByTestId("sidak-session-summary")).toBeVisible();
    await expect(page.getByText("TKT-URL-1")).toBeVisible();

    await expect
      .poll(() => new URL(page.url()).searchParams.get("period_id"))
      .toBe(FIXTURE.period.id);
    const params = new URL(page.url()).searchParams;
    expect(params.get("folder")).toBe("Batch Uji");
    expect(params.get("agent_id")).toBe(FIXTURE.agent.id);
    expect(params.get("service")).toBe("call");

    // Seperti `openInputAudit`: tunggu halaman yang dimuat ulang meminta
    // folder, supaya pemuatan modul tidak memakan batas assertion.
    const foldersReloaded = page.waitForResponse((res) =>
      new URL(res.url()).pathname.endsWith("/sidak/folders"),
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await foldersReloaded;
    await expect(trigger(page, "Tim")).toContainText("Batch Uji");
    await expect(trigger(page, "Agen")).toContainText(FIXTURE.agent.nama);
    await expect(trigger(page, "Periode")).toContainText("Januari 2026");
    await expect(page.getByText("TKT-URL-1")).toBeVisible();
    expectIsolation(audit);
  });

  test("combobox Agen bisa difilter dengan mengetik", async ({ page }) => {
    const audit = startAudit();
    await openInputAudit(page, audit, {
      agents: [FIXTURE.agent, BUDI, CITRA],
    });

    await trigger(page, "Agen").click();
    await expect(page.getByRole("option")).toHaveCount(3);
    await page.getByRole("combobox", { name: "Cari agen" }).fill("budi");
    await expect(page.getByRole("option")).toHaveCount(1);
    await expect(
      page.getByRole("option", { name: /Budi Santoso/ }),
    ).toBeVisible();
    await expect(page.getByRole("option", { name: /Chat/ })).toBeVisible();
    await page.getByRole("option", { name: /Budi Santoso/ }).click();

    await expect(trigger(page, "Agen")).toContainText("Budi Santoso");
    await expect(trigger(page, "Layanan")).toContainText("Chat");
    expectIsolation(audit);
  });

  test("mengganti periode memuat temuan periode itu tanpa mereset agen", async ({
    page,
  }) => {
    seedTemuan([
      { indicator_id: CRITICAL.id, nilai: 1, no_tiket: "TKT-JAN-1" },
      {
        indicator_id: NON_CRITICAL.id,
        nilai: 2,
        no_tiket: "TKT-FEB-1",
        period_id: FEB_PERIOD.id,
      },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit, {
      periods: [FIXTURE.period, FEB_PERIOD],
    });

    await selectPeriod(page, FIXTURE.period);
    await expect(page.getByText("TKT-JAN-1")).toBeVisible();
    await expect(page.getByText("TKT-FEB-1")).toHaveCount(0);

    await selectPeriod(page, FEB_PERIOD);
    await expect(page.getByText("TKT-FEB-1")).toBeVisible();
    await expect(page.getByText("TKT-JAN-1")).toHaveCount(0);
    await expect(trigger(page, "Agen")).toContainText(FIXTURE.agent.nama);
    await expect(trigger(page, "Tim")).toContainText("Batch Uji");
    expectIsolation(audit);
  });

  test("agen yang pindah tim ikut folder dan layanan lamanya per periode", async ({
    page,
  }) => {
    // Januari di Batch Uji (Chat); sekarang di folder lain (Email).
    const moved: HarnessAgent = {
      ...BUDI,
      batch_name: "Folder Baru",
      tim: "Email",
      teamByPeriod: {
        [FIXTURE.period.id]: { batch_name: "Batch Uji", tim: "Chat" },
      },
    };
    const audit = startAudit();
    await openInputAudit(page, audit, {
      periods: [FIXTURE.period, FEB_PERIOD],
      agents: [{ ...FIXTURE.agent }, moved],
      initialUrl: `/sidak/input?folder=${encodeURIComponent("Batch Uji")}&agent_id=${moved.id}&period_id=${FIXTURE.period.id}`,
    });
    await expect(trigger(page, "Agen")).toContainText(moved.nama);
    await expect(trigger(page, "Layanan")).toContainText("Chat");

    await selectPeriod(page, FEB_PERIOD);
    await expect(trigger(page, "Agen")).not.toContainText(moved.nama);
    await trigger(page, "Agen").click();
    await expect(
      page.getByRole("option", { name: new RegExp(FIXTURE.agent.nama) }),
    ).toBeVisible();
    await expect(
      page.getByRole("option", { name: new RegExp(moved.nama) }),
    ).toHaveCount(0);
    expectIsolation(audit);
  });

  test("opsi periode dikelompokkan per tahun saat lintas tahun", async ({
    page,
  }) => {
    const period2027 = {
      id: "33333333-3333-4000-8000-000000000027",
      month: 1,
      year: 2027,
    };
    const audit = startAudit();
    await openInputAudit(page, audit, {
      periods: [FIXTURE.period, FEB_PERIOD, period2027],
    });

    await trigger(page, "Periode").click();

    const group2027 = page.getByRole("group", { name: "2027" });
    const group2026 = page.getByRole("group", { name: "2026" });
    await expect(group2027).toBeVisible();
    await expect(group2026).toBeVisible();
    await expect(
      group2027.getByRole("option", { name: "Januari 2027" }),
    ).toBeVisible();
    await expect(
      group2026.getByRole("option", { name: "Februari 2026" }),
    ).toBeVisible();
    await expect(
      group2026.getByRole("option", { name: "Januari 2026" }),
    ).toBeVisible();

    await group2027.getByRole("option", { name: "Januari 2027" }).click();
    await expect(trigger(page, "Periode")).toContainText("Januari 2027");
    expectIsolation(audit);
  });

  test("mengganti agen mempertahankan periode yang masih valid", async ({
    page,
  }) => {
    seedTemuan([
      {
        indicator_id: CRITICAL.id,
        nilai: 1,
        no_tiket: "TKT-BUDI-1",
        peserta_id: BUDI.id,
        service_type: "chat",
      },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit, { agents: [FIXTURE.agent, BUDI] });
    await selectPeriod(page);

    await trigger(page, "Agen").click();
    await page.getByRole("option", { name: /Budi Santoso/ }).click();

    await expect(trigger(page, "Periode")).toContainText("Januari 2026");
    await expect(page.getByText("TKT-BUDI-1")).toBeVisible();
    expectIsolation(audit);
  });
});

test.describe("Input Temuan: layanan dan ringkasan sesi", () => {
  test("tim Mix: daftar tidak dimuat sampai Layanan dipilih, petunjuk inline terlihat", async ({
    page,
  }) => {
    seedTemuan([
      {
        indicator_id: CRITICAL.id,
        nilai: 1,
        no_tiket: "TKT-MIX-1",
        peserta_id: MIX_AGENT.id,
      },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit, {
      agents: [MIX_AGENT],
      fixture: {
        ...FIXTURE,
        agent: MIX_AGENT,
        indicators: [...FIXTURE.indicators],
      },
    });
    await selectPeriod(page);

    await expect(page.getByText(/Pilih layanan audit/i).first()).toBeVisible();
    await expect(trigger(page, "Layanan")).toBeEnabled();
    expect(
      audit.mockedApi.filter((entry) => entry === "temuan:GET"),
      "daftar temuan tidak boleh dimuat sebelum layanan dipilih",
    ).toHaveLength(0);
    await expect(page.getByTestId("sidak-session-summary")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Tambah" })).toHaveCount(0);

    await trigger(page, "Layanan").click();
    await page.getByRole("option", { name: "Call", exact: true }).click();

    await expect(page.getByText("TKT-MIX-1")).toBeVisible();
    expect(
      audit.mockedApi.filter((entry) => entry === "temuan:GET").length,
    ).toBeGreaterThan(0);
    expectIsolation(audit);
  });

  test("status skor memakai target 95: skor 88 tampil Sedikit di bawah target", async ({
    page,
  }) => {
    // Satu temuan kritikal bernilai 0 pada satu sesi => skor akhir 88.
    seedTemuan([{ indicator_id: CRITICAL.id, nilai: 0, no_tiket: "TKT-88" }]);
    const audit = startAudit();
    await openInputAudit(page, audit);
    await selectPeriod(page);

    const summary = page.getByTestId("sidak-session-summary");
    await expect(summary).toContainText("88");
    await expect(summary).toContainText("Sedikit di bawah target");
    await expect(summary).toContainText("1 temuan");
    await expect(summary).toContainText("1 tiket");
    expectIsolation(audit);
  });
});

test.describe("Input Temuan: peran leader", () => {
  // Router sudah menolak leader di /sidak/input (capability sidak.config.manage),
  // jadi aksi tulis tidak pernah dapat dijangkau leader. Guard `role !== "leader"`
  // di halaman tetap ada sebagai lapisan kedua, tetapi tidak bisa dijangkau lewat
  // browser; kontrak yang dapat dibuktikan E2E adalah penolakan ini.
  test("leader ditolak router: tanpa Tambah temuan/Impor Excel/Sesi tanpa temuan", async ({
    page,
  }) => {
    seedTemuan([
      { indicator_id: CRITICAL.id, nilai: 1, no_tiket: "TKT-LDR-1" },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit, { role: "leader" });

    await expect(
      page.getByRole("heading", { name: "Akses ditolak" }),
    ).toBeVisible();
    await expect(page.getByText("TKT-LDR-1")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Tambah temuan" }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Impor Excel", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Sesi tanpa temuan|Sudah ada temuan/ }),
    ).toHaveCount(0);
  });
});

test.describe("Input Temuan: responsif", () => {
  for (const width of [390, 1440]) {
    test(`${width}px: tanpa overflow horizontal dan kontrol konteks >= 44px`, async ({
      page,
    }) => {
      seedTemuan([
        { indicator_id: CRITICAL.id, nilai: 1, no_tiket: "TKT-RWD-1" },
      ]);
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const audit = startAudit();
      await openInputAudit(page, audit);
      await selectPeriod(page);
      await expect(page.getByText("TKT-RWD-1")).toBeVisible();

      const overflow = await page.evaluate(() => ({
        doc:
          document.documentElement.scrollWidth -
          document.documentElement.clientWidth,
        body: document.body.scrollWidth - document.documentElement.clientWidth,
      }));
      expect(overflow.doc).toBeLessThanOrEqual(0);
      expect(overflow.body).toBeLessThanOrEqual(0);

      for (const name of ["Tim", "Agen", "Periode", "Layanan"]) {
        const box = await trigger(page, name).boundingBox();
        expect(box, `${name} terlihat`).not.toBeNull();
        expect(box!.height, `tinggi ${name}`).toBeGreaterThanOrEqual(44);
      }

      if (width === 1440) {
        const tops = await Promise.all(
          ["Tim", "Agen", "Periode", "Layanan"].map(async (name) =>
            Math.round((await trigger(page, name).boundingBox())!.y),
          ),
        );
        expect(new Set(tops).size, "bar konteks satu baris di desktop").toBe(1);
      }
      expectIsolation(audit);
    });
  }
});

/**
 * Konfirmasi Input Temuan memakai `ConfirmDialog`, bukan `window.confirm`
 * (`plans/markdown/sidak-redesign.md` requirement 5). Dialog native langsung
 * menggagalkan test; Batal tidak mengirim apa pun; setuju mengirim sekali.
 */
test.describe("Input Temuan: konfirmasi lewat dialog", () => {
  const OPEN_FORM = "Tambah temuan";

  async function openManualForm(page: Page) {
    page.on("dialog", (dialog) => {
      throw new Error(`dialog native muncul: ${dialog.message()}`);
    });
    const audit = startAudit();
    await openInputAudit(page, audit);
    await selectPeriod(page);
    await page.getByRole("button", { name: OPEN_FORM }).first().click();
    await page
      .locator('button[aria-haspopup="listbox"]:not(fieldset *)')
      .first()
      .click();
    await page.getByRole("option", { name: NON_CRITICAL.name }).first().click();
    return audit;
  }

  test("no. tiket kosong: Batal tidak mengirim, Lanjutkan mengirim sekali", async ({
    page,
  }) => {
    const audit = await openManualForm(page);

    await page.getByRole("button", { name: /Simpan Temuan/ }).click();
    const dialog = page.getByRole("dialog", {
      name: "Simpan tanpa no. tiket?",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    expect(captured("preview")).toHaveLength(0);
    expect(captured("batch")).toHaveLength(0);

    await page.getByRole("button", { name: /Simpan Temuan/ }).click();
    await dialog.getByRole("button", { name: "Simpan tanpa tiket" }).click();
    await expect.poll(() => captured("batch").length).toBe(1);

    // Status setelah simpan menyebut hasilnya dan memberi jalan ke detail agen.
    const status = page
      .getByRole("status")
      .filter({ hasText: "temuan tersimpan" });
    await expect(status).toBeVisible();
    await expect(
      status.getByRole("link", { name: "Buka detail agen" }),
    ).toHaveAttribute("href", new RegExp(`/sidak/agents/${FIXTURE.agent.id}`));
    expectIsolation(audit);
  });

  test("parameter duplikat: dialog menyebut jumlah yang dilewati", async ({
    page,
  }) => {
    seedTemuan([
      { indicator_id: NON_CRITICAL.id, nilai: 1, no_tiket: "TKT-DUP-1" },
    ]);
    const audit = await openManualForm(page);
    await page.getByPlaceholder(/Contoh: L/).fill("TKT-DUP-1");

    await page.getByRole("button", { name: /Simpan Temuan/ }).click();
    const dialog = page.getByRole("dialog", {
      name: "Lewati temuan duplikat?",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText("1 parameter sudah ada");
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    expect(captured("batch")).toHaveLength(0);
    expectIsolation(audit);
  });
});

/**
 * Daftar temuan mengikuti mockup Input temuan: satu kolom, satu blok per tiket.
 * Kepala tiket menyebut tanggal layanan, jumlah temuan, dan potongan skor sesi
 * tiket itu (100 − skor sesi). Nilai 0–3 tetap tampil apa adanya.
 */
test.describe("Input Temuan: daftar per tiket", () => {
  test("satu blok per tiket dengan tanggal, jumlah, potongan skor; aksi berlabel lengkap", async ({
    page,
  }) => {
    seedTemuan([
      {
        indicator_id: CRITICAL.id,
        nilai: 1,
        no_tiket: "TKT-LIST-A",
        tanggal_layanan: "2026-01-06",
        ketidaksesuaian: "Dokumen tidak dicek",
        sebaiknya: "Cek semua dokumen",
      },
      { indicator_id: NON_CRITICAL.id, nilai: 1, no_tiket: "TKT-LIST-A" },
      // Satu non-kritikal bernilai 2 => skor sesi 93,3 => potongan 6,7.
      { indicator_id: NON_CRITICAL.id, nilai: 2, no_tiket: "TKT-LIST-B" },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit);
    await selectPeriod(page);

    const list = page.getByRole("list", { name: "Temuan per tiket" });
    await expect(list).toBeVisible();
    const tickets = list.getByRole("listitem").filter({
      has: page.getByRole("heading", { level: 3 }),
    });
    await expect(tickets).toHaveCount(2);

    const a = tickets.filter({ hasText: "TKT-LIST-A" });
    await expect(a.getByRole("heading", { level: 3 })).toContainText(
      "TKT-LIST-A",
    );
    await expect(a).toContainText("6 Jan 2026");
    await expect(a).toContainText("2 temuan");
    await expect(a).toContainText("Dokumen tidak dicek");
    await expect(a).toContainText("Cek semua dokumen");
    await expect(a).toContainText("Kritikal");
    await expect(a).not.toContainText("Critical");

    const b = tickets.filter({ hasText: "TKT-LIST-B" });
    await expect(b.getByLabel("Potongan skor sesi")).toHaveText("−6,7");
    await expect(b).toContainText("Non-kritikal");
    // Tanpa tanggal layanan, kepala tiket hanya menyebut jumlah temuan.
    await expect(b.getByRole("heading", { level: 3 })).toHaveText(
      "TKT-LIST-B · 1 temuan",
    );

    // Satu kolom: blok tiket ditumpuk, bukan kisi kartu berdampingan.
    const [boxA, boxB] = await Promise.all([a.boundingBox(), b.boundingBox()]);
    expect(Math.round(boxA!.x)).toBe(Math.round(boxB!.x));
    expect(boxB!.y).toBeGreaterThan(boxA!.y);

    // Tiket A punya nilai buruk, jadi sesi tanpa temuan tidak ditawarkan.
    await expect(
      page.getByRole("button", { name: /Sesi tanpa temuan|Sudah ada temuan/ }),
    ).toHaveCount(0);
    for (const name of ["Impor Excel", "Tambah temuan"]) {
      const button = page.getByRole("button", { name, exact: true });
      await expect(button, name).toBeVisible();
      expect((await button.boundingBox())!.height, name).toBeGreaterThanOrEqual(
        44,
      );
    }
    expectIsolation(audit);
  });

  test(
    "data yang sama di semua temuan ditulis sekali di kepala tiket",
    { tag: "@hp" },
    async ({ page }, testInfo) => {
      const shared = {
        no_tiket: "TKT-SAMA",
        tanggal_layanan: "2026-01-06",
        tanggal_sampel: "2026-01-08",
      };
      seedTemuan([
        { ...shared, indicator_id: CRITICAL.id, nilai: 1 },
        { ...shared, indicator_id: NON_CRITICAL.id, nilai: 2 },
        {
          indicator_id: CRITICAL.id,
          nilai: 1,
          no_tiket: "TKT-BEDA",
          tanggal_layanan: "2026-01-06",
          durasi_detik: 330,
        },
        {
          indicator_id: NON_CRITICAL.id,
          nilai: 2,
          no_tiket: "TKT-BEDA",
          tanggal_layanan: "2026-01-07",
        },
      ]);
      const audit = startAudit();
      await openInputAudit(page, audit);
      await selectPeriod(page);

      const tickets = page
        .getByRole("list", { name: "Temuan per tiket" })
        .getByRole("listitem");
      const same = tickets.filter({ hasText: "TKT-SAMA" });
      await expect(
        same.getByText("Sampel 8 Jan 2026 · Belum diisi: durasi panggilan", {
          exact: true,
        }),
      ).toHaveCount(1);

      // Isi berbeda antar temuan: tetap ditulis di temuannya masing-masing.
      const different = tickets.filter({ hasText: "TKT-BEDA" });
      await expect(
        different.getByText(
          "Durasi panggilan 05:30 · Belum diisi: tanggal sampel",
          { exact: true },
        ),
      ).toBeVisible();
      await expect(
        different.getByText(
          "Layanan 7 Jan 2026 · Belum diisi: tanggal sampel, durasi panggilan",
          { exact: true },
        ),
      ).toBeVisible();

      const edit = same.getByRole("button", {
        name: `Ubah temuan ${CRITICAL.name}`,
      });
      const remove = same.getByRole("button", {
        name: `Hapus temuan ${CRITICAL.name}`,
      });
      const [editBox, removeBox] = await Promise.all([
        edit.boundingBox(),
        remove.boundingBox(),
      ]);
      expect(Math.abs(editBox!.y - removeBox!.y)).toBeLessThanOrEqual(1);
      for (const box of [editBox!, removeBox!]) {
        expect(Math.round(box.width)).toBeGreaterThanOrEqual(44);
        expect(Math.round(box.height)).toBeGreaterThanOrEqual(44);
      }

      await page.getByRole("button", { name: "Cara skor dihitung" }).click();
      await expect(
        page.getByRole("dialog", { name: "Cara skor dihitung" }),
      ).toContainText("Agen ini punya 2 sesi di periode ini.");
      await page.keyboard.press("Escape");
      expect(
        await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: testInfo.outputPath("input-temuan.png"),
        fullPage: true,
      });
      expectIsolation(audit);
    },
  );

  test("hapus temuan lewat dialog: Batal tidak menghapus, Hapus temuan menghapus sekali", async ({
    page,
  }) => {
    page.on("dialog", (dialog) => {
      throw new Error(`dialog native muncul: ${dialog.message()}`);
    });
    seedTemuan([
      { indicator_id: CRITICAL.id, nilai: 1, no_tiket: "TKT-DEL-1" },
      { indicator_id: NON_CRITICAL.id, nilai: 2, no_tiket: "TKT-DEL-1" },
    ]);
    const audit = startAudit();
    await openInputAudit(page, audit);
    await selectPeriod(page);

    const remove = page.getByRole("button", {
      name: `Hapus temuan ${CRITICAL.name}`,
    });
    const deletes = () =>
      audit.mockedApi.filter((entry) => entry === "temuan:DELETE").length;

    await remove.click();
    const dialog = page.getByRole("dialog", { name: "Hapus temuan ini?" });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(CRITICAL.name);
    await dialog.getByRole("button", { name: "Batal" }).click();
    await expect(dialog).toHaveCount(0);
    expect(deletes()).toBe(0);
    await expect(remove).toBeVisible();

    await remove.click();
    await dialog.getByRole("button", { name: "Hapus temuan" }).click();
    await expect(remove).toHaveCount(0);
    expect(deletes()).toBe(1);
    await expect(page.getByTestId("sidak-session-summary")).toContainText(
      "1 temuan",
    );
    expectIsolation(audit);
  });
});
