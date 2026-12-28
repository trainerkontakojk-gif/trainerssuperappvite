import { Fragment, useMemo, useState } from "react";
import { useNavigate, useParams, useSearch } from "@tanstack/react-router";
import type { EfekParticipantResult, EfekProgramReport } from "@trainers/types";
import { InfoTip } from "@/components/sidak/InfoTip";
import { useApi } from "../../hooks/useApi";
import StatePanel from "@/components/ui/state-panel";
import { SERVICE_LABELS } from "../../lib/scoring";
import { Button } from "../../components/ui/button";
import { downloadEfekProgramHtml } from "./efek-export";
import { EfekExclusions } from "./efek-exclusions";
import { Field, State, StatusDot, Surface, type StatusTone } from "./shared";
import { TnaTabs } from "./TnaTabs";
import { selectClass, touchTipClass } from "./utils";
import { ProgramStats, RelativeChart, ReportFilters } from "./efek-report-ui";
import {
  STATUS_LABELS,
  deltaClass,
  fmt,
  fmtDelta,
  monthLabel,
  monthShort,
  offsetText,
  relativeDeltaDescription,
  reportQuery,
} from "./efek-report-format";

type SortKey = "nama" | "delta" | "relative_delta";
type ParticipantSort = { key: SortKey; desc: boolean };

const participantSortOptions = [
  { key: "nama", desc: false, label: "Nama A–Z" },
  { key: "nama", desc: true, label: "Nama Z–A" },
  { key: "delta", desc: true, label: "Perubahan tertinggi" },
  { key: "delta", desc: false, label: "Perubahan terendah" },
  { key: "relative_delta", desc: true, label: "Selisih layanan tertinggi" },
  { key: "relative_delta", desc: false, label: "Selisih layanan terendah" },
] satisfies (ParticipantSort & { label: string })[];

const sortOptionValue = ({ key, desc }: ParticipantSort) =>
  `${key}:${desc ? "desc" : "asc"}`;

const STATUS_TONE: Record<EfekParticipantResult["status"], StatusTone> = {
  naik: "good",
  stabil: "neutral",
  turun: "bad",
  menunggu: "hollow",
  tanpa_data: "hollow",
};
const sortValue = (p: EfekParticipantResult, key: SortKey) =>
  key === "nama" ? p.nama : key === "delta" ? p.delta : p.relative_delta;

/** `/tna/efek/program/$code`: one program's charts, participants, and months. */
export default function EfekProgramPage() {
  const { code } = useParams({ from: "/tna/efek/program/$code" });
  const search = useSearch({ from: "/tna/efek/program/$code" });
  const navigate = useNavigate();
  const resetExclusions = () =>
    navigate({
      to: "/tna/efek/program/$code",
      params: { code },
      search: { ...search, exclusions: undefined },
      replace: true,
    });
  const { program: _program, ...filters } = search;
  const report = useApi<EfekProgramReport>(
    `/tna/efek/report/${code}${reportQuery(filters)}`,
    { reuseRecent: true },
  );
  // Never present/export the previous cohort as the new filter's result.
  const data = report.loading || report.error ? null : report.data;
  const service = data ? SERVICE_LABELS[data.program.service_type] : "";
  const actions =
    search.exclusions || (data && data.participants.length > 0) ? (
      <>
        {search.exclusions && (
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={resetExclusions}
          >
            Atur ulang pengecualian
          </Button>
        )}
        {data && data.participants.length > 0 && (
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => downloadEfekProgramHtml(data, search)}
          >
            Unduh laporan
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <Surface
      title={data?.program.name ?? "Rincian program"}
      back={{
        label: "EFEK",
        to: "/tna/efek",
        search: { ...filters, exclusions: undefined },
      }}
      meta={
        data
          ? `Layanan ${service} · ${data.sessions.length} sesi · ${data.participants.length} keikutsertaan, ${data.program.evaluated} dievaluasi · data SIDAK sampai ${monthLabel(data.data_until)}`
          : undefined
      }
      actions={actions}
    >
      <TnaTabs
        current="efek"
        efekSearch={{ ...filters, exclusions: undefined }}
      />
      <State
        loading={report.loading}
        error={report.error}
        retry={report.refetch}
      />
      {data && (
        <>
          <ReportFilters
            to="/tna/efek/program/$code"
            params={{ code }}
            search={search}
            years={data.years}
            teams={data.teams}
          >
            <Field label="Sesi">
              <select
                className={selectClass}
                value={search.session ?? ""}
                onChange={(e) =>
                  navigate({
                    to: "/tna/efek/program/$code",
                    params: { code },
                    search: { ...search, session: e.target.value || undefined },
                    replace: true,
                  })
                }
              >
                <option value="">Semua sesi</option>
                {data.sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </Field>
          </ReportFilters>
          {data.participants.length === 0 ? (
            <>
              <StatePanel
                type="empty"
                title="Belum ada peserta untuk filter ini"
                description="Ubah filter, atau tambah sesi pelatihan untuk program ini."
              />
              <EfekExclusions
                report={data}
                value={search.exclusions}
                onChange={(rows) =>
                  navigate({
                    to: "/tna/efek/program/$code",
                    params: { code },
                    search: {
                      ...search,
                      exclusions: rows.length
                        ? JSON.stringify(rows)
                        : undefined,
                    },
                    replace: true,
                  })
                }
              />
            </>
          ) : (
            <>
              {!data.analysis && (
                <section aria-label="Ringkasan program">
                  <ProgramStats program={data.program} />
                </section>
              )}
              <EfekExclusions
                report={data}
                value={search.exclusions}
                onChange={(rows) =>
                  navigate({
                    to: "/tna/efek/program/$code",
                    params: { code },
                    search: {
                      ...search,
                      exclusions: rows.length
                        ? JSON.stringify(rows)
                        : undefined,
                    },
                    replace: true,
                  })
                }
              />
              {data.program.participants === 0 && (
                <p role="status" className="text-label">
                  Semua peserta dikecualikan. Sertakan kembali agen untuk
                  melihat hasil analisis.
                </p>
              )}
              <section
                aria-label="Grafik relatif bulan pelatihan"
                className="space-y-2"
              >
                <div className="grid gap-3 lg:grid-cols-2">
                  <RelativeChart
                    title="Skor QA rata-rata, dihitung dari bulan pelatihan"
                    points={data.chart}
                    pick={(p) => [p.score, p.comparison_score]}
                    scale="score"
                    participantsLabel={`Peserta ${data.program.name}`}
                    comparisonLabel={`Rata-rata layanan ${service}`}
                  />
                  <RelativeChart
                    title="Temuan per sesi audit, dihitung dari bulan pelatihan"
                    points={data.chart}
                    pick={(p) => [
                      p.findings_per_session,
                      p.comparison_findings_per_session,
                    ]}
                    scale="findings"
                    participantsLabel={`Peserta ${data.program.name}`}
                    comparisonLabel={`Rata-rata layanan ${service}`}
                  />
                </div>
                <div className="flex items-center gap-1 text-caption text-muted-foreground">
                  Sumbu bawah: bulan sebelum dan sesudah pelatihan. Indikatif.
                  <InfoTip label="Cara membaca grafik" className={touchTipClass}>
                    Sumbu bawah dihitung dari bulan pelatihan tiap orang (−3 =
                    tiga bulan sebelum, +3 = tiga bulan sesudah), jadi peserta
                    dari sesi berbeda bisa dibaca bersama. Garis putus-putus =
                    rata-rata semua agen {service} yang diaudit pada bulan yang
                    sama, termasuk peserta. Bukan kelompok pembanding resmi;
                    perbedaannya bersifat indikatif.
                  </InfoTip>
                </div>
              </section>
              <ParticipantTable participants={data.participants} />
            </>
          )}
        </>
      )}
    </Surface>
  );
}

function ParticipantTable({
  participants,
}: {
  participants: EfekParticipantResult[];
}) {
  const [sort, setSort] = useState<ParticipantSort>({
    key: "delta",
    desc: true,
  });
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () =>
      [...participants].sort((a, b) => {
        const x = sortValue(a, sort.key);
        const y = sortValue(b, sort.key);
        if (x === null) return y === null ? 0 : 1;
        if (y === null) return -1;
        const order =
          typeof x === "string"
            ? x.localeCompare(y as string, "id")
            : x - (y as number);
        return sort.desc ? -order : order;
      }),
    [participants, sort],
  );
  const header = (
    key: SortKey,
    label: string,
    right = false,
    title?: string,
  ) => (
    <th
      className={`whitespace-nowrap px-3 py-2 font-semibold ${right ? "text-right" : ""}`}
      aria-sort={
        sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"
      }
    >
      <span className="lg:hidden">{label}</span>
      <button
        type="button"
        className="hidden min-h-[32px] items-center gap-1 underline-offset-4 hover:underline lg:inline-flex"
        title={title}
        onClick={() =>
          setSort((s) => ({
            key,
            desc: s.key === key ? !s.desc : key !== "nama",
          }))
        }
      >
        {label}
        {sort.key === key && (
          <span aria-hidden="true">{sort.desc ? "↓" : "↑"}</span>
        )}
      </button>
    </th>
  );
  const cell =
    "px-3 py-1.5 max-lg:flex max-lg:justify-between max-lg:gap-3 max-lg:px-0 max-lg:py-0.5 max-lg:before:text-muted-foreground max-lg:before:content-[attr(data-label)]";

  return (
    <section aria-label="Peserta" className="space-y-3">
      <h2 className="text-h3 font-semibold">Peserta</h2>
      <div className="flex items-center gap-1 text-label text-muted-foreground">
        Pilih nama untuk melihat rincian per bulan.
        <InfoTip
          label="Cara menghitung selisih layanan"
          className={touchTipClass}
        >
          {relativeDeltaDescription}
        </InfoTip>
      </div>
      <div className="max-w-xs lg:hidden">
        <Field label="Urutkan peserta">
          <select
            className={selectClass}
            value={sortOptionValue(sort)}
            onChange={(event) => {
              const option = participantSortOptions.find(
                (entry) => sortOptionValue(entry) === event.target.value,
              );
              if (option) setSort({ key: option.key, desc: option.desc });
            }}
          >
            {participantSortOptions.map((option) => (
              <option
                key={sortOptionValue(option)}
                value={sortOptionValue(option)}
              >
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="lg:overflow-x-auto lg:rounded-lg lg:border lg:border-border">
        <table className="w-full text-label tabular-nums lg:min-w-[860px] max-lg:block">
          <thead className="bg-muted text-left text-caption text-muted-foreground max-lg:sr-only">
            <tr>
              {header("nama", "Peserta")}
              <th className="px-3 py-2 font-semibold">Sesi</th>
              <th className="px-3 py-2 font-semibold">
                Temuan per sesi sebelum → sesudah
              </th>
              <th className="px-3 py-2 font-semibold">
                Skor QA sebelum → sesudah
              </th>
              {header("delta", "Perubahan", true)}
              {header(
                "relative_delta",
                "Dibanding layanan",
                true,
                relativeDeltaDescription,
              )}
              <th className="px-3 py-2 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="max-lg:flex max-lg:flex-col max-lg:gap-3">
            {rows.map((p) => {
              const key = `${p.session_id}|${p.peserta_id}`;
              const expanded = open === key;
              return (
                <Fragment key={key}>
                  <tr className="border-t border-border align-top max-lg:flex max-lg:flex-col max-lg:gap-1 max-lg:rounded-lg max-lg:border max-lg:bg-card max-lg:p-3">
                    <td className="px-3 py-1.5 max-lg:px-0 max-lg:py-0">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => setOpen(expanded ? null : key)}
                        className="min-h-[44px] text-left font-semibold underline-offset-4 hover:underline"
                      >
                        {p.nama}
                        <span className="block text-caption font-normal text-muted-foreground">
                          {p.tim ?? "Tanpa tim"} · {p.months_before} bln
                          sebelum, {p.months_after} bln sesudah
                        </span>
                      </button>
                    </td>
                    <td className={cell} data-label="Sesi">
                      <span>
                        {p.session_title}
                        <span className="block text-caption text-muted-foreground">
                          {monthShort({
                            year: Number(p.start_date.slice(0, 4)),
                            month: Number(p.start_date.slice(5, 7)),
                          })}
                        </span>
                      </span>
                    </td>
                    <td className={cell} data-label="Temuan per sesi">
                      {fmt(p.findings_per_session_before)} →{" "}
                      {fmt(p.findings_per_session_after)}
                    </td>
                    <td className={cell} data-label="Skor QA">
                      {fmt(p.score_before)} → {fmt(p.score_after)}
                    </td>
                    <td
                      className={`${cell} text-right font-semibold ${deltaClass(p.delta)}`}
                      data-label="Perubahan"
                    >
                      {fmtDelta(p.delta)}
                    </td>
                    <td
                      className={`${cell} text-right ${deltaClass(p.relative_delta)}`}
                      data-label="Dibanding layanan"
                    >
                      {fmtDelta(p.relative_delta)}
                    </td>
                    <td className={cell} data-label="Status">
                      <span className="flex flex-col items-end gap-0.5 lg:items-start">
                        <StatusDot tone={STATUS_TONE[p.status]}>
                          {STATUS_LABELS[p.status]}
                        </StatusDot>
                        {(p.thin || p.exclusion_reason) && (
                          <span className="text-caption text-muted-foreground">
                            {[
                              p.thin && "Data tipis",
                              p.exclusion_reason && "Dikecualikan",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        )}
                      </span>
                      {p.exclusion_reason && (
                        <p className="mt-1 max-w-[32ch] break-words text-caption">
                          Alasan: {p.exclusion_reason}
                        </p>
                      )}
                    </td>
                  </tr>
                  {expanded && (
                    <tr className="max-lg:block">
                      <td
                        colSpan={7}
                        className="bg-muted/40 px-3 py-3 max-lg:block max-lg:rounded-lg"
                      >
                        <MonthlyBreakdown participant={p} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function MonthlyBreakdown({
  participant: p,
}: {
  participant: EfekParticipantResult;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-caption tabular-nums">
        <caption className="mb-2 text-left text-label font-semibold">
          Rincian bulanan {p.nama}
        </caption>
        <thead className="text-left text-muted-foreground">
          <tr>
            <th className="px-2 py-1 font-semibold">Bulan</th>
            <th className="px-2 py-1 font-semibold">Posisi</th>
            <th className="px-2 py-1 text-right font-semibold">Sesi audit</th>
            <th className="px-2 py-1 text-right font-semibold">Temuan</th>
            <th className="px-2 py-1 text-right font-semibold">
              Temuan per sesi
            </th>
            <th className="px-2 py-1 text-right font-semibold">Skor QA</th>
            <th className="px-2 py-1 text-right font-semibold">
              Rata-rata layanan
            </th>
          </tr>
        </thead>
        <tbody>
          {p.months.map((m) => (
            <tr
              key={`${m.year}-${m.month}`}
              className={`border-t border-border ${m.offset === 0 ? "text-muted-foreground" : ""}`}
            >
              <td className="px-2 py-1">{monthLabel(m)}</td>
              <td className="px-2 py-1">{offsetText(m.offset)}</td>
              <td className="px-2 py-1 text-right">
                {m.score === null ? "–" : m.sessions}
              </td>
              <td className="px-2 py-1 text-right">
                {m.score === null ? "–" : m.findings}
              </td>
              <td className="px-2 py-1 text-right">
                {m.score === null || !m.sessions
                  ? "–"
                  : fmt(m.findings / m.sessions)}
              </td>
              <td className="px-2 py-1 text-right font-semibold">
                {fmt(m.score)}
              </td>
              <td className="px-2 py-1 text-right">
                {fmt(m.comparison_score)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.months.length === 0 && (
        <p className="text-muted-foreground">Belum ada bulan yang selesai.</p>
      )}
    </div>
  );
}
