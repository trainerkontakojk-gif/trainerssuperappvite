import { Link, useNavigate, useParams } from "@tanstack/react-router";
import type {
  CreateTnaPlan,
  QAPeriod,
  TnaNeedDetail,
  TnaParameterDetail,
  TnaProgram,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { rpcClient } from "../../lib/api/rpc-client";
import { SERVICE_LABELS } from "../../lib/scoring";
import {
  DataTable,
  MutationState,
  Section,
  State,
  StatusDot,
  Surface,
} from "./shared";
import {
  calendarDate,
  clusterLabels,
  gapTypeLabels,
  number,
  parameterQuery,
  periodLabel,
  planStatusLabels,
  planStatusTone,
  tnaLinkClass,
  tnaResponse,
  useTnaMutation,
  wibDate,
} from "./utils";
import { PlanForm } from "./PlanForm";

export default function TnaNeedPage() {
  const { id } = useParams({ from: "/tna/kebutuhan/$id" });
  const response = useApi<TnaNeedDetail>(`/tna/needs/${id}`);
  const periods = useApi<QAPeriod[]>("/sidak/periods");
  const need = response.data?.need;
  const period = need
    ? periods.data?.find((p) => p.id === need.period_id)
    : undefined;
  const name = need?.validation_snapshot.parameterName ?? "Kebutuhan pelatihan";
  const plans = response.data?.plans ?? [];
  return (
    <Surface
      location={[
        { label: "TNA", link: { to: "/tna" } },
        {
          label: "Kebutuhan",
          link: need
            ? {
                to: "/tna/kelas",
                search: {
                  service: need.service_type,
                  period: need.period_id,
                  compare: need.compare_count,
                },
              }
            : { to: "/tna/kelas" },
        },
        { label: name },
      ]}
      title={name}
      meta={
        need
          ? [
              SERVICE_LABELS[need.service_type],
              period ? periodLabel(period.year, period.month) : null,
              `divalidasi ${wibDate(need.created_at)}`,
              need.outcome !== "training"
                ? "eskalasi non-pelatihan"
                : plans.length
                  ? null
                  : "belum ada rencana",
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
    >
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 4, columns: 2 }}
      />
      {!response.loading && !response.error && response.data && (
        <NeedContent
          key={id}
          detail={response.data}
          reload={response.refetch}
        />
      )}
    </Surface>
  );
}

function NeedContent({
  detail: { need, plans },
  reload,
}: {
  detail: TnaNeedDetail;
  reload: () => unknown;
}) {
  const navigate = useNavigate();
  const mutation = useTnaMutation();
  const snap = need.validation_snapshot;
  const openPlan = plans.find((p) => p.status !== "dibatalkan");
  const canCreate = need.outcome === "training" && !openPlan;
  const parameter = useApi<TnaParameterDetail>(
    canCreate
      ? `/tna/parameters/detail?${parameterQuery(need.service_type, need.period_id, need.indicator_id, need.compare_count)}`
      : null,
  );
  const catalog = useApi<TnaProgram[]>(canCreate ? "/tna/programs" : null);
  const hints: Record<string, string> = {};
  for (const p of catalog.data ?? []) {
    if (p.trigger_clusters.includes(need.validated_cluster_id))
      hints[p.id] =
        `cocok dengan penyebab ${clusterLabels[need.validated_cluster_id]}`;
  }
  for (const p of catalog.data ?? []) {
    if (!(p.id in hints) && p.service_types.includes(need.service_type))
      hints[p.id] = `cocok dengan layanan ${SERVICE_LABELS[need.service_type]}`;
  }
  const firstHint = Object.keys(hints)[0];
  const initial: CreateTnaPlan = {
    need_id: need.id,
    program_id: firstHint ?? catalog.data?.[0]?.id ?? "",
    title: "",
    intervention_type: snap.suggestedIntervention,
    start_date: "",
    end_date: "",
    evaluation_due_date: "",
    target_max_rate_per_100: 0,
    target_max_spread_pct: 0,
    participant_peserta_ids:
      parameter.data?.affected_agents.map((a) => a.peserta_id) ?? [],
  };
  const atValidation =
    snap.auditStatus === "no_audit"
      ? "Belum ada audit pada periode ini"
      : `${number(snap.ratePer100)} per 100 sesi · sebaran ${number(snap.spreadPct)}% (${snap.affectedAgents} dari ${snap.auditedAgents} agen) · ${snap.findings} temuan dari ${snap.sampledSessions} sesi`;
  return (
    <div className="space-y-10">
      <Section id="tna-need-result" title="Hasil validasi">
        <dl className="grid gap-x-6 gap-y-3 text-label sm:grid-cols-[minmax(140px,200px)_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Penyebab</dt>
          <dd>{clusterLabels[need.validated_cluster_id]}</dd>
          <dt className="text-muted-foreground">Jenis gap</dt>
          <dd>{gapTypeLabels[need.gap_type]}</dd>
          <dt className="text-muted-foreground">Keputusan</dt>
          <dd>
            {need.outcome === "training"
              ? "Pelatihan"
              : "Eskalasi non-pelatihan, tidak dibuatkan rencana pelatihan"}
          </dd>
          <dt className="text-muted-foreground">Catatan trainer</dt>
          <dd className="max-w-[70ch] whitespace-pre-wrap break-words">
            {need.cause_note}
          </dd>
          <dt className="text-muted-foreground">Angka saat validasi</dt>
          <dd className="tabular-nums">{atValidation}</dd>
        </dl>
      </Section>

      {plans.length > 0 && (
        <Section id="tna-need-plans" title="Rencana terkait">
          <DataTable label="Rencana terkait">
            <thead>
              <tr>
                <th scope="col">Rencana</th>
                <th scope="col">Jadwal</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {plans.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link
                      className={tnaLinkClass}
                      to="/tna/rencana/$id"
                      params={{ id: p.id }}
                    >
                      {p.title}
                    </Link>
                  </td>
                  <td data-label="Jadwal">
                    {calendarDate(p.start_date)} – {calendarDate(p.end_date)}
                  </td>
                  <td data-label="Status">
                    <StatusDot tone={planStatusTone[p.status]}>
                      {planStatusLabels[p.status]}
                    </StatusDot>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Section>
      )}

      <MutationState
        mutation={mutation}
        reload={() => {
          mutation.reset();
          reload();
        }}
      />

      {canCreate && (
        <Section
          id="tna-need-plan"
          title="Susun rencana"
          caption="Disimpan sebagai draf. Angka awal dan peserta dikunci saat rencana diaktifkan."
        >
          <State
            loading={parameter.loading || catalog.loading}
            error={parameter.error || catalog.error}
            retry={() => {
              parameter.refetch();
              catalog.refetch();
            }}
            skeleton={{ rows: 4, columns: 2 }}
          />
          {parameter.data &&
            catalog.data &&
            !parameter.loading &&
            !catalog.loading &&
            !parameter.error &&
            !catalog.error && (
              <PlanForm
                initial={initial}
                programs={catalog.data}
                programHints={hints}
                current={{
                  rate: parameter.data.metrics.ratePer100,
                  spread: parameter.data.metrics.spreadPct,
                }}
                suggestedIntervention={snap.suggestedIntervention}
                participants={parameter.data.affected_agents.map((a) => ({
                  id: a.peserta_id,
                  name: a.nama ?? "Nama tidak tersedia",
                  team: a.tim,
                  photo: a.foto_url,
                  frame: a.photo_frame,
                  findings: a.findings,
                }))}
                busy={mutation.busy}
                disabled={mutation.conflict}
                onSave={(values) =>
                  mutation.run(async () => {
                    const p = await tnaResponse(
                      rpcClient.v1.tna.plans.$post({ json: values }),
                    );
                    await navigate({
                      to: "/tna/rencana/$id",
                      params: { id: p.id },
                    });
                  }, "Rencana dibuat")
                }
              />
            )}
        </Section>
      )}
    </div>
  );
}
