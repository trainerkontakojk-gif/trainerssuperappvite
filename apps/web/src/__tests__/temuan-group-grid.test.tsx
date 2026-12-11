import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TemuanGroupGrid from "../components/sidak/TemuanGroupGrid";

describe("TemuanGroupGrid", () => {
  // Sejak bec5199e (16 Okt) Input temuan memakai daftar satu kolom, satu blok
  // per tiket, mengikuti mockup; grid 1/2/3 kolom sudah tidak dipakai.
  it("renders temuan groups as a one-column list, one block per ticket", () => {
    render(
      <TemuanGroupGrid
        groups={[
          {
            key: "T-1",
            label: "T-1",
            items: [{ id: "1", indicator_id: "i1", nilai: 1, ketidaksesuaian: "Salah", sebaiknya: "Benar" }],
          },
        ]}
        indicatorLabelMap={new Map([["i1", "Greeting"]])}
        categoryMap={new Map([["i1", "critical"]])}
        editingId={null}
        editNilai={1}
        editKetidaksesuaian=""
        editSebaiknya=""
        deletingId={null}
        canEdit={true}
        onStartEdit={vi.fn()}
        onCancelEdit={vi.fn()}
        onSaveEdit={vi.fn()}
        onDelete={vi.fn()}
        setEditNilai={vi.fn()}
        setEditKetidaksesuaian={vi.fn()}
        setEditSebaiknya={vi.fn()}
        editTanggalLayanan=""
        editTanggalSampel=""
        setEditTanggalLayanan={vi.fn()}
        setEditTanggalSampel={vi.fn()}
      />,
    );

    const list = screen.getByRole("list", { name: "Temuan per tiket" });
    expect(list).toBe(screen.getByTestId("temuan-group-grid"));
    expect(list.className).toContain("space-y-3");
    expect(list.className).not.toContain("grid-cols");
    expect(list.querySelectorAll(":scope > li")).toHaveLength(1);
    expect(screen.getByText("Greeting")).toBeInTheDocument();
  });
});
