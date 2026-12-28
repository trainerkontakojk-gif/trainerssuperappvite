import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type { EfekReport, EfekSessionSummary } from "@trainers/types";
import { InfoTip } from "@/components/sidak/InfoTip";
import { useApi } from "../../hooks/useApi";
import StatePanel from "@/components/ui/state-panel";
import { buttonVariants } from "../../components/ui/button";
import { SERVICE_LABELS } from "../../lib/scoring";
import {
  DataTable,
  Section,
  State,
  StatusDot,
  Surface,
  type StatusTone,
} from "./shared";
import { TnaTabs } from "./TnaTabs";
import {
  planStatusLabels,
  selectClass,
  sessionDates,
  tnaLinkClass,
  rowTargetClass,
  touchTipClass,
} from "./utils";
import { ReportFilters } from "./efek-report-ui";
import {
  deltaClass,
  fmt,
  fmtDelta,
  monthLabel,
  reportQuery,
  sessionStatusLabel,
} from "./efek-report-format";

const sessionTone: Record<EfekSessionSummary["status"], StatusTone> = {
  terukur: "good",
  sebagian: "warn",
  menunggu: "hollow",
};
const linkClass = `${tnaLinkClass} ${rowTargetClass}`;

export default function EfekIndex() {
  const search = useSearch({ from: "/tna/efek" });
  const navigate = useNavigate();
  const { session: _session, program: _program, ...filters } = search;
  const report = useApi<EfekReport>(`/tna/efek/report${reportQuery(filters)}`, {
    reuseRecent: true,
  });
  const data = report.data;
  const programName = (code: string) =>
    data?.programs.find((p) => p.code === code)?.name ?? code;
  const visible =
    data?.sessions.filter(
      (s) => !search.program || s.program_code === search.program,
    ) ?? [];
  const pending = data?.programs.reduce((n, p) => n + p.pending, 0) ?? 0;

  return (
    <Surface
      title="EFEK"
      description="Skor QA dan temuan peserta sebelum dan sesudah kelas, dibanding rata-rata layanan yang sama pada bulan yang sama."
      meta={data ? `Data SIDAK sampai ${monthLabel(data.data_until)}` : undefined}
      actions={
        <>
          <Link
            to="/tna/efek/impor"
            className={buttonVariants({
              variant: "outline",
              className: "min-h-[44px] px-4",
            })}
          >
            Impor peserta
          </Link>
          <Link
            to="/tna/efek/sesi/baru"
            search={search.program ? { program: search.program } : {}}
            className={buttonVariants({ className: "min-h-[44px] px-4" })}
          >
            Sesi pelatihan baru
          </Link>
        </>
      }
    >
      <TnaTabs current="efek" />
      <State
        loading={report.loading}
        error={report.error}
        retry={report.refetch}
        skeleton={{ rows: 4, columns: 6 }}
      />
      {data && (
        <>
          <ReportFilters
            to="/tna/efek"
            search={search}
            years={data.years}
            teams={data.teams}
          />
          {pending > 0 && (
            <StatusDot tone="hollow" className="text-fg2">
              {pending} peserta dinilai otomatis setelah bulan sesudah kelasnya
              ditutup.
            </StatusDot>
          )}

          <Section
            id="efek-programs"
            title="Program pelatihan"
            caption={
              <InfoTip label="Cara membaca tabel" className={touchTipClass}>
                Dibanding layanan adalah median selisih perubahan skor peserta
                terhadap rata-rata layanan yang sama. Bulan pelatihan dan bulan
                berjalan tidak dihitung.
              </InfoTip>
            }
          >
            <DataTable label="Program pelatihan">
              <thead>
                <tr>
                  <th scope="col">Program</th>
                  <th scope="col" className="num">
                    Sesi
                  </th>
                  <th scope="col" className="num">
                    Dievaluasi
                  </th>
                  <th scope="col" className="num">
                    Dibanding layanan
                  </th>
                  <th scope="col" className="num">
                    Temuan per sesi
                  </th>
                  <th scope="col" className="num">
                    Naik · stabil · turun
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.programs.map((program) => {
                  const own = data.sessions.filter(
                    (s) => s.program_code === program.code,
                  ).length;
                  const service = (
                    <span className="block text-caption text-muted-foreground">
                      {SERVICE_LABELS[program.service_type]}
                    </span>
                  );
                  if (!own)
                    return (
                      <tr key={program.code} data-program={program.code}>
                        <td data-label="">
                          <span className="font-medium text-fg2">
                            {program.name}
                          </span>
                          {service}
                        </td>
                        <td colSpan={5} data-label="" className="text-label">
                          <span className="text-muted-foreground">
                            Belum ada sesi pelatihan ·{" "}
                          </span>
                          <Link
                            to="/tna/efek/sesi/baru"
                            search={{ program: program.code }}
                            className={linkClass}
                          >
                            Tambah sesi
                            <span className="sr-only"> {program.name}</span>
                          </Link>
                        </td>
                      </tr>
                    );
                  return (
                    <tr key={program.code} data-program={program.code}>
                      <td data-label="">
                        <Link
                          to="/tna/efek/program/$code"
                          params={{ code: program.code }}
                          search={filters}
                          className={linkClass}
                        >
                          {program.name}
                        </Link>
                        {service}
                      </td>
                      <td data-label="Sesi" className="num">
                        {own}
                      </td>
                      <td data-label="Dievaluasi" className="num">
                        {program.evaluated} dari {program.participants}
                      </td>
                      {program.evaluated > 0 ? (
                        <>
                          <td
                            data-label="Dibanding layanan"
                            className={`num font-medium ${deltaClass(program.median_relative_delta)}`}
                          >
                            {fmtDelta(program.median_relative_delta)} poin
                          </td>
                          <td data-label="Temuan per sesi" className="num">
                            {fmt(program.findings_per_session_before)} →{" "}
                            {fmt(program.findings_per_session_after)}
                          </td>
                          <td
                            data-label="Naik · stabil · turun"
                            className="num"
                          >
                            {program.naik} · {program.stabil} · {program.turun}
                          </td>
                        </>
                      ) : (
                        <td
                          colSpan={3}
                          data-label="Hasil"
                          className="text-label text-muted-foreground"
                        >
                          Menunggu bulan selesai sesudah kelas
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Section>

          <Section
            id="efek-sessions"
            title="Sesi pelatihan"
            actions={
              <label className="flex min-w-0 items-center gap-2 text-label font-medium">
                <span>Program</span>
                <select
                  className={`${selectClass} w-auto min-w-44`}
                  value={search.program ?? ""}
                  onChange={(e) =>
                    navigate({
                      to: "/tna/efek",
                      search: {
                        ...filters,
                        ...(e.target.value ? { program: e.target.value } : {}),
                      },
                      replace: true,
                    })
                  }
                >
                  <option value="">Semua program</option>
                  {data.programs.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            }
          >
            {visible.length === 0 ? (
              <StatePanel
                type="empty"
                title="Belum ada sesi pelatihan"
                description="Tambah sesi pelatihan atau impor daftar peserta dari Excel untuk mulai mengukur."
              />
            ) : (
              <DataTable label="Daftar sesi pelatihan">
                <thead>
                  <tr>
                    <th scope="col">Sesi</th>
                    <th scope="col">Tanggal</th>
                    <th scope="col" className="num">
                      Peserta
                    </th>
                    <th scope="col" className="num">
                      Dievaluasi
                    </th>
                    <th scope="col" className="num">
                      Rata-rata perubahan
                    </th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((s) => (
                    <tr key={s.id}>
                      <td data-label="">
                        <Link
                          to="/tna/efek/sesi/$id"
                          params={{ id: s.id }}
                          className={linkClass}
                        >
                          {s.title}
                        </Link>
                        <span className="block text-caption text-muted-foreground">
                          <Link
                            to="/tna/efek/program/$code"
                            params={{ code: s.program_code }}
                            search={{ ...filters, session: s.id }}
                            aria-label={`Rincian ${s.title}`}
                            className={`${rowTargetClass} underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-foreground`}
                          >
                            {programName(s.program_code)}
                          </Link>{" "}
                          · {SERVICE_LABELS[s.service_type]}
                          {s.tna_plan && (
                            <span className="block">
                              Rencana: {s.tna_plan.title}
                              {s.tna_plan.status === "dibatalkan" &&
                                ` · ${planStatusLabels.dibatalkan}`}
                            </span>
                          )}
                        </span>
                      </td>
                      <td data-label="Tanggal">{sessionDates(s)}</td>
                      <td data-label="Peserta" className="num">
                        {s.participants}
                      </td>
                      <td data-label="Dievaluasi" className="num">
                        {s.evaluated}
                      </td>
                      <td
                        data-label="Rata-rata perubahan"
                        className={`num font-medium ${deltaClass(s.avg_delta)}`}
                      >
                        {fmtDelta(s.avg_delta)}
                      </td>
                      <td data-label="Status">
                        <StatusDot tone={sessionTone[s.status]}>
                          {sessionStatusLabel(s)}
                        </StatusDot>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            )}
          </Section>
        </>
      )}
    </Surface>
  );
}
