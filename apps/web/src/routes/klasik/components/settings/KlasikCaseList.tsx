import { useState } from "react";
import { Plus, Search } from "lucide-react";
import {
  KLASIK_CHANNELS,
  KLASIK_DEBTOR_TYPES,
  type KlasikCase,
} from "@trainers/types";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { SettingsSwitch } from "@/components/settings/SettingsSwitch";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { answerSummary } from "./caseDraft";

const ALL_TYPES = "semua";
const TYPE_OPTIONS = [
  { value: ALL_TYPES, label: "Semua jenis" },
  ...Object.entries(KLASIK_DEBTOR_TYPES).map(([value, label]) => ({
    value,
    label,
  })),
];

export function KlasikCaseList({
  cases,
  togglingId,
  container,
  onToggle,
  onEdit,
  onAdd,
}: {
  cases: readonly KlasikCase[];
  /** Kasus yang saklarnya sedang disimpan. */
  togglingId: string | null;
  container: HTMLElement | null;
  onToggle: (item: KlasikCase) => void;
  onEdit: (item: KlasikCase) => void;
  onAdd: () => void;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState(ALL_TYPES);
  const needle = query.trim().toLowerCase();
  const visible = cases.filter(
    (item) =>
      (type === ALL_TYPES || item.debtorType === type) &&
      `${item.title} ${item.data.name}`.toLowerCase().includes(needle),
  );
  return (
    <div className="flex flex-col gap-5">
      <SettingsSection
        id="klasik-cases"
        title="Kasus"
        description="Satu kasus adalah satu pendaftaran di antrean. Daftar ini dipakai bersama oleh admin dan semua trainer."
        action={
          <Button
            type="button"
            onClick={onAdd}
            className="min-h-[44px] shrink-0"
          >
            <Plus data-icon="inline-start" />
            Kasus baru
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
            placeholder="Cari judul atau nama"
            aria-label="Cari kasus"
            className="min-w-0 flex-1 bg-transparent text-label text-foreground outline-none any-pointer-coarse:text-[16px] placeholder:text-muted-foreground"
          />
        </label>
        <SettingsDropdown
          id="klasik-filter-type"
          label="Jenis debitur"
          container={container}
          value={type}
          options={TYPE_OPTIONS}
          onValueChange={setType}
          className="sm:w-[180px]"
        />
      </div>
      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-label text-fg2">
          {cases.length === 0
            ? "Belum ada kasus. Buat kasus baru untuk mulai."
            : "Tidak ada kasus yang cocok."}
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {visible.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-2 py-2 pr-2 pl-1.5 transition-colors hover:bg-muted/40"
            >
              <SettingsSwitch
                label={`${item.isActive ? "Nonaktifkan" : "Aktifkan"} ${item.title}`}
                checked={item.isActive}
                disabled={togglingId !== null}
                onCheckedChange={() => onToggle(item)}
              />
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span
                  className={cn(
                    "line-clamp-2 font-semibold",
                    item.isActive ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.title}
                </span>
                <span className="flex flex-wrap gap-x-3 gap-y-0.5 text-caption text-fg2">
                  <span>
                    {KLASIK_CHANNELS[item.channel]},{" "}
                    {KLASIK_DEBTOR_TYPES[item.debtorType].toLowerCase()}
                  </span>
                  <span>{item.data.name}</span>
                  <span>{answerSummary(item)}</span>
                </span>
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onEdit(item)}
                aria-label={`Ubah ${item.title}`}
                className="min-h-[44px] shrink-0"
              >
                Ubah
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-caption text-fg2">
        <span>
          {cases.filter(({ isActive }) => isActive).length} dari {cases.length}{" "}
          kasus aktif
        </span>
        . Kasus nonaktif tidak muncul di antrean.
      </p>
    </div>
  );
}
