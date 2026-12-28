import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import {
  VALID_SERVICE_TYPES,
  type ServiceType,
  type TnaParametersResponse,
  type TnaPeriodOption,
  type TnaNeed,
  type TnaPlan,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import StatePanel from "@/components/ui/state-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Surface,
  Field,
  State,
  Section,
  StatusDot,
  DataTable,
  type StatusTone,
} from "./shared";
import {
  calendarDate,
  interventionLabels,
  isUpcomingPeriod,
  number,
  periodLabel,
  planStatusLabels,
  planStatusTone,
  runningPeriodNotice,
  selectClass,
  signalLabels,
  tnaLinkClass,
  trendShort,
  upcomingPeriodNotice,
} from "./utils";
import { SERVICE_LABELS } from "../../lib/scoring";
import { TnaTabs } from "./TnaTabs";

/** "Juli–September 2026", atau satu bulan bila pembandingnya satu. */
function compareRange(
  ids: string[],
  periods: TnaPeriodOption[] | null | undefined,
) {
  const found = (periods ?? [])
    .filter((p) => ids.includes(p.id))
    .sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month));
  if (!found.length) return null;
  const first = found[0];
  const last = found[found.length - 1];
  if (first === last) return periodLabel(first.year, first.month);
  const firstText =
    first.year === last.year
      ? new Date(first.year, first.month - 1).toLocaleDateString("id-ID", {
          month: "long",
        })
      : periodLabel(first.year, first.month);
  return `${firstText}–${periodLabel(last.year, last.month)}`;
}

function needStatus(
  need: TnaNeed,
  plan: TnaPlan | undefined,
): { tone: StatusTone; text: string } {
  if (need.outcome !== "training")
    return { tone: "neutral", text: "Dieskalasi" };
  if (!plan) return { tone: "warn", text: "Perlu rencana" };
  return {
    tone: planStatusTone[plan.status],
    text: planStatusLabels[plan.status],
  };
}

export default function TnaClassesPage() {
  const search = useSearch({ from: "/tna/kelas" });
  const navigate = useNavigate();
  const periods = useApi<TnaPeriodOption[]>("/tna/periods", {
    reuseRecent: true,
  });
  const period =
    search.period || periods.data?.find((p) => p.is_default)?.id || "";
  const query = new URLSearchParams({
    service_type: search.service,
    period_id: period,
    compare_count: String(search.compare),
    scope: search.all ? "all" : "candidates",
  });
  const parameters = useApi<TnaParametersResponse>(
    period ? `/tna/parameters?${query}` : null,
    { reuseRecent: true },
  );
  const needs = useApi<{ items: TnaNeed[] }>(
    `/tna/needs?service_type=${search.service}`,
    { reuseRecent: true },
  );
  const plans = useApi<{ items: TnaPlan[] }>("/tna/plans", {
    reuseRecent: true,
  });
  const duePlans = useApi<{ items: TnaPlan[] }>("/tna/plans?due=1", {
    reuseRecent: true,
  });
  const update = (next: Partial<typeof search>) =>
    navigate({
      to: "/tna/kelas",
      search: { ...search, period, ...next },
      replace: true,
    });
  const selectedPeriod = periods.data?.find((p) => p.id === period);
  const data = parameters.data;
  const audited = data?.items.find((m) => m.auditStatus !== "no_audit");
  const range = data
    ? compareRange(data.compare_period_ids, periods.data)
    : null;
  const periodName = (id: string) => {
    const p = periods.data?.find((item) => item.id === id);
    return p ? periodLabel(p.year, p.month) : null;
  };
  // Daftar rencana terbaru lebih dulu; simpan rencana terbaru tiap kebutuhan.
  const planByNeed = new Map<string, TnaPlan>();
  for (const plan of plans.data?.items ?? [])
    if (!planByNeed.has(plan.need_id)) planByNeed.set(plan.need_id, plan);
  const historyReady =
    !needs.loading && !needs.error && !plans.loading && !plans.error;
  return (
    <Surface
      title="Kebutuhan pelatihan"
      description="Parameter QA yang perlu ditindaklanjuti, divalidasi, lalu dibuatkan rencana pelatihan."
    >
      <TnaTabs current="kebutuhan" />
      <section aria-label="Filter parameter" className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Layanan">
            <select
              className={selectClass}
              value={search.service}
              onChange={(e) =>
                update({ service: e.target.value as ServiceType })
              }
            >
              {VALID_SERVICE_TYPES.map((s) => (
                <option key={s} value={s}>
                  {SERVICE_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Periode">
            <select
              className={selectClass}
              value={period}
              onChange={(e) => update({ period: e.target.value })}
            >
              <option value="" disabled>
                Pilih periode
              </option>
              {periods.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {periodLabel(p.year, p.month)}
                  {isUpcomingPeriod(p)
                    ? " (belum mulai)"
                    : p.status === "berjalan"
                      ? " (berjalan)"
                      : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Jumlah pembanding">
            <select
              className={selectClass}
              value={search.compare}
              onChange={(e) => update({ compare: Number(e.target.value) })}
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n} periode sebelumnya
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex min-h-[44px] w-fit items-center gap-3 text-label">
          <input
            type="checkbox"
            checked={search.all}
            onChange={(e) => update({ all: e.target.checked })}
            className="size-5 accent-foreground"
          />
          Tampilkan semua parameter
        </label>
        {selectedPeriod && (
          <p data-testid="tna-scope" className="text-label text-fg2">
            <span className="font-medium text-foreground">
              {SERVICE_LABELS[search.service]} ·{" "}
              {periodLabel(selectedPeriod.year, selectedPeriod.month)}
              {range ? ` · dibanding ${range}` : ""}
            </span>
            {audited
              ? ` · ${audited.auditedAgents} agen diaudit, ${audited.sampledSessions} sesi sampel`
              : ""}
          </p>
        )}
      </section>

      <Section id="tna-due" title="Perlu dievaluasi">
        <State
          loading={duePlans.loading}
          error={duePlans.error}
          retry={duePlans.refetch}
          skeleton={{ rows: 1, columns: 3 }}
        />
        {!duePlans.loading &&
          !duePlans.error &&
          duePlans.data?.items.length === 0 && (
            <p className="text-label text-muted-foreground">
              Tidak ada rencana yang perlu dievaluasi. Rencana aktif muncul di
              sini saat jatuh tempo menurut waktu WIB.
            </p>
          )}
        {!duePlans.loading &&
          !duePlans.error &&
          !!duePlans.data?.items.length && (
            <DataTable label="Rencana yang perlu dievaluasi">
              <tbody>
                {duePlans.data.items.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <Link
                        to="/tna/rencana/$id"
                        params={{ id: p.id }}
                        className={tnaLinkClass}
                      >
                        {p.title}
                      </Link>
                    </td>
                    <td data-label="Status">
                      {p.status === "evaluasi" ? (
                        <StatusDot tone="neutral">Sedang dievaluasi</StatusDot>
                      ) : (
                        <StatusDot tone="warn">
                          Jatuh tempo {calendarDate(p.evaluation_due_date)}{" "}
                          (WIB)
                        </StatusDot>
                      )}
                    </td>
                    <td data-label="" className="num">
                      <Link
                        to="/tna/rencana/$id"
                        params={{ id: p.id }}
                        aria-label={`${p.status === "evaluasi" ? "Lanjutkan evaluasi" : "Mulai evaluasi"} ${p.title}`}
                        className={buttonVariants({
                          variant: "outline",
                          className: "min-h-[44px]",
                        })}
                      >
                        {p.status === "evaluasi"
                          ? "Lanjutkan evaluasi"
                          : "Mulai evaluasi"}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          )}
      </Section>

      <Section
        id="tna-parameters"
        title="Parameter"
        caption={
          data && data.items.length > 0
            ? search.all
              ? `${data.items.filter((m) => m.isCandidate).length} kandidat dari ${data.items.length} parameter`
              : `${data.items.length} kandidat`
            : undefined
        }
      >
        <State
          loading={periods.loading || parameters.loading}
          error={periods.error || parameters.error}
          retry={() => {
            periods.refetch();
            parameters.refetch();
          }}
          skeleton={{ rows: 4, columns: 5 }}
        />
        {!periods.loading && !periods.error && periods.data?.length === 0 && (
          <StatePanel
            type="empty"
            title="Belum ada periode QA"
            description="Tambahkan periode dan audit di SIDAK untuk memulai analisis."
          />
        )}
        {!parameters.loading && !parameters.error && data && (
          <div className="space-y-3">
            {data.selected_period_status === "berjalan" && (
              <StatePanel
                className="text-foreground!"
                type="warning"
                {...(selectedPeriod && isUpcomingPeriod(selectedPeriod)
                  ? upcomingPeriodNotice
                  : runningPeriodNotice)}
              />
            )}
            {data.selected_audit_status === "no_audit" && (
              <StatePanel
                className="text-foreground!"
                type="warning"
                title="Belum ada audit untuk layanan dan periode ini"
                description="Tingkat dan sebaran belum dapat dihitung. Parameter berasal dari periode pembanding."
              />
            )}
            {!data.items.length && (
              <StatePanel
                type="empty"
                title="Tidak ada parameter untuk filter ini"
                description={
                  search.all
                    ? "Ganti layanan atau periode."
                    : "Belum ada kandidat. Tampilkan semua parameter, atau ganti layanan dan periode."
                }
                action={
                  search.all ? undefined : (
                    <Button
                      variant="outline"
                      className="min-h-[44px]"
                      onClick={() => update({ all: true })}
                    >
                      Tampilkan semua parameter
                    </Button>
                  )
                }
              />
            )}
            {data.items.length > 0 && (
              <>
                <DataTable label="Daftar parameter">
                  <thead>
                    <tr>
                      <th scope="col">Parameter</th>
                      <th scope="col" className="num">
                        Per 100 sesi
                      </th>
                      <th scope="col" className="num">
                        Sebaran agen
                      </th>
                      <th scope="col" className="num">
                        Temuan / sesi
                      </th>
                      <th scope="col">Dibanding pembanding</th>
                      <th scope="col">Saran</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((m) => {
                      const t = trendShort(m);
                      const noAudit = m.auditStatus === "no_audit";
                      return (
                        <tr key={m.indicatorId}>
                          <td>
                            <Link
                              to="/tna/parameter"
                              search={{
                                service: search.service,
                                period,
                                indicator: m.indicatorId,
                                compare: search.compare,
                              }}
                              className={`${tnaLinkClass} inline-flex min-h-[32px] items-center`}
                            >
                              {m.parameterName}
                            </Link>
                            <p className="text-caption text-muted-foreground">
                              {[
                                m.isCandidate ? "Kandidat" : "Bukan kandidat",
                                ...m.signals.map((s) => signalLabels[s]),
                              ].join(" · ")}
                            </p>
                          </td>
                          <td data-label="Per 100 sesi" className="num">
                            {noAudit ? "–" : number(m.ratePer100)}
                          </td>
                          <td data-label="Sebaran agen" className="num">
                            {noAudit ? (
                              "–"
                            ) : (
                              <span>
                                {number(m.spreadPct)}%
                                <span className="block text-caption text-muted-foreground">
                                  {m.affectedAgents} dari {m.auditedAgents}
                                </span>
                              </span>
                            )}
                          </td>
                          <td data-label="Temuan / sesi" className="num">
                            {noAudit
                              ? "–"
                              : `${m.findings} / ${m.sampledSessions}`}
                          </td>
                          <td data-label="Dibanding pembanding">
                            <StatusDot tone={t.tone}>{t.text}</StatusDot>
                          </td>
                          <td data-label="Saran">
                            {interventionLabels[m.suggestedIntervention]}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </DataTable>
                <p className="text-caption text-muted-foreground">
                  Tingkat dihitung per 100 sesi sampel, bukan persentase tiket.
                  {range ? ` Tren dibanding rata-rata ${range}.` : ""}
                  {data.insufficientData &&
                  data.selected_audit_status !== "no_audit"
                    ? " Data belum cukup untuk kesimpulan kuat."
                    : ""}
                </p>
              </>
            )}
          </div>
        )}
      </Section>

      <Section
        id="tna-history"
        title="Kebutuhan dan rencana terakhir"
        caption={SERVICE_LABELS[search.service]}
      >
        <State
          loading={needs.loading || plans.loading}
          error={needs.error || plans.error}
          retry={() => {
            needs.refetch();
            plans.refetch();
          }}
          skeleton={{ rows: 3, columns: 4 }}
        />
        {historyReady && needs.data?.items.length === 0 && (
          <p className="text-label text-muted-foreground">
            Belum ada kebutuhan tervalidasi untuk layanan ini. Buka parameter di
            atas untuk memvalidasi yang pertama.
          </p>
        )}
        {historyReady && !!needs.data?.items.length && (
          <DataTable label="Kebutuhan dan rencana terakhir">
            <thead>
              <tr>
                <th scope="col">Parameter</th>
                <th scope="col">Keputusan</th>
                <th scope="col">Rencana</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {needs.data.items.slice(0, 10).map((n) => {
                const plan = planByNeed.get(n.id);
                const status = needStatus(n, plan);
                const when = periodName(n.period_id);
                return (
                  <tr key={n.id}>
                    <td>
                      <Link
                        to="/tna/kebutuhan/$id"
                        params={{ id: n.id }}
                        className={`${tnaLinkClass} inline-flex min-h-[32px] items-center`}
                      >
                        {n.validation_snapshot.parameterName}
                      </Link>
                      {when && (
                        <p className="text-caption text-muted-foreground">
                          {when}
                        </p>
                      )}
                    </td>
                    <td data-label="Keputusan">
                      {n.outcome === "training"
                        ? "Pelatihan"
                        : "Eskalasi non-pelatihan"}
                    </td>
                    <td data-label="Rencana">
                      {plan ? (
                        <Link
                          to="/tna/rencana/$id"
                          params={{ id: plan.id }}
                          className={tnaLinkClass}
                        >
                          {plan.title}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">
                          {n.outcome === "training"
                            ? "Belum disusun"
                            : "Tidak dibuat"}
                        </span>
                      )}
                    </td>
                    <td data-label="Status">
                      <StatusDot tone={status.tone}>{status.text}</StatusDot>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
        )}
      </Section>
    </Surface>
  );
}
