import { useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  createTnaNeedSchema,
  type QAPeriod,
  type RootCauseClusterId,
  type TnaParameterDetail,
  type TnaPeriodMetrics,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { rpcClient } from "../../lib/api/rpc-client";
import { Button, buttonVariants } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";
import StatePanel from "@/components/ui/state-panel";
import { PersonPhoto } from "@/components/ui/person-photo";
import { cn } from "@/lib/utils";
import { SERVICE_LABELS } from "../../lib/scoring";
import {
  ChoiceGroup,
  DataTable,
  Field,
  MutationState,
  Section,
  State,
  StickyBar,
  Surface,
} from "./shared";
import {
  clusterLabels,
  gapTypeLabels,
  interventionLabels,
  number,
  parameterQuery,
  periodLabel,
  runningPeriodNotice,
  selectClass,
  trend,
  tnaResponse,
  useTnaMutation,
} from "./utils";

const AGENTS_SHOWN = 8;

export default function TnaParameter() {
  const search = useSearch({ from: "/tna/parameter" });
  const response = useApi<TnaParameterDetail>(
    `/tna/parameters/detail?${parameterQuery(search.service, search.period, search.indicator, search.compare)}`,
    { reuseRecent: true },
  );
  const periods = useApi<QAPeriod[]>("/sidak/periods", { reuseRecent: true });
  const periodName = (id: string) => {
    const p = periods.data?.find((item) => item.id === id);
    return p ? periodLabel(p.year, p.month) : null;
  };
  const m = response.data?.metrics;
  const name = m?.parameterName ?? "Detail parameter";
  const current = periodName(search.period);
  return (
    <Surface
      wide
      location={[
        { label: "TNA", link: { to: "/tna" } },
        {
          label: "Kebutuhan",
          link: {
            to: "/tna/kelas",
            search: {
              service: search.service,
              period: search.period,
              compare: search.compare,
            },
          },
        },
        { label: name },
      ]}
      title={name}
      meta={
        m
          ? [
              SERVICE_LABELS[search.service],
              current,
              m.isCandidate ? "Kandidat" : "Bukan kandidat",
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      description={
        m
          ? `${trend(m)}.${
              m.auditStatus !== "no_audit"
                ? ` Muncul pada ${m.affectedAgents} dari ${m.auditedAgents} agen yang diaudit.`
                : ""
            }`
          : "Baca data dan sampel tiket sebelum memvalidasi kebutuhan pelatihan."
      }
    >
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 5, columns: 4 }}
      />
      {!response.loading && !response.error && response.data && (
        <ParameterContent
          key={`${search.service}/${search.period}/${search.indicator}/${search.compare}/${search.previous_plan}`}
          detail={response.data}
          periodName={periodName}
        />
      )}
    </Surface>
  );
}

function PeriodRow({
  label,
  metrics: p,
  current = false,
}: {
  label: string;
  metrics: TnaPeriodMetrics;
  current?: boolean;
}) {
  const none = p.auditStatus === "no_audit";
  return (
    <tr data-current={current || undefined}>
      <td>
        {label}
        {current && <span className="sr-only"> (periode ini)</span>}
      </td>
      <td data-label="Per 100 sesi" className="num">
        {none ? "Belum diaudit" : number(p.ratePer100)}
      </td>
      <td data-label="Sebaran agen" className="num">
        {none ? "–" : `${number(p.spreadPct)}%`}
      </td>
      <td data-label="Temuan / sesi" className="num">
        {none ? "–" : `${p.findings} / ${p.sampledSessions}`}
      </td>
    </tr>
  );
}

/** Tiket milik satu dugaan penyebab: lewat id temuan atau nomor tiket. */
function ticketMatcher(detail: TnaParameterDetail) {
  const byCluster = new Map<RootCauseClusterId, Set<string>>();
  for (const cluster of detail.clusters) {
    const keys = new Set<string>();
    for (const e of cluster.evidence) {
      keys.add(`id:${e.id}`);
      if (e.no_tiket) keys.add(`t:${e.no_tiket.trim().toUpperCase()}`);
    }
    for (const ref of cluster.ticketReferences ?? [])
      keys.add(`t:${ref.no_tiket.trim().toUpperCase()}`);
    byCluster.set(cluster.clusterId, keys);
  }
  return (
    ticket: TnaParameterDetail["sample_tickets"][number],
  ): RootCauseClusterId | null => {
    for (const [id, keys] of byCluster)
      if (
        keys.has(`id:${ticket.id}`) ||
        keys.has(`t:${ticket.no_tiket.trim().toUpperCase()}`)
      )
        return id;
    return null;
  };
}

function ParameterContent({
  detail: d,
  periodName,
}: {
  detail: TnaParameterDetail;
  periodName: (id: string) => string | null;
}) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/tna/parameter" });
  const mutation = useTnaMutation();
  const [invalid, setInvalid] = useState(false);
  const [filter, setFilter] = useState<RootCauseClusterId | null>(null);
  const [cause, setCause] = useState<RootCauseClusterId>(
    d.clusters[0]?.clusterId ?? "lainnya",
  );
  const [noteLength, setNoteLength] = useState(0);
  const [showAllAgents, setShowAllAgents] = useState(false);
  const clusterOf = useMemo(() => ticketMatcher(d), [d]);
  const m = d.metrics;
  const noFindings = m.auditStatus === "no_audit" || m.findings === 0;
  const maxFindings = Math.max(1, ...d.affected_agents.map((a) => a.findings));
  const agents = showAllAgents
    ? d.affected_agents
    : d.affected_agents.slice(0, AGENTS_SHOWN);
  const tickets = d.sample_tickets.filter(
    (t) => filter === null || clusterOf(t) === filter,
  );
  const filterLabel = d.clusters.find((c) => c.clusterId === filter)?.label;
  const pickCluster = (id: RootCauseClusterId) => {
    const next = filter === id ? null : id;
    setFilter(next);
    if (next) setCause(next);
  };
  const compareCaption =
    m.comparisonRatePer100 !== null
      ? `Rata-rata pembanding ${number(m.comparisonRatePer100)} per 100 sesi. `
      : "";
  const disabled = mutation.busy || mutation.conflict || noFindings;
  return (
    <>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] lg:items-start">
        <div className="min-w-0 space-y-10">
          {search.previous_plan && (
            <p role="status" className="text-label">
              Validasi lanjutan dari rencana sebelumnya. Kebutuhan baru akan
              ditautkan setelah validasi disimpan.
            </p>
          )}
          {m.periodStatus === "berjalan" ? (
            <StatePanel
              className="text-foreground!"
              type="warning"
              {...runningPeriodNotice}
            />
          ) : (
            !m.isCandidate && (
              <StatePanel
                className="text-foreground!"
                type="warning"
                title="Parameter ini bukan kandidat otomatis"
                description="Trainer tetap dapat memvalidasi bila ada temuan yang perlu ditindaklanjuti."
              />
            )
          )}

          <Section id="tna-periods" title="Angka per periode">
            <DataTable label="Angka per periode" stack={false}>
              <thead>
                <tr>
                  <th scope="col">Periode</th>
                  <th scope="col" className="num">
                    Per 100 sesi
                  </th>
                  <th scope="col" className="num">
                    Sebaran agen
                  </th>
                  <th scope="col" className="num">
                    Temuan / sesi
                  </th>
                </tr>
              </thead>
              <tbody>
                <PeriodRow
                  current
                  label={periodName(m.periodId) ?? "Periode ini"}
                  metrics={m}
                />
                {m.comparePeriods.map((p, index) => (
                  <PeriodRow
                    key={p.periodId}
                    label={
                      periodName(p.periodId) ??
                      `Periode pembanding ${index + 1}`
                    }
                    metrics={p}
                  />
                ))}
              </tbody>
            </DataTable>
            <p className="text-caption text-muted-foreground">
              {compareCaption}
              Saran intervensi: {interventionLabels[m.suggestedIntervention]}.
              {!m.comparePeriods.length &&
              m.trendStatus !== "no_comparison_data"
                ? " Belum ada periode pembanding."
                : ""}
              {m.insufficientData
                ? " Data belum cukup untuk kesimpulan kuat."
                : ""}
            </p>
          </Section>

          <Section
            id="tna-agents"
            title="Agen terdampak"
            caption={
              m.auditStatus !== "no_audit"
                ? `${d.affected_agents.length} dari ${m.auditedAgents} agen yang diaudit`
                : undefined
            }
          >
            {d.affected_agents.length ? (
              <DataTable label="Agen terdampak">
                <thead>
                  <tr>
                    <th scope="col">Agen</th>
                    <th scope="col" className="num">
                      Temuan
                    </th>
                    <th scope="col" className="w-[35%]">
                      <span className="sr-only">Perbandingan temuan</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {agents.map((a) => (
                    <tr key={a.peserta_id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <PersonPhoto
                            name={a.nama}
                            src={a.foto_url}
                            frame={a.photo_frame}
                            personId={a.peserta_id}
                            size="md"
                            alt=""
                            lazy
                          />
                          <div className="min-w-0">
                            <p className="font-medium">
                              {a.nama ?? "Nama tidak tersedia"}
                            </p>
                            <p className="text-caption text-muted-foreground">
                              {a.tim ?? "Tanpa tim"}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td data-label="Temuan" className="num">
                        {a.findings}
                      </td>
                      <td className="tna-desktop align-middle">
                        <span
                          aria-hidden="true"
                          className="block h-1.5 rounded-full bg-muted"
                        >
                          <span
                            className="block h-full rounded-full bg-module-tna"
                            style={{
                              width: `${(a.findings / maxFindings) * 100}%`,
                            }}
                          />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            ) : (
              <p className="text-label text-muted-foreground">
                Tidak ada agen terdampak.
              </p>
            )}
            {d.affected_agents.length > AGENTS_SHOWN && (
              <Button
                variant="ghost"
                className="min-h-[44px]"
                onClick={() => setShowAllAgents((v) => !v)}
              >
                {showAllAgents
                  ? "Tampilkan lebih sedikit"
                  : `Lihat ${d.affected_agents.length - AGENTS_SHOWN} agen lain`}
              </Button>
            )}
          </Section>

          <Section id="tna-clusters" title="Dugaan penyebab">
            <p className="text-caption text-muted-foreground">
              Dugaan otomatis dari isi temuan. Pilih satu untuk menyaring sampel
              tiket.
            </p>
            {d.clusters.length ? (
              <ul className="divide-y divide-border border-y border-border">
                {d.clusters.map((c) => (
                  <li key={c.clusterId}>
                    <button
                      type="button"
                      aria-pressed={filter === c.clusterId}
                      onClick={() => pickCluster(c.clusterId)}
                      className={cn(
                        "grid w-full gap-x-4 gap-y-1 px-3 py-3 text-left transition-colors duration-150 hover:bg-surface-sunken focus-visible:outline-2 focus-visible:outline-foreground sm:grid-cols-[minmax(0,1fr)_auto]",
                        filter === c.clusterId && "bg-surface-sunken",
                      )}
                    >
                      <span className="flex items-center gap-2 font-medium text-foreground">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 shrink-0 rounded-full border border-fg3",
                            filter === c.clusterId &&
                              "border-foreground bg-foreground",
                          )}
                        />
                        {c.label}
                      </span>
                      <span className="text-caption tabular-nums text-muted-foreground sm:text-right">
                        {c.findingsCount} temuan · {c.affectedTickets} tiket
                      </span>
                      <span className="max-w-[70ch] pl-4 text-label text-fg2 sm:col-span-2">
                        {c.recommendation}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-label text-muted-foreground">
                Belum ada dugaan penyebab.
              </p>
            )}
          </Section>

          <Section
            id="tna-tickets"
            title="Sampel tiket"
            caption={
              <>
                {tickets.length} tiket
                {filterLabel && (
                  <>
                    {` · ${filterLabel} · `}
                    <button
                      type="button"
                      onClick={() => setFilter(null)}
                      className="underline underline-offset-4 hover:text-foreground"
                    >
                      Tampilkan semua
                    </button>
                  </>
                )}
              </>
            }
          >
            {tickets.length ? (
              <ul className="divide-y divide-border border-y border-border">
                {tickets.map((t) => {
                  const cluster = clusterOf(t);
                  return (
                    <li
                      key={t.id}
                      className="grid gap-3 py-4 text-label sm:grid-cols-[minmax(140px,180px)_minmax(0,1fr)_minmax(0,1fr)]"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-label break-all text-foreground">
                          {t.no_tiket}
                        </p>
                        {cluster && (
                          <p className="text-caption text-muted-foreground">
                            {clusterLabels[cluster]}
                          </p>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-caption text-muted-foreground">
                          Yang salah
                        </p>
                        <p className="max-w-[65ch] break-words">
                          {t.ketidaksesuaian ?? "Tidak tersedia"}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="text-caption text-muted-foreground">
                          Sebaiknya
                        </p>
                        <p className="max-w-[65ch] break-words text-fg2">
                          {t.sebaiknya ?? "Tidak tersedia"}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-label text-muted-foreground">
                {filter
                  ? "Tidak ada sampel tiket untuk dugaan ini."
                  : "Tidak ada sampel tiket."}
              </p>
            )}
          </Section>
        </div>

        <aside
          id="tna-validasi"
          aria-labelledby="tna-validasi-h"
          className="min-w-0 scroll-mt-6 lg:sticky lg:top-6"
        >
          <form
            className="space-y-5 rounded-xl border border-border p-5"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              const parsed = createTnaNeedSchema.safeParse({
                service_type: search.service,
                period_id: search.period,
                indicator_id: search.indicator,
                compare_count: search.compare,
                ...(search.previous_plan
                  ? { previous_plan_id: search.previous_plan }
                  : {}),
                validated_cluster_id: fields.get("cluster"),
                cause_note: fields.get("note"),
                gap_type: fields.get("gap"),
                outcome: fields.get("outcome"),
              });
              setInvalid(!parsed.success);
              if (parsed.success)
                mutation.run(async () => {
                  const need = await tnaResponse(
                    rpcClient.v1.tna.needs.$post({ json: parsed.data }),
                  );
                  await navigate({
                    to: "/tna/kebutuhan/$id",
                    params: { id: need.id },
                  });
                }, "Validasi tersimpan");
            }}
          >
            <div className="space-y-1">
              <h2
                id="tna-validasi-h"
                className="font-heading text-h3 font-semibold"
              >
                Validasi kebutuhan
              </h2>
              <p className="text-caption text-muted-foreground">
                Baca sampel tiket dulu. Hasilnya disimpan sebagai kebutuhan;
                rencana disusun sesudahnya.
              </p>
            </div>
            {noFindings && (
              <StatePanel
                className="text-foreground!"
                type="warning"
                title="Validasi belum tersedia"
                description="Validasi membutuhkan audit dengan minimal satu temuan."
              />
            )}
            <fieldset disabled={disabled} className="space-y-5">
              <Field
                label="Penyebab tervalidasi"
                help={
                  filter && filter === cause
                    ? "Dipilih dari dugaan yang Anda buka"
                    : d.clusters[0]?.clusterId === cause
                      ? `Dugaan teratas, ${d.clusters[0].findingsCount} temuan`
                      : undefined
                }
              >
                <select
                  name="cluster"
                  className={selectClass}
                  value={cause}
                  onChange={(e) =>
                    setCause(e.target.value as RootCauseClusterId)
                  }
                >
                  {Object.entries(clusterLabels).map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </Field>
              <ChoiceGroup
                legend="Jenis gap"
                name="gap"
                segmented
                defaultValue="skill"
                options={Object.entries(gapTypeLabels).map(
                  ([value, label]) => ({ value, label }),
                )}
              />
              <Field
                label="Catatan penyebab"
                help={`Minimal 10 karakter · ${noteLength.toLocaleString("id-ID")} dari 2.000`}
              >
                <Textarea
                  name="note"
                  required
                  minLength={10}
                  maxLength={2000}
                  rows={4}
                  onChange={(e) => setNoteLength(e.target.value.length)}
                  placeholder="Apa yang terjadi di tiket dan kenapa"
                />
              </Field>
              <ChoiceGroup
                legend="Keputusan"
                name="outcome"
                defaultValue="training"
                options={[
                  { value: "training", label: "Pelatihan" },
                  {
                    value: "eskalasi_non_training",
                    label: "Eskalasi non-pelatihan",
                    description: "Tidak dibuatkan rencana pelatihan",
                  },
                ]}
              />
            </fieldset>
            {invalid && (
              <p role="alert" className="text-label text-destructive-text">
                Periksa penyebab, jenis gap, dan catatan minimal 10 karakter.
              </p>
            )}
            <MutationState
              mutation={mutation}
              reload={() => {
                mutation.reset();
                window.location.reload();
              }}
            />
            <Button
              className="min-h-[44px] w-full"
              type="submit"
              disabled={disabled}
            >
              {mutation.busy ? "Menyimpan…" : "Simpan validasi"}
            </Button>
          </form>
        </aside>
      </div>
      {!noFindings && (
        <StickyBar className="lg:hidden">
          <a
            href="#tna-validasi"
            className={buttonVariants({
              className: "min-h-[44px] w-full",
            })}
          >
            Ke form validasi
          </a>
        </StickyBar>
      )}
    </>
  );
}
