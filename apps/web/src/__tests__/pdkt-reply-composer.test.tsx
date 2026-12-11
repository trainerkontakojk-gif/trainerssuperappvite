import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ReplyComposer } from "../routes/pdkt/components/ReplyComposer";

const baseProps = {
  recipient: "same@example.com",
  subject: "Re: Same subject",
  onSend: vi.fn(),
  isLoading: false,
};

// The composer is now the Tanggapi stage (#61): a labelled field, no close
// button, and a confirmation dialog before sending.
const replyField = () => screen.getByLabelText("Balasan Anda");

describe("ReplyComposer draft identity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps drafts for identical recipient and subject separate by mailbox ID", () => {
    const { unmount } = render(
      <ReplyComposer {...baseProps} mailboxId="mailbox-a" />,
    );
    fireEvent.change(replyField(), {
      target: { value: "Draft A" },
    });
    vi.advanceTimersByTime(500);
    unmount();

    render(<ReplyComposer {...baseProps} mailboxId="mailbox-b" />);
    expect(replyField()).toHaveValue(
      "",
    );
    fireEvent.change(replyField(), {
      target: { value: "Draft B" },
    });
    vi.advanceTimersByTime(500);

    expect(localStorage.getItem("pdkt_draft_mailbox-a")).toBe("Draft A");
    expect(localStorage.getItem("pdkt_draft_mailbox-b")).toBe("Draft B");
  });

  it("loads a fresh draft when the caller remounts for another mailbox", () => {
    localStorage.setItem("pdkt_draft_mailbox-a", "Draft A");
    const { rerender } = render(
      <ReplyComposer {...baseProps} mailboxId="mailbox-a" key="mailbox-a" />,
    );
    expect(replyField()).toHaveValue(
      "Draft A",
    );

    rerender(
      <ReplyComposer {...baseProps} mailboxId="mailbox-b" key="mailbox-b" />,
    );
    expect(replyField()).toHaveValue(
      "",
    );
  });

  it("saves the active mailbox draft when leaving and removes it after a confirmed send", async () => {
    const first = render(<ReplyComposer {...baseProps} mailboxId="mailbox-a" />);
    fireEvent.change(replyField(), { target: { value: "Draft A" } });
    first.unmount();
    expect(localStorage.getItem("pdkt_draft_mailbox-a")).toBe("Draft A");

    const onSend = vi.fn(async () => true);
    render(
      <ReplyComposer {...baseProps} mailboxId="mailbox-a" onSend={onSend} />,
    );
    expect(replyField()).toHaveValue("Draft A");
    fireEvent.change(replyField(), { target: { value: "Final A" } });
    fireEvent.click(screen.getByRole("button", { name: "Kirim balasan" }));
    const confirmButtons = screen.getAllByRole("button", {
      name: "Kirim balasan",
    });
    await act(async () => {
      fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    });

    expect(onSend).toHaveBeenCalledWith("Final A");
    expect(localStorage.getItem("pdkt_draft_mailbox-a")).toBeNull();
  });
});
