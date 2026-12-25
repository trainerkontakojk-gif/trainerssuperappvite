import { useState } from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SettingsModal } from "../routes/pdkt/components/SettingsModal";
import {
  TEXT_MODELS,
  type PdktAppSettings as AppSettings,
} from "../routes/pdkt/pdktSettings";
import { ApiError } from "../lib/api";
import { notify } from "../lib/toast";

vi.mock("framer-motion", async () => {
  const actual = (await vi.importActual("framer-motion")) as any;
  return {
    ...actual,
    motion: {
      ...actual.motion,
      div: ({ children, ...props }: any) => <div {...props}>{children}</div>,
    },
    AnimatePresence: ({ children }: any) => <>{children}</>,
  };
});
vi.mock("../lib/toast", () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}));

const initialSettings: AppSettings = {
  scenarios: [
    {
      id: "s-1",
      category: "Kepatuhan",
      title: "SOP",
      description: "Deskripsi",
      isActive: true,
    },
  ],
  consumerTypes: [
    {
      id: "c-1",
      name: "Nasabah Ramah",
      description: "Kooperatif",
      difficulty: "Easy",
    },
  ],
  enableImageGeneration: true,
  globalConsumerTypeId: "random",
  selectedModel: "gemini-3.1-flash-lite",
  consumerNameMentionPattern: "random",
  writingStyleMode: "training",
  customIdentity: {
    senderName: "Jane Doe",
    email: "jane@example.com",
    city: "Bandung",
    bodyName: "Jane",
  },
};

function renderModal(
  overrides: Partial<React.ComponentProps<typeof SettingsModal>> = {},
) {
  const onSave = vi.fn().mockResolvedValue(undefined);
  const onClose = vi.fn();
  const {
    settings = initialSettings,
    onSave: save = onSave,
    ...props
  } = overrides;
  // Like the page: a successful save becomes the settings the dialog shows.
  function Host() {
    const [saved, setSaved] = useState(settings);
    return (
      <SettingsModal
        isOpen
        onClose={onClose}
        settings={saved}
        onSave={async (next) => {
          await save(next);
          setSaved(next);
        }}
        defaultScenarios={initialSettings.scenarios}
        defaultConsumerTypes={initialSettings.consumerTypes}
        {...props}
      />
    );
  }
  render(<Host />);
  return { onSave, onClose };
}

function desktopMedia(query: string) {
  return {
    matches: query.includes("min-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList;
}

type User = ReturnType<typeof userEvent.setup>;

type Identity = {
  senderName: string;
  bodyName: string;
  email: string;
  city: string;
};

const MANUAL_SCENARIO = {
  ...initialSettings.scenarios[0],
  alwaysUseSampleEmail: true,
  sampleEmailTemplate: {
    subject: "Kendala transaksi",
    body: "Saya ingin menyampaikan kendala transaksi ini.",
  },
};

// Editor skenario sejak #60 berupa satu halaman (Kasus, Arah balasan,
// Kunci jawaban, lalu Opsi tambahan), bukan lagi wizard tiga tahap.
function editor() {
  const form = document.getElementById("scenario-form");
  expect(form).not.toBeNull();
  return within(form!);
}

function openNewScenario(user: User) {
  return user.click(screen.getByRole("button", { name: "Skenario baru" }));
}

function openEditScenario(user: User, title = "SOP") {
  return user.click(screen.getByRole("button", { name: `Ubah ${title}` }));
}

function pickOption(dropdown: HTMLElement, name: string) {
  fireEvent.click(dropdown);
  const option = screen.getByRole("option", { name });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.click(option);
}

async function fillCase(user: User, title = " Wizard") {
  pickOption(editor().getByRole("combobox", { name: "Kategori" }), "Kepatuhan");
  fireEvent.change(editor().getByLabelText(/Judul skenario/), {
    target: { value: title },
  });
  fireEvent.change(editor().getByLabelText(/Ringkasan masalah/), {
    target: { value: " Konteks" },
  });
}

async function openAdvanced(user: User) {
  const details = editor()
    .getByText("Opsi tambahan: identitas pengirim dan lampiran")
    .closest("details")!;
  if (!details.open) {
    await user.click(
      editor().getByText("Opsi tambahan: identitas pengirim dan lampiran"),
    );
  }
  return details;
}

function fillScenarioIdentity(identity: Identity) {
  fireEvent.change(editor().getByLabelText(/Nama lengkap/), {
    target: { value: identity.senderName },
  });
  fireEvent.change(editor().getByLabelText(/Nama panggilan/), {
    target: { value: identity.bodyName },
  });
  fireEvent.change(editor().getByLabelText(/Alamat email/), {
    target: { value: identity.email },
  });
  fireEvent.change(editor().getByLabelText(/Kota/), {
    target: { value: identity.city },
  });
}

function applyButton() {
  return editor().getByRole("button", {
    name: "Simpan skenario",
  });
}

/** Saves the scenario straight to the server and returns to the list. */
async function saveScenario(user: User) {
  await user.click(applyButton());
  await waitFor(() =>
    expect(document.getElementById("scenario-form")).toBeNull(),
  );
}

function openConsumers(user: User) {
  return user.click(screen.getByRole("tab", { name: /^Konsumen/ }));
}

async function chooseRealisticStyle(user: User) {
  await openConsumers(user);
  await user.click(screen.getByRole("radio", { name: /^Realistis/ }));
}

async function createScenarioWithIdentity(
  user: User,
  title: string,
  identity: Identity,
) {
  await openNewScenario(user);
  await fillCase(user, title);
  await openAdvanced(user);
  fillScenarioIdentity(identity);
  await saveScenario(user);
}

function fileInput() {
  return document.querySelector(
    "#scenario-attachment-upload",
  ) as HTMLInputElement;
}

function saveSettings(user: User) {
  return user.click(screen.getByRole("button", { name: "Simpan" }));
}

function controlledFileReader() {
  class ControlledFileReader {
    static instances: ControlledFileReader[] = [];
    result: string | ArrayBuffer | null = null;
    onloadend: (() => void) | null = null;
    onerror: (() => void) | null = null;

    readAsDataURL() {
      ControlledFileReader.instances.push(this);
    }

    complete(result: string | ArrayBuffer | null) {
      this.result = result;
      this.onloadend?.();
    }

    fail() {
      this.onerror?.();
      this.onloadend?.();
    }
  }
  vi.stubGlobal("FileReader", ControlledFileReader);
  return ControlledFileReader;
}

describe("PDKT scenario editor", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // "Pulihkan bawaan" sits in the footer on desktop, in a menu on phones.
    vi.spyOn(window, "matchMedia").mockImplementation(desktopMedia);
    vi.mocked(notify.error).mockClear();
    vi.mocked(notify.warning).mockClear();
  });

  it("shows the PDKT model registry in the AI tab", async () => {
    const user = userEvent.setup();
    renderModal();

    await user.click(screen.getByRole("tab", { name: /^AI & gambar/ }));
    fireEvent.click(screen.getByRole("combobox", { name: "Model AI" }));

    // The default model's label also says that it is the default.
    const labels = screen
      .getAllByRole("option")
      .map((option) => option.textContent ?? "");
    expect(labels).toHaveLength(TEXT_MODELS.length);
    for (const model of TEXT_MODELS) {
      expect(labels.some((label) => label.startsWith(model.name))).toBe(true);
    }
    expect(screen.queryByText(/OpenRouter/i)).toBeNull();
  });

  it("opens a new scenario in the single-page editor with AI as the default mode", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);

    expect(
      editor().getByRole("heading", { name: "Skenario baru" }),
    ).toBeDefined();
    const mode = editor().getByRole("radiogroup", {
      name: "Isi email dibuat oleh",
    });
    expect(
      within(mode).getByRole("radio", { name: "Dibuat AI tiap sesi" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(editor().getByLabelText(/Ringkasan masalah/)).toBeDefined();
    expect(editor().queryByRole("textbox", { name: /^Isi email/ })).toBeNull();

    await user.click(
      within(mode).getByRole("radio", { name: "Ditulis sendiri (email tetap)" }),
    );
    expect(editor().getByRole("textbox", { name: /^Isi email/ })).toBeDefined();
    expect(editor().queryByLabelText(/Ringkasan masalah/)).toBeNull();
    expect(editor().queryByRole("button", { name: "Generate" })).toBeNull();
  });

  it("reopens manual scenarios directly in the manual mode", async () => {
    const user = userEvent.setup();
    renderModal({
      settings: { ...initialSettings, scenarios: [MANUAL_SCENARIO] },
    });

    await openEditScenario(user);

    expect(
      editor().getByRole("radio", { name: "Ditulis sendiri (email tetap)" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(editor().getByRole("textbox", { name: /^Isi email/ })).toHaveValue(
      "Saya ingin menyampaikan kendala transaksi ini.",
    );
    expect(editor().queryByRole("button", { name: "Generate" })).toBeNull();
  });

  it("offers save and delete while editing an existing scenario", async () => {
    const user = userEvent.setup();
    renderModal({
      settings: { ...initialSettings, scenarios: [MANUAL_SCENARIO] },
    });

    await openEditScenario(user);

    expect(
      editor().getByRole("heading", { name: "Ubah skenario" }),
    ).toBeDefined();
    expect(
      editor().getByRole("button", { name: "Simpan skenario" }),
    ).toBeDefined();
    expect(
      editor().getByRole("button", { name: "Hapus skenario" }),
    ).toBeDefined();
  });

  it("saves and reloads the optional evaluation-only expected answer", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await openNewScenario(user);
    await fillCase(user, "Jawaban Referensi");

    const expectedAnswer = "Berikan nomor laporan dan estimasi tindak lanjut.";
    const field = editor().getByRole("textbox", { name: "Kunci jawaban" });
    expect(
      screen.getByText(/tanpa pernah menampilkannya ke peserta/i),
    ).toBeDefined();
    fireEvent.change(field, { target: { value: expectedAnswer } });
    expect(
      editor().getByRole("radio", { name: /Langsung ke OJK/ }),
    ).toBeChecked();

    await saveScenario(user);
    await openEditScenario(user, "Jawaban Referensi");
    expect(editor().getByRole("textbox", { name: "Kunci jawaban" })).toHaveValue(
      expectedAnswer,
    );
    await user.click(editor().getByRole("button", { name: "Batal" }));

    expect(onSave.mock.calls[0][0].scenarios).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: "Jawaban Referensi",
          primaryRecipientType: "ojk",
          expectedAnswer,
        }),
      ]),
    );
  });

  it("loads an existing expected answer into the scenario editor", async () => {
    const user = userEvent.setup();
    renderModal({
      settings: {
        ...initialSettings,
        scenarios: [
          {
            ...initialSettings.scenarios[0],
            expectedAnswer: "Sampaikan nomor laporan kepada konsumen.",
          },
        ],
      },
    });

    await openEditScenario(user);

    expect(editor().getByRole("textbox", { name: "Kunci jawaban" })).toHaveValue(
      "Sampaikan nomor laporan kepada konsumen.",
    );
  });

  it("renders the three editor sections and blocks an incomplete scenario", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);

    for (const heading of ["Kasus", "Arah balasan", "Kunci jawaban"]) {
      expect(editor().getByRole("heading", { name: heading })).toBeDefined();
    }
    expect(editor().getAllByText("Wajib").length).toBeGreaterThan(0);
    expect(editor().getByRole("button", { name: "Batal" })).toBeDefined();

    await user.click(applyButton());

    expect(editor().getByText("Judul skenario wajib diisi.")).toBeDefined();
    expect(editor().getByText("Kategori wajib diisi.")).toBeDefined();
    expect(editor().getByText("Ringkasan masalah wajib diisi.")).toBeDefined();
    await waitFor(() =>
      expect(document.activeElement).toBe(
        editor().getByLabelText(/Judul skenario/),
      ),
    );
    expect(document.getElementById("scenario-form")).not.toBeNull();
  });

  it("keeps the editor body scrollable with a fixed footer", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);

    const scenarioPanel = document.querySelector('[data-slot="tabs-content"]');
    expect(scenarioPanel).toHaveClass(
      "min-h-0",
      "flex",
      "flex-1",
      "flex-col",
      "overflow-hidden",
    );

    const form = document.getElementById("scenario-form")!;
    const body = form.querySelector(":scope > div");
    const footer = form.querySelector(":scope > footer");
    expect(body).toHaveClass("min-h-0", "flex-1", "overflow-y-auto");
    expect(footer).toHaveClass("shrink-0");

    const details = editor()
      .getByText("Opsi tambahan: identitas pengirim dan lampiran")
      .closest("details");
    expect(details).not.toHaveAttribute("open");
    await openAdvanced(user);
    expect(details).toHaveAttribute("open");
    expect(body).toHaveClass("overflow-y-auto");
    expect(footer).toHaveClass("shrink-0");
  });

  it("shows and updates the scenario description character counter", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);

    const description = editor().getByLabelText(/Ringkasan masalah/);
    expect(editor().getByText("0 / 50.000")).toBeDefined();
    expect(description).toHaveAttribute("maxLength", "50000");
    expect(description).toHaveAttribute(
      "aria-describedby",
      "scenario-description-counter",
    );
    expect(editor().queryByText("Ringkasan masalah wajib diisi.")).toBeNull();

    fireEvent.change(description, { target: { value: "Konteks" } });
    expect(editor().getByText("7 / 50.000")).toBeDefined();

    await user.clear(description);
    await user.click(applyButton());
    expect(editor().getByText("Ringkasan masalah wajib diisi.")).toBeDefined();
    expect(description).toHaveAttribute(
      "aria-describedby",
      "scenario-description-counter scenario-description-error",
    );
  });

  it("does not truncate a loaded over-limit scenario description", async () => {
    const user = userEvent.setup();
    renderModal({
      settings: {
        ...initialSettings,
        scenarios: [
          {
            ...initialSettings.scenarios[0],
            description: "x".repeat(50_001),
          },
        ],
      },
    });

    await openEditScenario(user);

    expect(editor().getByLabelText(/Ringkasan masalah/)).toHaveValue(
      "x".repeat(50_001),
    );
    expect(editor().getByText("50.001 / 50.000")).toBeDefined();
  });

  it("keeps the scenario identity optional and retains it while editing", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal({
      settings: {
        ...initialSettings,
        customIdentity: { senderName: "", email: "", city: "", bodyName: "" },
      },
    });
    await openNewScenario(user);
    await fillCase(user);
    await openAdvanced(user);

    const identityInputs = ["Nama lengkap", "Nama panggilan", "Alamat email", "Kota"];
    for (const label of identityInputs) {
      const field = editor().getByLabelText(new RegExp(label));
      expect(field).not.toBeRequired();
    }
    expect(editor().getAllByText("Opsional").length).toBeGreaterThanOrEqual(4);

    await user.type(editor().getByLabelText(/Nama lengkap/), "Profil Baru");
    // Menutup dan membuka lagi Opsi tambahan tidak menghapus isian.
    await user.click(
      editor().getByText("Opsi tambahan: identitas pengirim dan lampiran"),
    );
    await openAdvanced(user);
    expect(editor().getByDisplayValue("Profil Baru")).toBeDefined();

    await saveScenario(user);
    expect(onSave.mock.calls[0][0].scenarios.at(-1)).toMatchObject({
      title: expect.stringContaining("Wizard"),
      identity: { name: "Profil Baru" },
    });
  });

  it("isolates scenario identity from global identity and saves the override", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await openNewScenario(user);
    await fillCase(user);
    await openAdvanced(user);
    fillScenarioIdentity({
      senderName: "Scenario Sender",
      bodyName: "Scenario",
      email: "scenario@example.com",
      city: "Surabaya",
    });
    expect(
      editor().getByText(
        "Kosongkan untuk memakai pengaturan di tab Konsumen.",
      ),
    ).toBeDefined();

    await saveScenario(user);

    const savedSettings = onSave.mock.calls[0][0];
    expect(savedSettings.customIdentity).toEqual(
      initialSettings.customIdentity,
    );
    expect(savedSettings.scenarios).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          identity: {
            name: "Scenario Sender",
            bodyName: "Scenario",
            email: "scenario@example.com",
            city: "Surabaya",
          },
        }),
      ]),
    );
  });

  it("keeps distinct scenario identity overrides isolated when reopening each edit", async () => {
    const user = userEvent.setup();
    renderModal();

    await createScenarioWithIdentity(user, "Alpha", {
      senderName: "Alpha Sender",
      bodyName: "Alpha",
      email: "alpha@example.com",
      city: "Alpha City",
    });
    await createScenarioWithIdentity(user, "Beta", {
      senderName: "Beta Sender",
      bodyName: "Beta",
      email: "beta@example.com",
      city: "Beta City",
    });

    for (const [title, identity] of [
      ["Alpha", ["Alpha Sender", "Alpha", "alpha@example.com", "Alpha City"]],
      ["Beta", ["Beta Sender", "Beta", "beta@example.com", "Beta City"]],
    ] as const) {
      await openEditScenario(user, title);
      await openAdvanced(user);
      expect(editor().getByLabelText(/Nama lengkap/)).toHaveValue(identity[0]);
      expect(editor().getByLabelText(/Nama panggilan/)).toHaveValue(
        identity[1],
      );
      expect(editor().getByLabelText(/Alamat email/)).toHaveValue(identity[2]);
      expect(editor().getByLabelText(/Kota/)).toHaveValue(identity[3]);
      await user.click(editor().getByRole("button", { name: "Batal" }));
      await waitFor(() =>
        expect(document.getElementById("scenario-form")).toBeNull(),
      );
    }
  });

  it("canceling a scenario identity edit leaves the global identity unchanged", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);
    await fillCase(user);
    await openAdvanced(user);
    await user.type(editor().getByLabelText(/Nama lengkap/), "Canceled Scenario");
    await user.click(editor().getByRole("button", { name: "Batal" }));
    await user.click(
      await screen.findByRole("button", { name: "Buang perubahan" }),
    );

    await openConsumers(user);
    expect(screen.getByLabelText(/Nama lengkap/)).toHaveValue("Jane Doe");
  });

  it("shows reply directions, recipients, answer key and attachments without an email preview", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);

    expect(editor().queryByText(/Pratinjau Email/i)).toBeNull();
    expect(
      editor().queryByRole("button", { name: /Buat (Pratinjau|Ulang)/i }),
    ).toBeNull();

    const directions = editor().getByRole("radiogroup", {
      name: "Arah balasan",
    });
    expect(within(directions).getAllByRole("radio")).toHaveLength(3);
    expect(
      within(directions).getByRole("radio", { name: /Langsung ke OJK/ }),
    ).toBeChecked();
    expect(editor().getByText("Email penerima lain")).toBeDefined();
    expect(editor().getByText("Disertakan otomatis.")).toBeDefined();

    const recipientSection = document.getElementById(
      "scenario-recipient-targets",
    )!;
    const expectedAnswer = editor().getByRole("textbox", {
      name: "Kunci jawaban",
    });
    expect(
      recipientSection.compareDocumentPosition(expectedAnswer) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await openAdvanced(user);
    const attachmentSection = document.getElementById("scenario-attachments")!;
    expect(editor().getByText("Lampiran (opsional)")).toBeDefined();
    expect(editor().getByText("Pilih gambar atau PDF")).toBeDefined();
    expect(
      expectedAnswer.compareDocumentPosition(attachmentSection) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("saves a manually written email as the scenario description", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await openNewScenario(user);
    await user.click(
      editor().getByRole("radio", { name: "Ditulis sendiri (email tetap)" }),
    );
    pickOption(editor().getByRole("combobox", { name: "Kategori" }), "Kepatuhan");
    await user.type(editor().getByLabelText(/Judul skenario/), "Email Manual");
    const body = editor().getByRole("textbox", { name: /^Isi email/ });
    await user.type(body, "Isi email yang ditulis trainer.");
    await user.clear(body);
    await user.type(body, "Email manual yang diperbarui.");

    await saveScenario(user);

    expect(onSave.mock.calls[0][0].scenarios.at(-1)).toMatchObject({
      description: "Email manual yang diperbarui.",
      alwaysUseSampleEmail: true,
      sampleEmailTemplate: {
        body: "Email manual yang diperbarui.",
      },
    });
  });

  it("preserves normalized OJK recipients through the editor and outer save", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await openNewScenario(user);
    await fillCase(user);

    await user.click(editor().getByRole("radio", { name: /Langsung ke OJK/ }));
    await user.click(editor().getByRole("button", { name: "Tambah email" }));
    fireEvent.change(
      editor().getByRole("textbox", { name: "Email tambahan 1" }),
      { target: { value: "Compliance@Example.com" } },
    );
    await user.click(editor().getByRole("button", { name: "Tambah email" }));
    fireEvent.change(
      editor().getByRole("textbox", { name: "Email tambahan 2" }),
      { target: { value: "audit@example.com" } },
    );

    await saveScenario(user);

    expect(onSave).toHaveBeenCalledTimes(1);
    const savedScenario = onSave.mock.calls[0][0].scenarios.find(
      (scenario: AppSettings["scenarios"][number]) =>
        scenario.title.includes("Wizard"),
    );
    expect(savedScenario).toEqual(
      expect.objectContaining({
        primaryRecipientType: "ojk",
        recipientMode: "multiple",
        recipientEmails: ["compliance@example.com", "audit@example.com"],
      }),
    );
    expect(savedScenario).not.toHaveProperty("isLicensed");
  });

  it("preserves legacy and supported scenario fields during an unrelated global save", async () => {
    const user = userEvent.setup();
    const legacyScenario = {
      id: "legacy-scenario",
      category: "Kepatuhan",
      title: "Legacy SOP",
      description: "Legacy description",
      isActive: false,
      primaryRecipientType: "reported_company",
      recipientMode: "multiple",
      recipientEmails: ["Legacy@Example.com"],
      script: "Legacy script",
      sampleEmailTemplate: { subject: "Legacy subject", body: "Legacy body" },
      alwaysUseSampleEmail: true,
      attachmentImages: ["data:image/png;base64,legacy"],
      isLicensed: true,
      legacyMetadata: { importedFrom: "v1" },
    } as unknown as AppSettings["scenarios"][number];
    const { onSave } = renderModal({
      settings: { ...initialSettings, scenarios: [legacyScenario] },
    });

    await chooseRealisticStyle(user);
    await saveSettings(user);

    expect(onSave).toHaveBeenCalled();
    const savedScenario = onSave.mock.calls.at(-1)![0].scenarios[0];
    expect(savedScenario).toMatchObject({
      id: "legacy-scenario",
      category: "Kepatuhan",
      title: "Legacy SOP",
      description: "Legacy description",
      isActive: false,
      primaryRecipientType: "reported_company",
      recipientMode: "multiple",
      recipientEmails: ["legacy@example.com"],
      script: "Legacy script",
      sampleEmailTemplate: { subject: "Legacy subject", body: "Legacy body" },
      alwaysUseSampleEmail: true,
      attachmentImages: ["data:image/png;base64,legacy"],
      legacyMetadata: { importedFrom: "v1" },
    });
    expect(savedScenario).not.toHaveProperty("isLicensed");
    expect(onSave.mock.calls.at(-1)![0].writingStyleMode).toBe("realistic");
  });

  it("focuses the first invalid recipient row when applying the scenario", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);
    await fillCase(user);
    await user.click(editor().getByRole("button", { name: "Tambah email" }));
    await user.click(editor().getByRole("button", { name: "Tambah email" }));

    fireEvent.change(
      editor().getByRole("textbox", { name: "Email tambahan 1" }),
      { target: { value: "valid@example.com" } },
    );
    fireEvent.change(
      editor().getByRole("textbox", { name: "Email tambahan 2" }),
      { target: { value: "bad" } },
    );

    await user.click(applyButton());

    expect(editor().getByText(/Alamat email tidak valid/)).toBeDefined();
    const invalidRecipient = editor().getByRole("textbox", {
      name: "Email tambahan 2",
    });
    await waitFor(() => expect(document.activeElement).toBe(invalidRecipient));
    expect(invalidRecipient).toHaveAttribute("aria-invalid", "true");
    expect(
      editor().getByRole("textbox", { name: "Email tambahan 1" }),
    ).not.toHaveAttribute("aria-invalid", "true");
  });

  it("accepts PDF attachments and saves only supported normalized scenario fields", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await openNewScenario(user);
    await fillCase(user);
    await openAdvanced(user);
    expect(fileInput().accept).toContain("application/pdf");
    await user.upload(
      fileInput(),
      new File(["%PDF"], "evidence.pdf", { type: "application/pdf" }),
    );
    await waitFor(() =>
      expect(
        editor().getByRole("button", { name: "Hapus lampiran 1" }),
      ).toBeDefined(),
    );
    expect(editor().getByText("PDF")).toBeDefined();

    await saveScenario(user);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        scenarios: expect.arrayContaining([
          expect.objectContaining({
            category: "Kepatuhan",
            title: expect.stringContaining("Wizard"),
            description: "Konteks",
            isActive: true,
            recipientMode: "single",
            recipientEmails: [],
            alwaysUseSampleEmail: false,
            attachmentImages: [
              expect.stringMatching(/^data:application\/pdf;base64,/),
            ],
          }),
        ]),
      }),
    );
  });

  it("removes an attachment through its accessible control", async () => {
    const user = userEvent.setup();
    renderModal();
    await openNewScenario(user);
    await openAdvanced(user);
    await user.upload(
      fileInput(),
      new File(["%PDF"], "evidence.pdf", { type: "application/pdf" }),
    );
    const remove = await editor().findByRole(
      "button",
      { name: "Hapus lampiran 1" },
      { timeout: 15_000 },
    );
    await user.click(remove);
    expect(
      editor().queryByRole("button", { name: "Hapus lampiran 1" }),
    ).toBeNull();
  });

  it("accumulates out-of-order attachment reads and blocks apply until reads finish", async () => {
    const Reader = controlledFileReader();
    try {
      const user = userEvent.setup();
      const { onSave } = renderModal();
      await openNewScenario(user);
      await fillCase(user);
      await openAdvanced(user);
      fireEvent.change(fileInput(), {
        target: {
          files: [new File(["one"], "one.pdf", { type: "application/pdf" })],
        },
      });
      fireEvent.change(fileInput(), {
        target: {
          files: [new File(["two"], "two.png", { type: "image/png" })],
        },
      });
      expect(Reader.instances).toHaveLength(2);
      await waitFor(() => expect(applyButton()).toBeDisabled());
      expect(editor().getByText("Membaca lampiran…")).toBeDefined();

      Reader.instances[1].complete("data:image/png;base64,two");
      Reader.instances[0].complete("data:application/pdf;base64,one");
      await waitFor(() => expect(applyButton()).not.toBeDisabled());
      await saveScenario(user);

      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          scenarios: expect.arrayContaining([
            expect.objectContaining({
              attachmentImages: [
                "data:image/png;base64,two",
                "data:application/pdf;base64,one",
              ],
            }),
          ]),
        }),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("ignores a late attachment completion after cancel and reopen", async () => {
    const Reader = controlledFileReader();
    try {
      const user = userEvent.setup();
      renderModal();
      await openNewScenario(user);
      await fillCase(user);
      await openAdvanced(user);
      fireEvent.change(fileInput(), {
        target: {
          files: [new File(["old"], "old.pdf", { type: "application/pdf" })],
        },
      });
      expect(Reader.instances).toHaveLength(1);

      await user.click(editor().getByRole("button", { name: "Batal" }));
      expect(
        await screen.findByRole("dialog", {
          name: "Buang perubahan skenario?",
        }),
      ).toBeDefined();
      await user.click(screen.getByRole("button", { name: "Buang perubahan" }));
      await openNewScenario(user);
      await openAdvanced(user);
      Reader.instances[0].complete("data:application/pdf;base64,old");

      expect(
        editor().queryByRole("button", { name: "Hapus lampiran 1" }),
      ).toBeNull();
      expect(applyButton()).not.toBeDisabled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("rejects non-string and error FileReader results without attachments", async () => {
    const Reader = controlledFileReader();
    try {
      const user = userEvent.setup();
      renderModal();
      await openNewScenario(user);
      await openAdvanced(user);
      fireEvent.change(fileInput(), {
        target: {
          files: [new File(["bad"], "bad.pdf", { type: "application/pdf" })],
        },
      });
      Reader.instances[0].complete(new ArrayBuffer(1));
      expect(
        editor().queryByRole("button", { name: "Hapus lampiran 1" }),
      ).toBeNull();

      fireEvent.change(fileInput(), {
        target: {
          files: [
            new File(["error"], "error.pdf", { type: "application/pdf" }),
          ],
        },
      });
      vi.mocked(notify.error).mockClear();
      Reader.instances[1].fail();
      expect(notify.error).toHaveBeenCalledTimes(1);
      expect(
        editor().queryByRole("button", { name: "Hapus lampiran 1" }),
      ).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the modal retryable and prevents duplicate settings saves", async () => {
    let rejectSave!: (error: Error) => void;
    const savePromise = new Promise<void>((_, reject) => {
      rejectSave = reject;
    });
    const onSave = vi.fn().mockReturnValue(savePromise);
    const user = userEvent.setup();
    const { onClose } = renderModal({ onSave });

    await chooseRealisticStyle(user);
    await saveSettings(user);
    const savingButton = screen.getByRole("button", { name: "Menyimpan…" });
    expect(savingButton).toBeDisabled();
    await user.click(savingButton);
    expect(onSave).toHaveBeenCalledTimes(1);

    rejectSave(new Error("network failure"));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Simpan" })).not.toBeDisabled(),
    );
    expect(screen.getByText("Pengaturan PDKT")).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("asks before restoring the default settings", async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();
    await user.click(screen.getByRole("button", { name: "Pulihkan bawaan" }));

    const dialog = await screen.findByRole("dialog", {
      name: "Pulihkan pengaturan bawaan?",
    });
    expect(
      within(dialog).getByText(/Skenario dan karakter buatan Anda akan hilang/),
    ).toBeDefined();
    await user.click(within(dialog).getByRole("button", { name: "Batal" }));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows changed-elsewhere guidance for a settings conflict and retains the modal", async () => {
    const user = userEvent.setup();
    const onSave = vi
      .fn()
      .mockRejectedValue(new ApiError("SETTINGS_CONFLICT", "stale settings"));
    renderModal({ onSave });

    await chooseRealisticStyle(user);
    await saveSettings(user);
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        expect.stringContaining("diubah di tempat lain"),
      ),
    );
    expect(screen.getByText("Pengaturan PDKT")).toBeDefined();
  });

  it("preserves the visible draft when reset persistence is rejected", async () => {
    let rejectSave!: (error: Error) => void;
    const onSave = vi.fn().mockReturnValue(
      new Promise<void>((_, reject) => {
        rejectSave = reject;
      }),
    );
    const user = userEvent.setup();
    renderModal({ onSave });

    await openConsumers(user);
    const sender = screen.getByLabelText(/Nama lengkap/);
    await user.clear(sender);
    await user.type(sender, "Draft yang harus dipertahankan");
    await user.click(screen.getByRole("button", { name: "Pulihkan bawaan" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Pulihkan pengaturan bawaan?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Pulihkan bawaan" }),
    );
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(
      screen.getByDisplayValue("Draft yang harus dipertahankan"),
    ).toBeDefined();

    rejectSave(new Error("network failure"));
    await waitFor(() => expect(notify.error).toHaveBeenCalled());
    expect(
      screen.getByDisplayValue("Draft yang harus dipertahankan"),
    ).toBeDefined();
    expect(screen.getByText("Pengaturan PDKT")).toBeDefined();
  });

  it("scopes editor cancel to scenario changes and preserves unrelated modal edits", async () => {
    const user = userEvent.setup();
    renderModal();
    await openConsumers(user);
    const sender = screen.getByLabelText(/Nama lengkap/);
    await user.clear(sender);
    await user.type(sender, "Edit sebelum editor");
    await user.click(screen.getByRole("tab", { name: /Skenario/ }));
    await openNewScenario(user);
    await user.type(editor().getByLabelText(/Judul skenario/), "Editor change");
    await user.click(editor().getByRole("button", { name: "Batal" }));
    await user.click(
      await screen.findByRole("button", { name: "Buang perubahan" }),
    );

    await openConsumers(user);
    expect(screen.getByDisplayValue("Edit sebelum editor")).toBeDefined();
  });

  it("does not confirm when a pristine new scenario follows an edited one", async () => {
    const user = userEvent.setup();
    renderModal();

    await openEditScenario(user);
    await user.click(editor().getByRole("button", { name: "Batal" }));
    await openNewScenario(user);
    await user.click(editor().getByRole("button", { name: "Semua skenario" }));

    expect(
      screen.queryByRole("dialog", { name: "Buang perubahan skenario?" }),
    ).toBeNull();
    expect(document.getElementById("scenario-form")).toBeNull();
  });

  it("confirms before discarding a changed scenario", async () => {
    const user = userEvent.setup();
    const { onClose } = renderModal();
    await openNewScenario(user);
    await user.type(editor().getByLabelText(/Judul skenario/), "Dirty");

    await user.click(editor().getByRole("button", { name: "Semua skenario" }));
    const dialog = await screen.findByRole("dialog", {
      name: "Buang perubahan skenario?",
    });
    await user.click(
      within(dialog).getByRole("button", { name: "Lanjut mengubah" }),
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(editor().getByLabelText(/Judul skenario/)).toHaveValue("Dirty");

    await user.click(editor().getByRole("button", { name: "Semua skenario" }));
    await user.click(
      await screen.findByRole("button", { name: "Buang perubahan" }),
    );
    expect(document.getElementById("scenario-form")).toBeNull();
    expect(screen.getByText("Pengaturan PDKT")).toBeDefined();
    expect(onClose).not.toHaveBeenCalled();
  });
});
