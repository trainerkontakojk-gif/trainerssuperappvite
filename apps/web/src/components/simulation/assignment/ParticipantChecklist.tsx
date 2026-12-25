import { useMemo, useState, type ReactNode } from "react";
import type { AssignableParticipant } from "@trainers/types";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";

const VISIBLE_LIMIT = 100;
const ALL = "";

export const checklistClass =
  "flex shrink-0 flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card";

/** One 44px+ row: checkbox (or radio, with a group name), title, one supporting line, optional status. */
export function ChecklistRow({
  checked,
  disabled,
  title,
  detail,
  status,
  radioGroup,
  onToggle,
  children,
}: {
  checked: boolean;
  disabled?: boolean;
  title: string;
  detail: string;
  status?: string;
  /** Only one row of this group can be picked. */
  radioGroup?: string;
  onToggle: () => void;
  /** Shown under the row, lined up with the title. */
  children?: ReactNode;
}) {
  return (
    <li>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 px-3.5 py-2 hover:bg-muted/50 has-disabled:cursor-not-allowed">
        <input
          type={radioGroup ? "radio" : "checkbox"}
          name={radioGroup}
          className="size-[18px] shrink-0 accent-foreground"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
        />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-label font-semibold text-foreground">
            {title}
          </span>
          <span className="text-caption text-fg2">{detail}</span>
        </span>
        {status && (
          <span className="max-w-[40%] text-right text-caption text-fg2">
            {status}
          </span>
        )}
      </label>
      {children && <div className="pr-3.5 pb-3 pl-11">{children}</div>}
    </li>
  );
}

/** Pick official participants by name and batch. */
export function ParticipantChecklist({
  id,
  participants,
  selected,
  onToggle,
  statusOf,
  renderSelected,
  disabled,
  limit = Infinity,
  container,
}: {
  id: string;
  participants: readonly AssignableParticipant[];
  selected: ReadonlySet<string>;
  onToggle: (participantId: string) => void;
  statusOf?: (participantId: string) => string;
  /** What to set for a picked participant, under their name. */
  renderSelected?: (person: AssignableParticipant) => ReactNode;
  disabled?: boolean;
  /** Once this many are picked, the others cannot be added. */
  limit?: number;
  container?: HTMLElement | null;
}) {
  const [query, setQuery] = useState("");
  const [batch, setBatch] = useState(ALL);
  const batches = useMemo(
    () => [
      { value: ALL, label: "Semua batch" },
      ...[...new Set(participants.map((person) => person.batch_name))]
        .sort((a, b) => a.localeCompare(b, "id", { numeric: true }))
        .map((value) => ({ value, label: value })),
    ],
    [participants],
  );
  const needle = query.trim().toLowerCase();
  const matches = participants.filter(
    (person) =>
      (batch === ALL || person.batch_name === batch) &&
      person.nama.toLowerCase().includes(needle),
  );
  const visible = matches.slice(0, VISIBLE_LIMIT);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        <Input
          type="search"
          aria-label="Cari peserta"
          placeholder="Cari nama"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-[44px] min-w-0 flex-1 bg-background"
        />
        <SettingsDropdown
          id={`${id}-batch`}
          label="Batch"
          value={batch}
          options={batches}
          onValueChange={setBatch}
          container={container}
          className="w-40 shrink-0"
        />
      </div>
      {visible.length > 0 ? (
        <ul
          aria-label="Peserta"
          // On a phone the list scrolls by itself, so the next step stays near.
          className={cn(
            checklistClass,
            "max-md:max-h-72 max-md:overflow-y-auto",
          )}
        >
          {visible.map((person) => (
            <ChecklistRow
              key={person.id}
              title={person.nama}
              detail={`${person.batch_name} · ${person.tim}`}
              status={statusOf?.(person.id)}
              checked={selected.has(person.id)}
              disabled={
                disabled || (selected.size >= limit && !selected.has(person.id))
              }
              onToggle={() => onToggle(person.id)}
            >
              {selected.has(person.id) && renderSelected?.(person)}
            </ChecklistRow>
          ))}
        </ul>
      ) : (
        <p role="status" className="py-4 text-label text-fg2">
          {participants.length === 0
            ? "Belum ada peserta aktif di Profiler."
            : "Tidak ada peserta yang cocok."}
        </p>
      )}
      {matches.length > VISIBLE_LIMIT && (
        <p className="text-caption text-fg2">
          Menampilkan {VISIBLE_LIMIT} dari {matches.length} peserta. Cari nama
          atau pilih batch untuk mempersempit.
        </p>
      )}
    </div>
  );
}
