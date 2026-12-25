import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import React from "react";

const useApiMock = vi.hoisted(() => vi.fn());

vi.mock("../hooks/useApi", () => ({
  useApi: (...args: unknown[]) => useApiMock(...args),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ to, children, ...rest }: any) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  // Ranking reads validated search params; no query means default filters.
  useSearch: () => ({}),
}));

// Cakupan SIDAK hidup di query router; di sini cukup state lokal supaya
// halaman bisa dirender tanpa RouterProvider.
vi.mock("../hooks/useSidakScope", async () => {
  const { useCallback, useState } = await import("react");
  const actual = await vi.importActual<
    typeof import("../hooks/useSidakScope")
  >("../hooks/useSidakScope");
  return {
    ...actual,
    useSidakScope: () => {
      const [scope, setState] = useState(actual.defaultSidakScope());
      const setScope = useCallback(
        (patch: Partial<typeof scope>) =>
          setState((previous) => ({ ...previous, ...patch })),
        [],
      );
      return { scope, explicit: {}, setScope };
    },
  };
});

vi.mock("../components/sidak/KpiCard", () => ({
  default: () => <div />,
}));

// It loads its own ranking; the filters under test do not depend on it.
vi.mock("../components/sidak/SidakDashboardQuadrant", () => ({
  default: () => <div />,
}));

vi.mock("../components/sidak/ParamTrendChart", () => ({
  default: () => <div />,
}));

import SidakDashboardPage from "../routes/sidak/dashboard";
import SidakRankingPage from "../routes/sidak/ranking";

const mockFolders = [
  { id: "team-call-id", nama: "Tim Call", name: "Tim Call", parent_id: null },
  {
    id: "team-whatsapp-id",
    nama: "Tim Digital Chat",
    name: "Tim Digital Chat",
    parent_id: null,
  },
  {
    id: "team-email-id",
    nama: "Tim Email",
    name: "Tim Email",
    parent_id: null,
  },
  { id: "team-mix-id", nama: "Tim Mix", name: "Tim Mix", parent_id: null },
  { id: "team-bko-id", nama: "Tim BKO", name: "Tim BKO", parent_id: null },
  {
    id: "batch-anis-id",
    nama: "Siti Nur Anisa",
    name: "Siti Nur Anisa",
    parent_id: "team-call-id",
  },
  {
    id: "batch-fahmi-id",
    nama: "Muhammad Fahmi Nasrulloh",
    name: "Muhammad Fahmi Nasrulloh",
    parent_id: "team-call-id",
  },
  {
    id: "batch-dwiana-id",
    nama: "Dwiana Amelia",
    name: "Dwiana Amelia",
    parent_id: "team-whatsapp-id",
  },
];

const mockDashboardData = {
  summary: {
    totalDefects: 10,
    totalTickets: 2,
    avgAgentScore: 90,
    complianceRate: 100,
    complianceCount: 5,
    totalAgents: 5,
  },
  topAgents: [],
  paretoData: [],
  donutData: { critical: 0, nonCritical: 0, total: 0 },
  paramTrend: { labels: [], datasets: [] },
  sparklines: {
    "total-defects": [],
    "total-tickets": [],
    "avg-score": [],
    compliance: [],
  },
  serviceData: [],
  availableYears: [2026],
  currentYear: 2026,
  folders: mockFolders,
};

// Leader-scoped: only Chat service (with data, triggers normal dashboard)
const chatOnlyDashboardData = {
  summary: {
    totalDefects: 5,
    totalTickets: 1,
    avgAgentScore: 92,
    complianceRate: 100,
    complianceCount: 3,
    totalAgents: 5,
  },
  topAgents: [],
  paretoData: [],
  donutData: { critical: 0, nonCritical: 0, total: 0 },
  paramTrend: { labels: [], datasets: [] },
  sparklines: {
    "total-defects": [],
    "total-tickets": [],
    "avg-score": [],
    compliance: [],
  },
  serviceData: [],
  availableYears: [2026],
  currentYear: 2026,
  availableServices: ["chat"],
  folders: [
    {
      id: "team-whatsapp-id",
      nama: "Tim Digital Chat",
      name: "Tim Digital Chat",
      parent_id: null,
    },
    {
      id: "batch-dwiana-id",
      nama: "Dwiana Amelia",
      name: "Dwiana Amelia",
      parent_id: "team-whatsapp-id",
    },
  ],
};

// Leader-scoped empty data (triggers "Belum ada rekaman QA untuk filter ini" for reset test)
const chatOnlyDashboardDataEmpty = {
  ...chatOnlyDashboardData,
  summary: {
    totalDefects: 0,
    totalTickets: 0,
    avgAgentScore: 0,
    complianceRate: 0,
    complianceCount: 0,
    totalAgents: 0,
  },
  folders: [],
};

const mockRankingData = {
  rankings: [],
  periods: [],
  folders: mockFolders,
  availableYears: [2026],
  availableServices: ["call", "chat", "email", "cso", "pencatatan", "bko"],
};

const chatOnlyRankingData = {
  ...mockRankingData,
  availableServices: ["chat"],
};

const filteredFolderData = {
  ...mockDashboardData,
  folders: [mockFolders[0], mockFolders[5], mockFolders[6]],
};

const filteredRankingData = {
  ...mockRankingData,
  folders: [mockFolders[0], mockFolders[5], mockFolders[6]],
};

/**
 * Routes the mocked `useApi` like the real pages see it since 3e039d19:
 * `useSidakDefaultTeam` reads the scoped team list from `/sidak/folders`
 * before the page loads, and the page passes `null` (no fetch) until then.
 */
function mockSidakApi(
  pageData: (path: string) => unknown,
  folders: unknown[],
  refetch = vi.fn(),
) {
  vi.spyOn(window, "matchMedia").mockImplementation(desktopMedia);
  useApiMock.mockImplementation((path: string | null) => ({
    data:
      path === null
        ? null
        : path === "/sidak/folders"
          ? folders
          : pageData(path),
    loading: false,
    error: null,
    refetch,
  }));
}

/** The filter bar is a row on desktop, a sheet behind a button on phones. */
function desktopMedia(query: string) {
  return {
    matches: query.includes("min-width"),
    addEventListener: () => {},
    removeEventListener: () => {},
  } as unknown as MediaQueryList;
}

function lastPagePath(): string {
  const paths = useApiMock.mock.calls
    .map((call) => call[0] as string | null)
    .filter(
      (path): path is string => path !== null && path !== "/sidak/folders",
    );
  return paths[paths.length - 1] ?? "";
}

function selectOption(label: string, optionName: string) {
  fireEvent.click(screen.getByRole("combobox", { name: label }));
  const option = screen.getByRole("option", { name: optionName });
  fireEvent.pointerDown(option, { pointerType: "mouse" });
  fireEvent.click(option);
}

describe("SIDAK leader scope — single allowed service", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-23T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("renders only Chat service (disabled) and does not show Belum ada rekaman QA untuk filter ini", () => {
    mockSidakApi(() => chatOnlyDashboardData, chatOnlyDashboardData.folders);

    render(<SidakDashboardPage />);

    const serviceSelect = screen.getByRole("combobox", { name: "Layanan" });

    expect(serviceSelect).toBeDefined();
    expect(serviceSelect).toHaveTextContent("Chat");
    expect(serviceSelect).toBeDisabled();
    expect(screen.queryByText("Belum ada rekaman QA untuk filter ini")).toBeNull();
  });

  it("uses service_type=chat in API request after normalization effect", () => {
    mockSidakApi(() => chatOnlyDashboardData, chatOnlyDashboardData.folders);

    render(<SidakDashboardPage />);

    // After effects settle, the last page request should reference service_type=chat
    expect(lastPagePath()).toContain("service_type=chat");
  });

  it("locks the ranking service selector to Chat and normalizes the request path", () => {
    mockSidakApi(() => chatOnlyRankingData, chatOnlyDashboardData.folders);

    render(<SidakRankingPage />);

    // Ranking memakai `FilterSelect` (Base UI), bukan `<select>` native.
    const serviceSelect = screen.getByRole("combobox", { name: "Layanan" });
    expect(serviceSelect).toHaveTextContent("Chat");
    expect(serviceSelect).toBeDisabled();

    expect(lastPagePath()).toContain("service_type=chat");
  });

  it("reset handler stays within the scoped service when data is empty", () => {
    const refetchFn = vi.fn();
    mockSidakApi(
      () => chatOnlyDashboardDataEmpty,
      chatOnlyDashboardData.folders,
      refetchFn,
    );

    render(<SidakDashboardPage />);

    // The empty data should show "Belum ada rekaman QA untuk filter ini" with Atur ulang filter button
    expect(screen.getByText("Belum ada rekaman QA untuk filter ini")).toBeDefined();
    const resetBtn = screen.getByText("Atur ulang filter");

    // Service select should still show Chat and be disabled, even before reset
    const serviceSelect = screen.getByRole("combobox", { name: "Layanan" });
    expect(serviceSelect).toHaveTextContent("Chat");
    expect(serviceSelect).toBeDisabled();

    // Click reset
    fireEvent.click(resetBtn);

    // After reset, service should STILL be "chat" (not reset to "call")
    expect(serviceSelect).toHaveTextContent("Chat");
  });
});

describe("SIDAK default filter pairing", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-23T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it("Dashboard: keeps grouped folder options after API shrinks to the selected folder, then switches to the paired root folder", async () => {
    // Since 3e039d19 the first load already carries the default team. The
    // dashboard API now answers it with the full team list (the Tim menu bug
    // fixed with this test); the shrink below guards a narrowed batch.
    mockSidakApi(
      (path) =>
        path.includes("folder_ids=batch-anis-id")
          ? filteredFolderData
          : mockDashboardData,
      mockFolders,
    );

    render(<SidakDashboardPage />);
    const serviceSelect = screen.getByRole("combobox", { name: "Layanan" });
    const folderSelect = screen.getByRole("combobox", { name: "Tim" });

    expect(serviceSelect).toHaveTextContent("Call");
    expect(folderSelect).toHaveTextContent("Tim Call — Semua batch");
    expect(lastPagePath()).toContain("folder_ids=team-call-id");

    selectOption("Tim", "↳ Siti Nur Anisa");
    expect(lastPagePath()).toContain("folder_ids=batch-anis-id");

    fireEvent.click(folderSelect);
    expect(
      screen.getByRole("option", { name: "Tim Call — Semua batch" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "↳ Siti Nur Anisa" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Tim Digital Chat — Semua batch" }),
    ).toBeInTheDocument();
    fireEvent.click(folderSelect);

    selectOption("Layanan", "Chat");
    expect(serviceSelect).toHaveTextContent("Chat");
    expect(folderSelect).toHaveTextContent("Tim Digital Chat — Semua batch");
  });

  it("Ranking: keeps grouped folder options after API shrinks to the selected folder, then switches to the paired root folder", async () => {
    // Since 3e039d19 the first load already carries the default team, and the
    // ranking API answers it with the full team list. The shrink this test
    // guards against comes when the user then narrows to one batch.
    mockSidakApi(
      (path) =>
        path.includes("folder=batch-fahmi-id")
          ? filteredRankingData
          : mockRankingData,
      mockFolders,
    );

    render(<SidakRankingPage />);
    const serviceSelect = screen.getByRole("combobox", { name: "Layanan" });
    const folderSelect = screen.getByRole("combobox", { name: "Tim" });

    expect(serviceSelect).toHaveTextContent("Call");
    expect(folderSelect).toHaveTextContent("Tim Call — Semua batch");

    selectOption("Tim", "↳ Muhammad Fahmi Nasrulloh");
    expect(lastPagePath()).toContain("folder=batch-fahmi-id");

    fireEvent.click(folderSelect);
    expect(
      screen.getByRole("option", { name: "Tim Call — Semua batch" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "↳ Muhammad Fahmi Nasrulloh" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Tim Digital Chat — Semua batch" }),
    ).toBeInTheDocument();
    fireEvent.click(folderSelect);

    selectOption("Layanan", "Chat");
    expect(serviceSelect).toHaveTextContent("Chat");
    expect(folderSelect).toHaveTextContent("Tim Digital Chat — Semua batch");
  });
});
