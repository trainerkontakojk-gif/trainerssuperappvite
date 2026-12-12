import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "@tanstack/react-router";
import type {
  CreateTnaPlan,
  TnaPlanDetail,
  TnaPlanEfekSession,
  UpdateTnaDraftPlan,
} from "@trainers/types";
import { can } from "@trainers/types";
import { useAuthStore } from "../../store/authStore";
import { useApi } from "../../hooks/useApi";
import { rpcClient } from "../../lib/api/rpc-client";
import { Button } from "../../components/ui/button";
import StatePanel from "@/components/ui/state-panel";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../../components/ui/dialog";
import { Surface, State, Metrics, MutationState } from "./shared";
import {
  number,
  interventionLabels,
  planStatusLabels,
  practiceTargetsText,
  sessionDates,
  useTnaMutation,
  tnaResponse,
} from "./utils";
import { deltaClass, fmtDelta } from "./efek-report-format";
import { PracticeProgress } from "./Practice";
import { canExportTnaPlan, downloadTnaPlanHtml } from "./plan-export";
import { PlanForm } from "./PlanForm";
import { Evaluation } from "./Evaluation";
import { Textarea } from "../../components/ui/textarea";
import { Field } from "./shared";

export default function TnaPlanPage() {
  const { id } = useParams({ from: "/tna/rencana/$id" });
  const response = useApi<TnaPlanDetail>(`/tna/plans/${id}`);
  return (
    <Surface
      title={response.data?.plan.title ?? "Rencana pelatihan"}
      description="Baseline dihitung ulang dan dibekukan oleh server saat rencana diaktifkan."
    >
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
      />
      {!response.loading && !response.error && response.data && (
        <PlanContent
          key={`${id}/${response.data.plan.updated_at}/${response.data.plan.status}`}
          detail={response.data}
          reload={response.refetch}
        />
      )}
    </Surface>
  );
}
function PlanContent({
  detail: d,
  reload,
}: {
  detail: TnaPlanDetail;
  reload: () => Promise<void>;
}) {
  const mutation = useTnaMutation();
  const mutationPanel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (mutation.error)
      mutationPanel.current?.scrollIntoView({ block: "center" });
  }, [mutation.error]);
  const [confirm, setConfirm] = useState<"activate" | "cancel" | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const role = useAuthStore((state) => state.profile?.role);
  const canWriteEfek = can(role, "tna.write");
  const p = d.plan;
  const draft = p.status === "draft";
  const baseline = draft ? d.preview : p.baseline_snapshot;
  const initial: CreateTnaPlan = {
    need_id: p.need_id,
    program_id: p.program_id,
    title: p.title,
    intervention_type: p.intervention_type,
    start_date: p.start_date,
    end_date: p.end_date,
    evaluation_due_date: p.evaluation_due_date,
    target_max_rate_per_100: p.target_max_rate_per_100,
    target_max_spread_pct: p.target_max_spread_pct,
    participant_peserta_ids: d.participants.flatMap((a) =>
      a.peserta_id ? [a.peserta_id] : [],
    ),
    practice_targets: d.practice_targets ?? [],
  };
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-label">
          <p className="font-medium">Status: {planStatusLabels[p.status]}</p>
          <p>
            Program: {d.program.name}
            {d.program.source === "snapshot" && (
              <span className="text-muted-foreground">
                {" "}
                · dibekukan saat aktivasi
              </span>
            )}
          </p>
        </div>
        {canExportTnaPlan(d) && (
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px]"
            onClick={() => downloadTnaPlanHtml(d)}
          >
            Ekspor ringkasan
          </Button>
        )}
      </div>
      <div ref={mutationPanel}>
        <MutationState
          mutation={mutation}
          reload={async () => {
            mutation.reset();
            await reload();
          }}
        />
      </div>
      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold">
          {draft
            ? "Pratinjau — belum dibekukan"
            : baseline
              ? "Baseline beku"
              : "Baseline belum dibekukan"}
        </h2>
        {baseline ? (
          <>
            <Metrics metrics={baseline} />
            <p className="text-label text-muted-foreground">
              Dihitung pada{" "}
              {new Date(baseline.computed_at).toLocaleString("id-ID")}.{" "}
              {draft
                ? "Angka dapat berubah sebelum aktivasi."
                : "Angka tidak berubah setelah aktivasi."}
            </p>
            {baseline.insufficientData && (
              <p className="text-label text-muted-foreground">
                Data belum cukup untuk kesimpulan kuat.
              </p>
            )}
            {(baseline.validation_drift.findings !== 0 ||
              baseline.validation_drift.auditedAgents !== 0) && (
              <p role="status" className="text-label">
                Data QA berubah sejak validasi.
              </p>
            )}
          </>
        ) : (
          <p className="text-label text-muted-foreground">
            Rencana dibatalkan sebelum aktivasi; baseline belum dibekukan.
          </p>
        )}
      </section>
      <section className="space-y-4">
        <h2 className="font-heading text-xl font-bold">
          {draft ? "Edit rencana" : "Rencana dan peserta terkunci"}
        </h2>
        {draft ? (
          <PlanForm
            initial={initial}
            programs={[]}
            participants={d.participants.flatMap((a) =>
              a.peserta_id
                ? [{ id: a.peserta_id, name: a.peserta_name_snapshot }]
                : [],
            )}
            busy={mutation.busy}
            disabled={mutation.conflict}
            editing
            onSave={(values) =>
              mutation.run(async () => {
                const {
                  need_id: _need,
                  program_id: _program,
                  ...fields
                } = values;
                await tnaResponse(
                  rpcClient.v1.tna.plans[":id"].$patch(
                    { param: { id: p.id } },
                    {
                      init: {
                        body: JSON.stringify({
                          ...fields,
                          expected_updated_at: p.updated_at,
                        } satisfies UpdateTnaDraftPlan),
                      },
                    },
                  ),
                );
                await reload();
              })
            }
          />
        ) : (
          <dl className="grid gap-4 text-label sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Intervensi</dt>
              <dd>{interventionLabels[p.intervention_type]}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Jadwal</dt>
              <dd>
                {p.start_date} – {p.end_date}; evaluasi {p.evaluation_due_date}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Target tingkat maksimal</dt>
              <dd>{number(p.target_max_rate_per_100)} per 100 sesi sampel</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Target sebaran maksimal</dt>
              <dd>{number(p.target_max_spread_pct)}%</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Target latihan simulasi</dt>
              <dd>{practiceTargetsText(d.practice_targets ?? [])}</dd>
            </div>
          </dl>
        )}
        <h3 className="font-semibold">
          {draft ? "Pratinjau temuan per peserta" : "Peserta saat aktivasi"}
        </h3>
        {d.participants.map((a) => {
          const findings = draft
            ? (d.participant_preview?.find((b) => b.peserta_id === a.peserta_id)
                ?.baseline_findings ?? null)
            : a.baseline_findings;
          return (
            <p key={a.id} className="text-label">
              {a.peserta_name_snapshot} · {a.team_snapshot ?? "Tanpa tim"} ·{" "}
              {findings === null
                ? "Temuan belum tersedia"
                : `${findings} temuan`}
              {!a.peserta_id && " · Profil peserta sudah tidak tersedia"}
            </p>
          );
        })}
      </section>
      <section className="space-y-3">
        <h2 className="font-heading text-xl font-bold">Ringkasan TNA</h2>
        <p className="max-w-[70ch] whitespace-pre-wrap break-words text-label leading-relaxed text-muted-foreground">
          {d.narrative}
        </p>
      </section>
      {d.practice && (d.practice_targets?.length ?? 0) > 0 && (
        <PracticeProgress
          practice={d.practice}
          targets={d.practice_targets!}
          participants={d.participants}
          retry={reload}
        />
      )}
      {(p.status === "aktif" ||
        p.status === "evaluasi" ||
        p.status === "selesai") && (
        <LinkedEfekSessions
          detail={d}
          planActive={p.status === "aktif"}
          canWrite={canWriteEfek}
          retry={reload}
        />
      )}
      <Evaluation detail={d} mutation={mutation} reload={reload} />
      {p.cancel_reason && (
        <p className="max-w-[70ch] whitespace-pre-wrap text-label">
          Alasan pembatalan: {p.cancel_reason}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {draft && (
          <Button
            className="min-h-[44px]"
            disabled={mutation.busy || mutation.conflict}
            onClick={() => setConfirm("activate")}
          >
            Aktifkan
          </Button>
        )}
        {(draft || p.status === "aktif" || p.status === "evaluasi") && (
          <Button
            className="min-h-[44px]"
            variant="outline"
            disabled={mutation.busy || mutation.conflict}
            onClick={() => setConfirm("cancel")}
          >
            Batalkan
          </Button>
        )}
      </div>
      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !mutation.busy) setConfirm(null);
        }}
      >
        <DialogContent showCloseButton={false}>
          <DialogTitle>
            {confirm === "activate" ? "Aktifkan rencana?" : "Batalkan rencana?"}
          </DialogTitle>
          <DialogDescription>
            {confirm === "activate"
              ? "Baseline dan peserta akan dibekukan berdasarkan data QA terbaru. Pastikan perubahan draft sudah disimpan."
              : "Rencana tidak dapat dilanjutkan setelah dibatalkan. Baseline yang sudah beku tetap tersimpan."}
          </DialogDescription>
          {confirm === "cancel" && !draft && (
            <Field label="Alasan pembatalan">
              <Textarea
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
                minLength={10}
                maxLength={1000}
                required
                disabled={mutation.busy}
                aria-describedby="cancel-help"
              />
              <p id="cancel-help" className="text-label text-muted-foreground">
                Wajib 10–1.000 karakter.
              </p>
            </Field>
          )}
          <DialogFooter>
            <Button
              className="min-h-[44px]"
              variant="outline"
              disabled={mutation.busy}
              onClick={() => setConfirm(null)}
            >
              Kembali
            </Button>
            <Button
              className="min-h-[44px]"
              disabled={
                mutation.busy ||
                mutation.conflict ||
                (confirm === "cancel" &&
                  !draft &&
                  cancelReason.trim().length < 10)
              }
              onClick={() => {
                const action = confirm;
                if (!action) return;
                mutation.run(
                  async () => {
                    try {
                      await tnaResponse(
                        rpcClient.v1.tna.plans[":id"][action].$post(
                          { param: { id: p.id } },
                          {
                            init: {
                              body: JSON.stringify({
                                expected_updated_at: p.updated_at,
                                ...(action === "cancel" && !draft
                                  ? { cancel_reason: cancelReason.trim() }
                                  : {}),
                              }),
                            },
                          },
                        ),
                      );
                      await reload();
                    } finally {
                      setConfirm(null);
                    }
                  },
                  action === "activate"
                    ? "Rencana diaktifkan"
                    : "Rencana dibatalkan",
                );
              }}
            >
              {mutation.busy
                ? "Memproses…"
                : confirm === "activate"
                  ? "Ya, aktifkan"
                  : "Ya, batalkan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const efekStatusLabels: Record<TnaPlanEfekSession["status"], string> = {
  terukur: "Terukur",
  sebagian: "Sebagian",
  menunggu: "Menunggu",
};

/** Informational only; the TNA verdict never reads these numbers. */
function LinkedEfekSessions({
  detail: d,
  planActive,
  canWrite,
  retry,
}: {
  detail: TnaPlanDetail;
  planActive: boolean;
  canWrite: boolean;
  retry: () => unknown;
}) {
  const createLink = planActive && canWrite && (
    <Link
      to="/tna/efek/sesi/baru"
      search={{ plan: d.plan.id }}
      className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-foreground bg-foreground px-4 text-label font-medium text-background"
    >
      Catat sesi pelatihan
    </Link>
  );
  return (
    <section className="space-y-3" aria-label="Sesi kelas EFEK">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-xl font-bold">Sesi kelas (EFEK)</h2>
        {createLink}
      </div>
      {d.efek.state === "unavailable" ? (
        <StatePanel
          type="error"
          title="Data sesi kelas belum bisa dimuat."
          description="Rencana tetap dapat dibaca. Coba lagi untuk memuat sesi kelas."
          action={
            <Button variant="outline" onClick={() => retry()}>
              Coba lagi
            </Button>
          }
        />
      ) : d.efek.sessions.length === 0 ? (
        <p className="text-label text-muted-foreground">
          Belum ada sesi kelas tertaut.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {d.efek.sessions.map((s) => (
            <li
              key={s.id}
              className="flex flex-col gap-1 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
            >
              <div className="min-w-0 space-y-1">
                <Link
                  to="/tna/efek/program/$code"
                  params={{ code: s.program_code }}
                  search={{ session: s.id }}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {s.title}
                </Link>
                <p className="text-label text-muted-foreground">
                  {s.program_code.toUpperCase()} · {sessionDates(s)} ·{" "}
                  {s.roster_overlap} dari {d.participants.length} peserta rencana
                  ikut sesi ini
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-label">
                <span>{efekStatusLabels[s.status]}</span>
                <span
                  className={`font-semibold tabular-nums ${deltaClass(s.mean_delta)}`}
                >
                  Δ {fmtDelta(s.mean_delta)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-label text-muted-foreground">
        Δ EFEK informatif, tidak memengaruhi verdict.
      </p>
    </section>
  );
}
