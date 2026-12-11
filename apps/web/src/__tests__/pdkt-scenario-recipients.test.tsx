import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ScenarioRecipientsField } from "../routes/pdkt/components/settings/scenarios/ScenarioRecipientsField";
import type { PdktScenario } from "@trainers/types";

describe("PDKT scenario recipient editor", () => {
  it("adds, removes, and saves per-scenario recipient targets", async () => {
    const user = userEvent.setup();
    const onSaveMock = vi.fn();

    function TestHarness() {
      const [draft, setDraft] = useState<Partial<PdktScenario>>({
        recipientMode: "single",
        recipientEmails: [],
      });

      return (
        <div>
          <h4 id="recipients-test-title">Arah balasan</h4>
          <ScenarioRecipientsField
            draft={draft}
            labelledBy="recipients-test-title"
            onDraftChange={(updates) =>
              setDraft((prev) => ({ ...prev, ...updates }))
            }
          />
          <button type="button" onClick={() => onSaveMock(draft)}>
            Commit
          </button>
        </div>
      );
    }

    render(<TestHarness />);

    // Since #59/#60 the primary recipient is a radio group of reply
    // directions instead of a "Lawan Bicara Utama" select.
    const directions = screen.getByRole("radiogroup", { name: "Arah balasan" });
    expect(directions).toBeInTheDocument();
    const directToOjk = screen.getByRole("radio", { name: /Langsung ke OJK/ });
    expect(directToOjk).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /Hanya tembusan ke OJK/ }));
    expect(
      screen.getByRole("radio", { name: /Hanya tembusan ke OJK/ }),
    ).toBeChecked();
    await user.click(directToOjk);
    expect(directToOjk).toBeChecked();
    expect(screen.queryByLabelText(/Mode Penerima/)).toBeNull();
    expect(screen.getByText("konsumen@ojk.go.id")).toBeDefined();
    expect(screen.getByText("Disertakan otomatis.")).toBeDefined();
    expect(screen.getByText("Belum ada email tambahan.")).toBeDefined();
    await user.click(screen.getByRole("button", { name: /tambah email/i }));
    await user.click(screen.getByRole("button", { name: /tambah email/i }));

    const recipientInputs = screen.getAllByPlaceholderText(
      "email.tambahan@domain.com",
    );
    await user.type(recipientInputs[0], "alpha@test.com");
    await user.type(recipientInputs[1], "beta@test.com");

    await user.click(screen.getByRole("button", { name: /hapus email 2/i }));
    expect(screen.queryByDisplayValue("beta@test.com")).toBeNull();

    await user.click(screen.getByRole("button", { name: /commit/i }));

    expect(onSaveMock).toHaveBeenCalledWith(
      expect.objectContaining({
        primaryRecipientType: "ojk",
        recipientMode: "multiple",
        recipientEmails: ["alpha@test.com"],
      }),
    );
  });
});
