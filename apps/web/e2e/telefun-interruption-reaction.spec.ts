import { expect, test, type Page } from "@playwright/test";
import {
  expectHermetic,
  openHermeticShell,
  type ApiMock,
} from "./helpers/hermeticShell";
import {
  mockTelefunVoiceServer,
  telefunMocks,
} from "./helpers/telefunFixtures";

/**
 * Prompt lama (/telefun?prompt=lama), jalan kembali dari prompt ringkas.
 * Telefun — reaksi konsumen AI saat agen memotong kalimatnya (hermetic).
 * Konsumen Marah dan Kritis menegur secara wajar, satu kalimat per kejadian,
 * dan tetap memberi giliran supaya model full duplex (GPT-Live 1.1) tetap
 * berhenti bicara saat disela. Tipe lain tidak menegur.
 */

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
      "--autoplay-policy=no-user-gesture-required",
    ],
  },
  permissions: ["microphone"],
});

const NEW_ID = "telefun-interruption-1";

function callMocks(settings: unknown): ApiMock[] {
  return [
    ...telefunMocks([], settings),
    {
      method: "POST",
      path: "/api/v1/telefun/sessions",
      body: { success: true, data: { id: NEW_ID, simulationSubject: null } },
    },
    {
      method: "GET",
      path: "/api/v1/ai/usage/summary",
      body: { success: true, data: null },
    },
  ];
}

async function configuredPrompt(
  page: Page,
  consumerTypeId: string,
): Promise<string> {
  const messages: Record<string, unknown>[] = [];
  await mockTelefunVoiceServer(page, NEW_ID, messages);
  const audit = await openHermeticShell(page, {
    path: "/telefun?prompt=lama",
    apiMocks: callMocks({
      preferredConsumerTypeId: consumerTypeId,
      telefunModelId: "openai-gpt-live-1.1",
      telefunTransport: "gemini-live",
    }),
    waitForUrl: /\/telefun/,
    expectedThirdPartyHosts: ["randomuser.me"],
  });

  await page
    .getByRole("button", { name: /^Mulai simulasi/ })
    .click({ timeout: 20000 });
  const picker = page.getByRole("dialog", { name: "Siapa yang berlatih?" });
  const start = picker.getByRole("button", { name: "Mulai panggilan" });
  await expect(start).toBeEnabled({ timeout: 15000 });
  await start.click();
  const call = page.getByRole("region", { name: "Panggilan" });
  await expect(call.getByRole("status").first()).toHaveText("Giliran Anda", {
    timeout: 20000,
  });

  const configure = messages.find(
    (message) => message.type === "telefun_session_configure",
  ) as { instructions?: unknown } | undefined;
  expect(typeof configure?.instructions).toBe("string");
  expectHermetic(audit);
  return configure!.instructions as string;
}

const annoyed = [
  {
    id: "marah",
    remark: "Saya belum selesai ngomong, dengerin dulu dong.",
  },
  {
    id: "kritis",
    remark: "Maaf, saya belum selesai menjelaskan.",
  },
];

for (const profile of annoyed) {
  test(`konsumen ${profile.id} menegur wajar saat dipotong agen, tetap memberi giliran`, async ({
    page,
  }) => {
    const prompt = await configuredPrompt(page, profile.id);
    const reaction = prompt.slice(
      prompt.indexOf("REAKSI TERHADAP PERLAKUAN AGEN:"),
    );

    expect.soft(reaction).toContain(profile.remark);
    expect.soft(reaction).toContain("tetap beri giliran");
    // Gumaman agen bukan memotong; teguran tidak diulang dan tidak kasar.
    expect.soft(reaction).toContain("bukan memotong");
    expect.soft(reaction).toContain("cukup satu kalimat per kejadian");
    expect.soft(reaction).toContain("tanpa memaki");
    // Aturan full duplex tetap ada: konsumen berhenti saat agen menyela.
    expect
      .soft(prompt)
      .toContain("Beri giliran bila agen menyela untuk bicara");
  });
}

for (const id of ["ramah", "bingung", "terburu-buru", "pasrah"]) {
  test(`konsumen ${id} tidak menegur saat dipotong agen`, async ({ page }) => {
    const prompt = await configuredPrompt(page, id);

    expect.soft(prompt).not.toContain("belum selesai ngomong");
    expect.soft(prompt).not.toContain("belum selesai menjelaskan");
    expect.soft(prompt).not.toContain("cukup satu kalimat per kejadian");
    expect
      .soft(prompt)
      .toContain("Beri giliran bila agen menyela untuk bicara");
  });
}
