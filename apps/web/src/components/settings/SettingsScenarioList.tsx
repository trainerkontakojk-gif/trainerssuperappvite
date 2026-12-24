import { useState, type ReactNode } from "react";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { SettingsDropdown } from "./SettingsDropdown";
import { SettingsSection } from "./SettingsSection";
import { SettingsSwitch } from "./SettingsSwitch";

interface SettingsScenario {
  id: string;
  title: string;
  category?: string;
  isActive: boolean;
}

interface SettingsScenarioListProps<T extends SettingsScenario> {
  description: string;
  scenarios: T[];
  /** Perubahan aktif/nonaktif; menunggu tombol Simpan dialog. */
  onScenariosChange: (scenarios: T[]) => void;
  onEdit: (scenario: T) => void;
  onAdd: () => void;
  /** Isi kasus yang ikut dicari selain judul. */
  searchText: (scenario: T) => string;
  /** Keterangan singkat setelah kategori. */
  renderMeta: (scenario: T) => ReactNode;
  /** Tempat daftar dropdown dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

/** Bukan nama kategori: Base UI memakai nilai kosong untuk "belum dipilih". */
const ALL_CATEGORIES = "__semua__";

/** Daftar skenario dengan saklar, pencarian, dan filter kategori. */
export function SettingsScenarioList<T extends SettingsScenario>({
  description,
  scenarios,
  onScenariosChange,
  onEdit,
  onAdd,
  searchText,
  renderMeta,
  container,
}: SettingsScenarioListProps<T>) {
  const setActive = (isActive: (scenario: T) => boolean) =>
    onScenariosChange(
      scenarios.map((scenario) => ({
        ...scenario,
        isActive: isActive(scenario),
      })),
    );
  const activeCount = scenarios.filter((scenario) => scenario.isActive).length;
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL_CATEGORIES);
  const categories = Array.from(
    new Set(scenarios.flatMap(({ category }) => (category ? [category] : []))),
  );
  const activeCategory = categories.includes(category)
    ? category
    : ALL_CATEGORIES;
  const needle = query.trim().toLowerCase();
  const visible = scenarios.filter(
    (scenario) =>
      (activeCategory === ALL_CATEGORIES ||
        scenario.category === activeCategory) &&
      (!needle ||
        `${scenario.title} ${searchText(scenario)}`
          .toLowerCase()
          .includes(needle)),
  );

  return (
    <div className="flex flex-col gap-5">
      <SettingsSection
        id="settings-scenarios"
        title="Skenario"
        description={description}
        action={
          <Button
            type="button"
            onClick={onAdd}
            className="min-h-[44px] shrink-0"
          >
            <Plus data-icon="inline-start" />
            Skenario baru
          </Button>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-[44px] min-w-[200px] flex-1 items-center gap-2 rounded-lg border border-border px-3 text-muted-foreground focus-within:border-foreground">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari skenario"
            aria-label="Cari skenario"
            className="min-w-0 flex-1 bg-transparent text-label text-foreground outline-none any-pointer-coarse:text-[16px] placeholder:text-muted-foreground"
          />
        </label>
        {categories.length > 1 && (
          <SettingsDropdown
            id="scenario-filter-category"
            label="Kategori"
            container={container}
            value={activeCategory}
            options={[
              { value: ALL_CATEGORIES, label: "Semua kategori" },
              ...categories.map((item) => ({ value: item, label: item })),
            ]}
            onValueChange={setCategory}
            className="sm:w-[220px]"
          />
        )}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-label text-muted-foreground">
          {scenarios.length === 0
            ? "Belum ada skenario. Tambahkan skenario baru untuk mulai."
            : "Tidak ada skenario yang cocok dengan pencarian."}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {visible.map((scenario) => {
            return (
              <li
                key={scenario.id}
                className="flex items-center gap-2 py-2 pr-2 pl-1.5 transition-colors hover:bg-muted/40"
              >
                <SettingsSwitch
                  label={`${scenario.isActive ? "Nonaktifkan" : "Aktifkan"} ${scenario.title}`}
                  checked={scenario.isActive}
                  onCheckedChange={() =>
                    setActive((item) =>
                      item.id === scenario.id ? !item.isActive : item.isActive,
                    )
                  }
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span
                    className={cn(
                      "line-clamp-2 font-semibold",
                      scenario.isActive
                        ? "text-foreground"
                        : "text-muted-foreground",
                    )}
                  >
                    {scenario.title}
                  </span>
                  {/* Tanpa pemisah "·": di layar sempit butir turun ke baris baru tanpa titik menggantung. */}
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-caption text-muted-foreground">
                    {scenario.category && (
                      <span className="whitespace-nowrap">
                        {scenario.category}
                      </span>
                    )}
                    {renderMeta(scenario)}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(scenario)}
                  aria-label={`Ubah ${scenario.title}`}
                  className="min-h-[44px] shrink-0"
                >
                  Ubah
                </Button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-muted-foreground">
        <p>
          {activeCount} dari {scenarios.length} skenario aktif. Skenario
          nonaktif tetap tersimpan.
        </p>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActive(() => true)}
            disabled={activeCount === scenarios.length}
            className="min-h-[44px]"
          >
            Aktifkan semua
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActive(() => false)}
            disabled={activeCount === 0}
            className="min-h-[44px]"
          >
            Nonaktifkan semua
          </Button>
        </div>
      </div>
    </div>
  );
}
