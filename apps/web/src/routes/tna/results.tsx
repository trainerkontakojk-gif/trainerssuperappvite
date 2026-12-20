import { useState, type CSSProperties } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type {
  TnaEffectiveness,
  TnaEffectivenessGroup,
  TnaEffectivenessGroupBy,
  TnaFollowUp,
  TnaVerdict,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { Input } from "../../components/ui/input";
import { SERVICE_LABELS } from "../../lib/scoring";
import type { TnaResultsSearch } from "../../router";
import {
  ChoiceGroup,
  DataTable,
  Field,
  Section,
  State,
  Surface,
} from "./shared";
import { TnaTabs } from "./TnaTabs";
import {
  followUpLabels,
  gapTypeLabels,
  number,
  tnaLinkClass,
  verdictLabels,
} from "./utils";

// TNA phase 6 dashboard (docs/archive/plans/tna-phase-6.md D30, K39, K41, P-1,
// P-2). Completed plans only, from frozen values; EFEK stays separate.

const VERDICTS: { id: TnaVerdict; color: string }[] = [
  { id: "tercapai", color: "var(--verdict-good)" },
  { id: "tercapai_sebagian", color: "var(--verdict-mid)" },
  { id: "tidak_tercapai", color: "var(--verdict-bad)" },
];
const FOLLOW_UPS: TnaFollowUp[] = [
  "selesai_tuntas",
  "perlu_rencana_lanjutan",
  "eskalasi_non_training",
];
const GROUP_OPTIONS: { id: TnaEffectivenessGroupBy; label: string }[] = [
  { id: "program", label: "Program" },
  { id: "gap_type", label: "Jenis gap" },
  { id: "service", label: "Layanan" },
];
const COMPLETED_DATE = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

const pct = (value: number | null) =>
  value === null ? "Belum tersedia" : `${number(value)}%`;
// Positive = the rate went down (better); the word carries the direction.
const rateChange = (drop: number | null) =>
  drop === null
    ? "Belum tersedia"
    : drop === 0
      ? "Tetap"
      : `${drop > 0 ? "Turun" : "Naik"} ${number(Math.abs(drop))} per 100 sesi`;
const duration = (days: number | null) =>
  days === null
    ? "Belum tersedia"
    : days < 1
      ? "Kurang dari 1 hari"
      : `${number(days)} hari`;
const countsText = <K extends string>(
  ids: readonly K[],
  counts: Record<K, number>,
  labels: Record<K, string>,
) =>
  ids
    .filter((id) => counts[id] > 0)
    .map((id) => `${counts[id]} ${labels[id].toLowerCase()}`)
    .join(" · ");

function groupLabel(by: TnaEffectivenessGroupBy, g: TnaEffectivenessGroup) {
  if (by === "program") return g.label ?? g.key;
  if (by === "gap_type")
    return gapTypeLabels[g.key as keyof typeof gapTypeLabels] ?? g.key;
  return SERVICE_LABELS[g.key as keyof typeof SERVICE_LABELS] ?? g.key;
}

/** Part-to-whole bar; the counts beside it carry the same information. */
function VerdictBar({
  verdicts,
  completed,
}: Pick<TnaEffectivenessGroup, "verdicts" | "completed">) {
  return (
    <div className="flex h-2.5 w-full max-w-md gap-0.5" aria-hidden="true">
      {VERDICTS.filter((v) => verdicts[v.id] > 0).map((v) => (
        <span
          key={v.id}
          title={`${verdictLabels[v.id]}: ${verdicts[v.id]} rencana`}
          className="h-full first:rounded-l last:rounded-r"
          style={
            {
              width: `${(verdicts[v.id] / completed) * 100}%`,
              background: v.color,
            } as CSSProperties
          }
        />
      ))}
    </div>
  );
}

function GroupRows({
  by,
  group: g,
  open,
  toggle,
}: {
  by: TnaEffectivenessGroupBy;
  group: TnaEffectivenessGroup;
  open: boolean;
  toggle: () => void;
}) {
  const plansId = `tna-results-plans-${g.key}`;
  return (
    <>
      <tr data-group={g.key}>
        <td>
          <p className="font-medium">{groupLabel(by, g)}</p>
          {g.thin && (
            <p className="text-caption text-muted-foreground">
              Data sedikit, kurang dari 3 rencana
            </p>
          )}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={plansId}
            onClick={toggle}
            className="mt-1 inline-flex min-h-[44px] items-center text-caption font-medium text-fg2 underline-offset-4 hover:text-foreground hover:underline"
          >
            {open ? "Tutup daftar rencana" : `Lihat ${g.plans.length} rencana`}
          </button>
        </td>
        <td data-label="Selesai" className="num">
          {g.completed}
        </td>
        <td data-label="Hasil" className="min-w-[160px]">
          <VerdictBar verdicts={g.verdicts} completed={g.completed} />
          <p className="mt-1 text-caption text-fg2">
            {countsText(
              VERDICTS.map((v) => v.id),
              g.verdicts,
              verdictLabels,
            )}
          </p>
        </td>
        <td data-label="Tercapai penuh" className="num">
          {pct(g.fully_achieved_pct)}
        </td>
        <td data-label="Perubahan tingkat" className="num">
          {rateChange(g.median_rate_drop)}
        </td>
        <td data-label="Durasi" className="num">
          {duration(g.median_duration_days)}
        </td>
        <td data-label="Tindak lanjut" className="text-caption">
          {countsText(FOLLOW_UPS, g.follow_ups, followUpLabels) || "–"}
        </td>
      </tr>
      {open && (
        <tr id={plansId} data-plans={g.key}>
          <td colSpan={7} data-label="" className="bg-surface-sunken">
            <ul className="space-y-1">
              {g.plans.map((plan) => (
                <li
                  key={plan.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 text-label"
                >
                  <Link
                    to="/tna/rencana/$id"
                    params={{ id: plan.id }}
                    className={tnaLinkClass}
                  >
                    {plan.title}
                  </Link>
                  <span className="text-muted-foreground">
                    {verdictLabels[plan.verdict]} · selesai{" "}
                    {COMPLETED_DATE.format(new Date(plan.completed_at))}
                  </span>
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  );
}

export default function TnaResults() {
  const search = useSearch({ from: "/tna/hasil" });
  const navigate = useNavigate({ from: "/tna/hasil" });
  const by: TnaEffectivenessGroupBy = search.group ?? "program";
  const badRange = !!(search.from && search.to && search.from > search.to);
  const query = new URLSearchParams();
  if (search.group) query.set("group_by", search.group);
  if (search.from) query.set("from", search.from);
  if (search.to) query.set("to", search.to);
  const qs = query.toString();
  const result = useApi<TnaEffectiveness>(
    badRange ? null : `/tna/effectiveness${qs ? `?${qs}` : ""}`,
    { reuseRecent: true },
  );
  const update = (next: Partial<TnaResultsSearch>) =>
    navigate({
      search: (prev) => ({ ...prev, ...next }),
      replace: true,
    });
  const data = result.data;
  const filtered = !!(search.from || search.to);
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

  return (
    <Surface
      title="Hasil rencana"
      description="Rencana yang sudah selesai dievaluasi, dari angka yang dibekukan saat rencana aktif dan saat selesai."
    >
      <TnaTabs current="hasil" />
      <div className="grid items-end gap-4 sm:grid-cols-[auto_minmax(0,200px)_minmax(0,200px)]">
        <ChoiceGroup
          legend="Kelompokkan menurut"
          name="group_by"
          segmented
          value={by}
          onChange={(value) => {
            const next = value as TnaEffectivenessGroupBy;
            setOpen({});
            update({ group: next === "program" ? undefined : next });
          }}
          options={GROUP_OPTIONS.map((o) => ({ value: o.id, label: o.label }))}
        />
        <Field label="Selesai dari">
          <Input
            type="date"
            className="h-[44px]"
            value={search.from ?? ""}
            onChange={(e) => update({ from: e.target.value || undefined })}
          />
        </Field>
        <Field label="Selesai sampai">
          <Input
            type="date"
            className="h-[44px]"
            value={search.to ?? ""}
            onChange={(e) => update({ to: e.target.value || undefined })}
          />
        </Field>
      </div>
      {badRange && (
        <p role="alert" className="text-label text-destructive-text">
          Tanggal awal harus sama dengan atau sebelum tanggal akhir.
        </p>
      )}

      <State
        loading={result.loading && !data}
        error={result.error}
        retry={result.refetch}
        skeleton={{ rows: 3, columns: 5 }}
      />
      {data &&
        !result.error &&
        !badRange &&
        (data.summary.completed === 0 ? (
          <p className="text-label text-muted-foreground">
            {filtered
              ? "Tidak ada rencana selesai pada rentang tanggal ini."
              : "Belum ada rencana selesai. Halaman ini terisi setelah evaluasi pertama diselesaikan."}
          </p>
        ) : (
          <>
            <section
              aria-label="Ringkasan rencana selesai"
              className="space-y-2"
            >
              <p className="max-w-[68ch] text-body leading-relaxed tabular-nums">
                <strong>{data.summary.completed} rencana selesai</strong>,{" "}
                <strong>
                  {pct(data.summary.fully_achieved_pct)} tercapai penuh
                </strong>
                . Tingkat temuan median{" "}
                <strong>
                  {lower(rateChange(data.summary.median_rate_drop))}
                </strong>
                , dengan median{" "}
                <strong>
                  {lower(duration(data.summary.median_duration_days))}
                </strong>{" "}
                dari aktif sampai selesai.
              </p>
              <p className="text-caption text-muted-foreground">
                Indikatif, bukan bukti sebab-akibat. Efek kelas terhadap skor QA
                ada di{" "}
                <Link to="/tna/efek" className={tnaLinkClass}>
                  EFEK
                </Link>
                ; sesi kelas yang tertaut tampil di detail rencana.
              </p>
            </section>
            <Section
              id="tna-results-groups"
              title={`Per ${GROUP_OPTIONS.find((o) => o.id === by)!.label.toLowerCase()}`}
              actions={
                <ul
                  aria-label="Keterangan hasil"
                  className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted-foreground"
                >
                  {VERDICTS.map((v) => (
                    <li key={v.id} className="inline-flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="inline-block size-2.5 rounded-sm"
                        style={{ background: v.color }}
                      />
                      {verdictLabels[v.id]}
                    </li>
                  ))}
                </ul>
              }
            >
              <DataTable label="Hasil per kelompok">
                <thead>
                  <tr>
                    <th scope="col">
                      {GROUP_OPTIONS.find((o) => o.id === by)!.label}
                    </th>
                    <th scope="col" className="num">
                      Selesai
                    </th>
                    <th scope="col">Hasil</th>
                    <th scope="col" className="num">
                      Tercapai penuh
                    </th>
                    <th scope="col" className="num">
                      Perubahan tingkat
                    </th>
                    <th scope="col" className="num">
                      Durasi
                    </th>
                    <th scope="col">Tindak lanjut</th>
                  </tr>
                </thead>
                <tbody>
                  {data.groups.map((group) => (
                    <GroupRows
                      key={group.key}
                      by={by}
                      group={group}
                      open={!!open[group.key]}
                      toggle={() =>
                        setOpen((o) => ({ ...o, [group.key]: !o[group.key] }))
                      }
                    />
                  ))}
                </tbody>
              </DataTable>
              <p className="text-caption text-muted-foreground">
                Perubahan tingkat dan durasi adalah median per kelompok.
              </p>
            </Section>
          </>
        ))}
    </Surface>
  );
}
