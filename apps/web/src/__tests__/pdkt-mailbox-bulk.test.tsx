import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  RouterProvider,
  createRouter,
  createRootRoute,
  createRoute,
} from "@tanstack/react-router";
import PdktSimulation from "./helpers/PdktSimulationHarness";

const useApiMock = vi.hoisted(() => vi.fn());

const mockNotify = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  warning: vi.fn(),
  info: vi.fn(),
}));

vi.mock("../hooks/useApi", () => ({
  useApi: (...args: unknown[]) => useApiMock(...args),
}));

const mockPdktPost = vi.hoisted(() => vi.fn());

vi.mock("../lib/toast", () => ({
  notify: mockNotify,
}));

vi.mock("../lib/api", () => ({
  pdktClient: {
    settings: { $get: vi.fn().mockResolvedValue(null) },
    history: { $get: vi.fn().mockResolvedValue([]) },
    mailbox: {
      "batch-delete": { $post: (...args: unknown[]) => mockPdktPost(...args) },
    },
  },
  unwrapResponse: (x: any) => x,
}));

function renderSimulation() {
  const rootRoute = createRootRoute();
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/",
    component: PdktSimulation,
  });
  const routeTree = rootRoute.addChildren([indexRoute]);
  const router = createRouter({ routeTree });
  render(<RouterProvider router={router} />);
}

// Mode pilih kini dibuka dari menu "Menu lainnya" di kotak masuk.
async function openBulkMode(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Menu lainnya" }));
  await user.click(
    await screen.findByRole("menuitem", { name: "Pilih beberapa" }),
  );
}

// Hapus massal kini dikonfirmasi lewat dialog, bukan window.confirm.
async function deleteSelected(
  user: ReturnType<typeof userEvent.setup>,
  count: number,
) {
  await user.click(screen.getByRole("button", { name: `Hapus ${count} email` }));
  const dialog = await screen.findByRole("dialog", { name: `Hapus ${count} email?` });
  await user.click(within(dialog).getByRole("button", { name: "Hapus email" }));
}

describe("PDKT Mailbox Bulk Delete UX", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    const mockMailboxItems = [
      {
        id: "m1",
        status: "open",
        sender_name: "Sender One",
        sender_email: "sender1@test.com",
        subject: "Subject One",
        created_at: new Date().toISOString(),
        inbound_email: { body: "Inbound body text" },
        emails_thread: [{ body: "Inbound body text", isAgent: false }],
        permissions: { can_delete: true },
      },
      {
        id: "m2",
        status: "open",
        sender_name: "Sender Two",
        sender_email: "sender2@test.com",
        subject: "Subject Two",
        created_at: new Date().toISOString(),
        inbound_email: { body: "Inbound body text 2" },
        emails_thread: [{ body: "Inbound body text 2", isAgent: false }],
        permissions: { can_delete: true },
      },
    ];

    useApiMock.mockReturnValue({
      data: mockMailboxItems,
      loading: false,
      refetch: vi.fn(),
    });
  });

  it(
    "toggles bulk selection mode and shows checkboxes",
    { timeout: 15_000 },
    async () => {
      const user = userEvent.setup();
      renderSimulation();

      await openBulkMode(user);

      expect(screen.getAllByRole("checkbox")).toHaveLength(2);

      await user.click(screen.getByRole("button", { name: "Batal" }));
      expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    },
  );

  it("selects items and triggers bulk delete", async () => {
    mockPdktPost.mockResolvedValue({
      successCount: 2,
      failureCount: 0,
      errors: [],
    });
    const user = userEvent.setup();
    renderSimulation();

    await openBulkMode(user);
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);

    await deleteSelected(user, 2);

    await waitFor(() => {
      expect(mockPdktPost).toHaveBeenCalledWith({
        json: { ids: ["m1", "m2"] },
      });
      expect(mockNotify.success).toHaveBeenCalledWith("2 email dihapus.");
    });
  });

  it("shows partial result warning when some selected emails fail to delete", async () => {
    mockPdktPost.mockResolvedValue({
      successCount: 1,
      failureCount: 1,
      errors: ["Email dengan ID m2 tidak diizinkan untuk dihapus oleh Anda."],
    });
    const user = userEvent.setup();
    renderSimulation();

    await openBulkMode(user);
    const checkboxes = screen.getAllByRole("checkbox");
    await user.click(checkboxes[0]);
    await user.click(checkboxes[1]);
    await deleteSelected(user, 2);

    await waitFor(() => {
      expect(mockNotify.warning).toHaveBeenCalledTimes(1);
    });
    const [message] = mockNotify.warning.mock.calls[0] as [string];
    expect(message).toContain("1 email dihapus.");
    expect(message).toContain("1 email tidak bisa dihapus");
    // Pesan server memuat ID email dan tidak boleh tampil ke pengguna.
    expect(message).not.toContain("m2");
  });
});
