import { Link, useParams } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import type {
  RootCauseClusterId,
  TnaAgentPriorityDetail,
  TnaAgentTicket,
} from "@trainers/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { PersonPhoto } from "@/components/ui/person-photo";
import { cn } from "@/lib/utils";
import { useApi } from "../../hooks/useApi";
import { SERVICE_LABELS } from "../../lib/scoring";
import { AgentScoreChart } from "./AgentScoreChart";
import {
  agentAdvice,
  agentReasons,
  agentTags,
  categoryLabels,
  categoryTone,
  downloadCoachingSheet,
  monthAbbr,
  monthRange,
  scoreText,
} from "./agent-priority-copy";
import { Section, State, StatusDot, Surface } from "./shared";
import { calendarDate, periodLabel, sessionDates } from "./utils";
import { TnaTabs } from "./TnaTabs";

/** One filter at a time: a parameter or an error pattern. */
type TicketFilter =
  | { by: "parameter"; value: string }
  | { by: "pattern"; value: RootCauseClusterId };

const FIRST_TICKETS = 3;

const filterRowClass = (selected: boolean) =>
  cn(
    "w-full min-h-[44px] items-center gap-2 rounded-lg px-2 py-2 text-left text-label transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground",
    selected && "bg-muted font-semibold",
  );

function ChangeSigns({ detail: d }: { detail: TnaAgentPriorityDetail }) {
  const { agent: a, coaching_since: since } = d;
  const scores = a.months.flatMap((m) => (m.score === null ? [] : [m.score]));
  const good = scores.filter((s) => s >= d.target).length;
  const coaching = a.category === "coaching";
  const status = !coaching
    ? a.recently_improved
      ? "Sudah keluar dari Coaching"
      : null
    : good
      ? "Mulai membaik"
      : "Belum berubah";
  const focus = d.parameters.find((p) => p.name === a.focus?.name);
  const [previous, current] = scores.slice(-2);
  return (
    <Section id="agen-perubahan" title="Tanda perubahan">
      <p className="text-label text-fg2">
        {coaching && since
          ? `Masuk Coaching sejak ${periodLabel(since.year, since.month)}. `
          : ""}
        {status ? (
          <>
            Status sekarang:{" "}
            <strong className="text-foreground">{status}</strong>.
          </>
        ) : (
          "Agen ini tidak sedang masuk Coaching."
        )}
      </p>
      <dl className="grid gap-4 sm:grid-cols-3">
        <div>
          <dt className="text-label text-fg2">Bulan yang mencapai {d.target}</dt>
          <dd className="mt-1 text-h2 font-bold tabular-nums">
            {good} dari {scores.length}
          </dd>
          <dd className="text-caption text-fg2">
            Dua bulan pindah ke Pantau, tiga bulan keluar dari Coaching.
          </dd>
        </div>
        {focus && (
          <div>
            <dt className="text-label text-fg2">Temuan parameter fokus</dt>
            <dd className="mt-1 text-h2 font-bold tabular-nums">
              {focus.findings.join(", ")}
            </dd>
            <dd className="text-caption text-fg2">
              Per bulan, {a.months.map(monthAbbr).join(", ")}.
            </dd>
          </div>
        )}
        {previous !== undefined && current !== undefined && (
          <div>
            <dt className="text-label text-fg2">Skor dua bulan terakhir</dt>
            <dd className="mt-1 text-h2 font-bold tabular-nums">
              {scoreText(previous)} → {scoreText(current)}
            </dd>
            <dd className="text-caption text-fg2">
              Satu bulan saja belum cukup untuk menilai perubahan.
            </dd>
          </div>
        )}
      </dl>
    </Section>
  );
}

function Ticket({
  ticket: t,
  pattern,
}: {
  ticket: TnaAgentTicket;
  pattern: string;
}) {
  const when = t.tanggal_layanan
    ? calendarDate(t.tanggal_layanan)
    : periodLabel(t.year, t.month);
  const time = t.jam_layanan
    ? `, ${t.jam_layanan.slice(0, 5).replace(":", ".")} WIB`
    : "";
  return (
    <article className="space-y-3 border-b border-border py-4">
      <div>
        <h3 className="text-body font-semibold">{t.parameter}</h3>
        <p className="text-caption text-fg2">
          {t.no_tiket ?? "Tanpa nomor tiket"} · {when}
          {time} · {pattern}
        </p>
      </div>
      <dl className="grid gap-3 text-label sm:grid-cols-2 sm:gap-6">
        {(
          [
            ["Yang salah", t.ketidaksesuaian],
            ["Sebaiknya", t.sebaiknya],
          ] as const
        ).map(([label, note]) => (
          <div key={label} className="min-w-0">
            <dt className="font-semibold">{label}</dt>
            <dd className={cn("whitespace-pre-line", !note && "text-fg2")}>
              {note ?? "Catatan tidak diisi"}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function Findings({ detail: d }: { detail: TnaAgentPriorityDetail }) {
  const [filter, setFilter] = useState<TicketFilter | null>(null);
  const [showAll, setShowAll] = useState(false);
  const choose = (next: TicketFilter) => {
    setShowAll(false);
    setFilter((current) =>
      current?.by === next.by && current.value === next.value ? null : next,
    );
  };
  const patternLabel = (id: RootCauseClusterId) =>
    d.patterns.find((p) => p.cluster_id === id)?.label ?? "Lainnya";
  const tickets = d.tickets.filter(
    (t) =>
      !filter ||
      (filter.by === "parameter" ? t.parameter : t.cluster_id) === filter.value,
  );
  const shown = showAll ? tickets : tickets.slice(0, FIRST_TICKETS);
  const range = monthRange(d.agent.months[0]!, d.agent.months[2]!);
  const properInput = d.parameters.findIndex((p) => p.proper_input);
  const columns = "grid grid-cols-[minmax(0,1fr)_repeat(4,34px)]";

  if (!d.tickets.length)
    return (
      <Section id="agen-tiket" title="Tiket dan catatan QA">
        <p className="text-label text-fg2">Tidak ada temuan pada {range}.</p>
      </Section>
    );
  return (
    <>
      <div className="grid gap-8 lg:grid-cols-2">
        <Section id="agen-parameter" title="Parameter yang paling sering salah">
          <div>
            <p
              className={cn(columns, "gap-2 px-2 text-caption text-fg2")}
              aria-hidden="true"
            >
              <span>Jumlah temuan</span>
              {d.agent.months.map((m) => (
                <span key={m.month} className="text-right">
                  {monthAbbr(m)}
                </span>
              ))}
              <span className="text-right">Total</span>
            </p>
            {d.parameters.map((p, i) => {
              const selected =
                filter?.by === "parameter" && filter.value === p.name;
              return (
                <div key={p.name}>
                  {i === properInput && (
                    <p className="mt-2 border-t border-border px-2 pt-3 text-caption text-fg2">
                      Dipisahkan karena hampir selalu berulang
                    </p>
                  )}
                  <button
                    type="button"
                    aria-pressed={selected}
                    onClick={() => choose({ by: "parameter", value: p.name })}
                    className={cn(columns, filterRowClass(selected))}
                  >
                    <span className="min-w-0">{p.name}</span>
                    {p.findings.map((n, month) => (
                      <span
                        key={month}
                        className={cn(
                          "text-right tabular-nums",
                          !n && "text-fg2",
                        )}
                      >
                        <span className="sr-only">
                          {monthAbbr(d.agent.months[month]!)}{" "}
                        </span>
                        {n}
                      </span>
                    ))}
                    <span className="text-right font-semibold tabular-nums">
                      <span className="sr-only">Total </span>
                      {p.findings.reduce((a, b) => a + b, 0)}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        </Section>
        <Section
          id="agen-pola"
          title="Pola kesalahan"
          caption="Dibaca otomatis dari kata kunci di catatan QA"
        >
          <div>
            {d.patterns.map((p) => {
              const selected =
                filter?.by === "pattern" && filter.value === p.cluster_id;
              return (
                <button
                  key={p.cluster_id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => choose({ by: "pattern", value: p.cluster_id })}
                  className={cn(
                    "grid grid-cols-[minmax(0,1fr)_34px]",
                    filterRowClass(selected),
                  )}
                >
                  <span className="min-w-0">
                    {p.label}
                    {p.cluster_id === "lainnya" && (
                      <span className="block text-caption font-normal text-fg2">
                        Catatannya belum dikenali, jadi perlu dibaca sendiri
                      </span>
                    )}
                  </span>
                  <span className="text-right font-semibold tabular-nums">
                    {p.findings}
                  </span>
                </button>
              );
            })}
          </div>
        </Section>
      </div>
      <Section id="agen-tiket" title="Tiket dan catatan QA">
        <div className="flex min-h-[44px] flex-wrap items-center gap-3">
          <p role="status" className="text-label text-fg2">
            {tickets.length} temuan
            {filter
              ? `: ${filter.by === "parameter" ? filter.value : patternLabel(filter.value)}`
              : `, ${range}`}
          </p>
          {filter && (
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => {
                setFilter(null);
                setShowAll(false);
              }}
            >
              Tampilkan semua temuan
            </Button>
          )}
        </div>
        <div className="border-t border-border">
          {shown.map((t) => (
            <Ticket key={t.id} ticket={t} pattern={patternLabel(t.cluster_id)} />
          ))}
        </div>
        {tickets.length > shown.length && (
          <Button
            variant="outline"
            className="min-h-[44px]"
            onClick={() => setShowAll(true)}
          >
            Tampilkan {tickets.length - shown.length} lainnya
          </Button>
        )}
      </Section>
    </>
  );
}

function AgentDetail({ detail: d }: { detail: TnaAgentPriorityDetail }) {
  const { agent: a } = d;
  const top = d.patterns[0];
  return (
    <>
      <Section
        id="agen-fokus"
        title={
          a.focus
            ? `Fokus ${a.category === "coaching" ? "coaching" : "perbaikan"}: ${a.focus.name}`
            : categoryLabels[a.category]
        }
      >
        <div className="max-w-[72ch] space-y-2 text-body">
          {a.focus && (
            <p>
              Salah di {a.focus.months} dari 3 bulan terakhir,{" "}
              {a.focus.findings} dari {d.tickets.length} temuan.
              {top && top.cluster_id !== "lainnya"
                ? ` Pola yang paling sering: ${top.label.toLocaleLowerCase("id")}.`
                : ""}
            </p>
          )}
          <p className="text-fg2">
            {agentReasons(a, { withMean: false }).join(" ")}
          </p>
          <p>
            <strong>Saran:</strong> {agentAdvice(a)}
          </p>
        </div>
      </Section>
      <Section
        id="agen-skor"
        title="Skor QA per bulan"
        caption="Bagian abu-abu: tiga bulan yang dinilai"
      >
        <AgentScoreChart history={d.history} target={d.target} />
      </Section>
      <ChangeSigns detail={d} />
      <Findings detail={d} />
      <div className="grid gap-8 lg:grid-cols-2">
        <Section id="agen-pelatihan" title="Riwayat pelatihan">
          {d.trainings.length === 0 ? (
            <p className="text-label text-fg2">
              Belum ada sesi pelatihan yang tercatat di EFEK.
            </p>
          ) : (
            <ul className="space-y-3">
              {d.trainings.map((t) => (
                <li key={t.session_id} className="text-label">
                  <p className="font-semibold">
                    {t.program_name}, {t.title}
                  </p>
                  <p className="text-fg2">
                    {sessionDates(t)}. Rata-rata skor sampai tiga bulan
                    sebelumnya {scoreText(t.score_before)}, sesudahnya{" "}
                    {t.score_after === null
                      ? "belum ada"
                      : scoreText(t.score_after)}
                    .
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section id="agen-latihan" title="Latihan simulasi">
          <p className="text-label text-fg2">
            {d.account_linked
              ? "Hasil latihan ada di Riwayat latihan."
              : "Belum ada data. Akun agen ini belum terhubung ke datanya di KTP."}
          </p>
        </Section>
      </div>
    </>
  );
}

/** Why one agent needs attention, and what to discuss with them. */
export default function TnaAgentDetailPage() {
  const { id } = useParams({ from: "/tna/agen/$id" });
  const response = useApi<TnaAgentPriorityDetail>(`/tna/agents/${id}`, {
    reuseRecent: true,
  });
  const d = response.data;
  const a = d?.agent;
  return (
    <Surface
      back={{ label: "Prioritas agen", to: "/tna" }}
      title={
        a ? (
          <span className="flex items-center gap-3">
            <PersonPhoto
              name={a.nama}
              src={a.foto_url}
              personId={a.peserta_id}
              frame={a.photo_frame}
              size="lg"
              alt=""
            />
            <span className="min-w-0">{a.nama}</span>
          </span>
        ) : (
          "Detail agen"
        )
      }
      description={
        a ? (
          <>
            <StatusDot tone={categoryTone[a.category]}>
              {[
                categoryLabels[a.category],
                SERVICE_LABELS[a.service_type],
                ...agentTags(a),
              ].join(" · ")}
            </StatusDot>
            <span className="mt-1 block">
              Rata-rata{" "}
              <strong className="tabular-nums text-foreground">
                {scoreText(a.mean)}
              </strong>{" "}
              pada {monthRange(a.months[0]!, a.months[2]!)}
              {a.history_mean !== null &&
                `, sebelumnya ${scoreText(a.history_mean)}`}
              . Target {d.target}.
            </span>
          </>
        ) : undefined
      }
      actions={
        d && a ? (
          <>
            <Link
              to="/sidak/agents/$id"
              params={{ id: a.peserta_id }}
              className={buttonVariants({ className: "min-h-[44px]" })}
            >
              Buka di SIDAK
            </Link>
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => downloadCoachingSheet(d)}
            >
              <Download data-icon="inline-start" aria-hidden="true" />
              Unduh bahan coaching
            </Button>
          </>
        ) : undefined
      }
    >
      <TnaTabs current="agen" />
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 5, columns: 4 }}
      />
      {!response.loading && !response.error && d && (
        <AgentDetail key={a!.peserta_id} detail={d} />
      )}
    </Surface>
  );
}
