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
import { Button, buttonVariants } from "../../components/ui/button";
import StatePanel from "@/components/ui/state-panel";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "../../components/ui/dialog";
import {
  DataTable,
  MutationState,
  Section,
  State,
  StatusDot,
  Surface,
} from "./shared";
import { PersonPhoto } from "@/components/ui/person-photo";
import { cn } from "@/lib/utils";
import {
  calendarDate,
  number,
  interventionLabels,
  planStatusLabels,
  planStatusTone,
  practiceTargetsText,
  sessionDates,
  useTnaMutation,
  tnaResponse,
  wibDate,
} from "./utils";
import { deltaClass, fmtDelta } from "./efek-report-format";
import { PracticeProgress } from "./Practice";
import { canExportTnaPlan, downloadTnaPlanHtml } from "./plan-export";
import { PlanForm } from "./PlanForm";
import { Evaluation } from "./Evaluation";
import { Textarea } from "../../components/ui/textarea";
import { Field } from "./shared";

const NOT_YET = "Belum";

function planStatusLine(p: TnaPlanDetail["plan"]) {
  switch (p.status) {
    case "draft":
      return "angka awal masih bisa berubah sampai diaktifkan";
    case "aktif":
      return `evaluasi jatuh tempo ${calendarDate(p.evaluation_due_date)}`;
    case "evaluasi":
      return p.evaluation_started_at
        ? `dimulai ${wibDate(p.evaluation_started_at)}`
        : "sedang dievaluasi";
    case "selesai":
      return p.completed_at ? wibDate(p.completed_at) : "";
    case "dibatalkan":
      return p.cancelled_at ? `dibatalkan ${wibDate(p.cancelled_at)}` : "";
  }
}

type PlanStep = "draft" | "aktif" | "evaluasi" | "selesai";

/** Draf → Aktif → Evaluasi → Selesai, dengan tanggal tiap langkah. */
function PlanTimeline({ plan: p }: { plan: TnaPlanDetail["plan"] }) {
  const reached = (k: PlanStep) =>
    k === "draft"
      ? true
      : k === "aktif"
        ? Boolean(p.activated_at)
        : k === "evaluasi"
          ? Boolean(p.evaluation_started_at)
          : Boolean(p.completed_at);
  const steps: { key: PlanStep; label: string; date: string }[] = [
    { key: "draft", label: "Draf", date: `Dibuat ${wibDate(p.created_at)}` },
    {
      key: "aktif",
      label: "Aktif",
      date: p.activated_at ? wibDate(p.activated_at) : NOT_YET,
    },
    {
      key: "evaluasi",
      label: "Evaluasi",
      date: p.evaluation_started_at
        ? wibDate(p.evaluation_started_at)
        : `Jatuh tempo ${calendarDate(p.evaluation_due_date)}`,
    },
    {
      key: "selesai",
      label: "Selesai",
      date: p.completed_at ? wibDate(p.completed_at) : NOT_YET,
    },
  ];
  return (
    <ol
      aria-label="Tahap rencana"
      className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-border py-4 sm:grid-cols-4"
    >
      {steps.map((step) => {
        const current = p.status === step.key;
        const done = reached(step.key) && !current;
        return (
          <li
            key={step.key}
            aria-current={current ? "step" : undefined}
            className="flex min-w-0 items-start gap-2"
          >
            <span
              aria-hidden="true"
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full border",
                current
                  ? "border-foreground bg-foreground"
                  : done
                    ? "border-fg2 bg-fg2"
                    : "border-fg3",
              )}
            />
            <span className="min-w-0">
              <span
                className={cn(
                  "block text-label",
                  current ? "font-semibold text-foreground" : "text-fg2",
                )}
              >
                {step.label}
                {done && <span className="sr-only"> (sudah)</span>}
              </span>
              <span className="block text-caption text-muted-foreground">
                {step.date}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export default function TnaPlanPage() {
  const { id } = useParams({ from: "/tna/rencana/$id" });
  const response = useApi<TnaPlanDetail>(`/tna/plans/${id}`);
  const d = response.data;
  return (
    <Surface
      location={[
        { label: "TNA", link: { to: "/tna" } },
        { label: "Rencana" },
        { label: d?.plan.title ?? "Rencana pelatihan" },
      ]}
      title={d?.plan.title ?? "Rencana pelatihan"}
      meta={
        d
          ? [
              d.program.name,
              interventionLabels[d.plan.intervention_type],
              sessionDates(d.plan),
              `${d.participants.length} peserta`,
            ].join(" · ")
          : undefined
      }
    >
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 4, columns: 4 }}
      />
      {!response.loading && !response.error && d && (
        <PlanContent
          key={`${id}/${d.plan.updated_at}/${d.plan.status}`}
          detail={d}
          reload={response.refetch}
        />
      )}
    </Surface>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      className="min-h-[44px]"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          setCopied(false);
        }
      }}
    >
      <span aria-live="polite">{copied ? "Tersalin" : "Salin"}</span>
    </Button>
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
  const statusLine = planStatusLine(p);
  const lock = mutation.busy || mutation.conflict;
  return (
    <div className="space-y-10">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-label text-muted-foreground">
            <span data-testid="tna-plan-status">
              <StatusDot tone={planStatusTone[p.status]}>
                {planStatusLabels[p.status]}
              </StatusDot>
            </span>
            {statusLine && ` · ${statusLine}`}
          </p>
          <div className="flex flex-wrap gap-2">
            {(draft || p.status === "aktif" || p.status === "evaluasi") && (
              <Button
                className="min-h-[44px]"
                variant={draft ? "outline" : "ghost"}
                disabled={lock}
                onClick={() => setConfirm("cancel")}
              >
                Batalkan
              </Button>
            )}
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
            {draft && (
              <Button
                className="min-h-[44px]"
                disabled={lock}
                onClick={() => setConfirm("activate")}
              >
                Aktifkan
              </Button>
            )}
          </div>
        </div>
        {p.status !== "dibatalkan" && <PlanTimeline plan={p} />}
        {d.program.source === "snapshot" && (
          <p className="text-caption text-muted-foreground">
            Isi program dibekukan saat rencana diaktifkan.
          </p>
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
      {p.cancel_reason && (
        <p className="max-w-[70ch] whitespace-pre-wrap text-label">
          Alasan pembatalan: {p.cancel_reason}
        </p>
      )}

      <Section
        id="tna-plan-target"
        title="Target"
        caption={
          draft
            ? "Angka awal masih pratinjau dan dihitung ulang saat rencana diaktifkan"
            : baseline
              ? `Angka awal dibekukan ${wibDate(baseline.computed_at)}`
              : undefined
        }
      >
        {baseline ? (
          <>
            <DataTable label="Target rencana">
              <thead>
                <tr>
                  <th scope="col">Ukuran</th>
                  <th scope="col" className="num">
                    Angka awal
                  </th>
                  <th scope="col" className="num">
                    Target
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Tingkat per 100 sesi</td>
                  <td data-label="Angka awal" className="num">
                    {baseline.auditStatus === "no_audit"
                      ? "Belum diaudit"
                      : number(baseline.ratePer100)}
                  </td>
                  <td data-label="Target" className="num">
                    ≤ {number(p.target_max_rate_per_100)}
                  </td>
                </tr>
                <tr>
                  <td>Sebaran agen</td>
                  <td data-label="Angka awal" className="num">
                    {baseline.auditStatus === "no_audit"
                      ? "Belum diaudit"
                      : `${number(baseline.spreadPct)}% (${baseline.affectedAgents} dari ${baseline.auditedAgents})`}
                  </td>
                  <td data-label="Target" className="num">
                    ≤ {number(p.target_max_spread_pct)}%
                  </td>
                </tr>
                <tr>
                  <td>Latihan simulasi</td>
                  <td data-label="Angka awal" className="num">
                    –
                  </td>
                  <td data-label="Target" className="num">
                    {practiceTargetsText(d.practice_targets ?? [])}
                  </td>
                </tr>
              </tbody>
            </DataTable>
            {(baseline.insufficientData ||
              baseline.validation_drift.findings !== 0 ||
              baseline.validation_drift.auditedAgents !== 0) && (
              <p role="status" className="text-label">
                {[
                  baseline.validation_drift.findings !== 0 ||
                  baseline.validation_drift.auditedAgents !== 0
                    ? "Data QA berubah sejak validasi."
                    : null,
                  baseline.insufficientData
                    ? "Data belum cukup untuk kesimpulan kuat."
                    : null,
                ]
                  .filter(Boolean)
                  .join(" ")}
              </p>
            )}
          </>
        ) : (
          <p className="text-label text-muted-foreground">
            Rencana dibatalkan sebelum diaktifkan, jadi angka awal tidak
            dibekukan.
          </p>
        )}
      </Section>

      {draft ? (
        <Section
          id="tna-plan-edit"
          title="Ubah draf"
          caption="Program tidak bisa diganti. Peserta dan target dikunci saat rencana diaktifkan."
        >
          <PlanForm
            initial={initial}
            programs={[]}
            participants={d.participants.flatMap((a) =>
              a.peserta_id
                ? [
                    {
                      id: a.peserta_id,
                      name: a.peserta_name_snapshot,
                      team: a.team_snapshot,
                      findings:
                        d.participant_preview?.find(
                          (b) => b.peserta_id === a.peserta_id,
                        )?.baseline_findings ?? undefined,
                    },
                  ]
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
        </Section>
      ) : (
        <Section
          id="tna-plan-participants"
          title="Peserta"
          caption={`${d.participants.length} peserta, dikunci saat rencana diaktifkan`}
        >
          <DataTable label="Peserta rencana">
            <thead>
              <tr>
                <th scope="col">Peserta</th>
                <th scope="col" className="num">
                  Temuan awal
                </th>
              </tr>
            </thead>
            <tbody>
              {d.participants.map((a) => (
                <tr key={a.id}>
                  <td>
                    <div className="flex items-center gap-3">
                      <PersonPhoto
                        name={a.peserta_name_snapshot}
                        src={null}
                        frame={null}
                        personId={a.peserta_id ?? a.id}
                        size="md"
                        alt=""
                      />
                      <div className="min-w-0">
                        <p className="font-medium">{a.peserta_name_snapshot}</p>
                        <p className="text-caption text-muted-foreground">
                          {a.team_snapshot ?? "Tanpa tim"}
                          {!a.peserta_id &&
                            " · profil peserta sudah tidak tersedia"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td data-label="Temuan awal" className="num">
                    {a.baseline_findings === null
                      ? "Belum tersedia"
                      : a.baseline_findings}
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        </Section>
      )}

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
      <Section
        id="tna-plan-summary"
        title="Ringkasan TNA"
        actions={<CopyButton text={d.narrative} />}
      >
        <p className="max-w-[70ch] whitespace-pre-wrap break-words text-label leading-relaxed text-fg2">
          {d.narrative}
        </p>
      </Section>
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
              ? "Angka awal dan peserta akan dibekukan berdasarkan data QA terbaru. Simpan dulu perubahan draf sebelum mengaktifkan."
              : "Rencana tidak dapat dilanjutkan setelah dibatalkan. Angka awal yang sudah dibekukan tetap tersimpan."}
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
      className={buttonVariants({ className: "min-h-[44px]" })}
    >
      Catat sesi pelatihan
    </Link>
  );
  return (
    <section className="space-y-3" aria-label="Sesi kelas EFEK">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-heading text-h3 font-semibold">
          Sesi kelas (EFEK)
        </h2>
        {createLink}
      </div>
      {d.efek.state === "unavailable" ? (
        <StatePanel
          type="error"
          title="Data sesi kelas belum bisa dimuat."
          description="Rencana tetap dapat dibaca. Coba lagi untuk memuat sesi kelas."
          action={
            <Button
              variant="outline"
              className="min-h-[44px]"
              onClick={() => retry()}
            >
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
                  {s.roster_overlap} dari {d.participants.length} peserta
                  rencana ikut sesi ini
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4 text-label">
                <span>{efekStatusLabels[s.status]}</span>
                <span
                  className={`font-semibold tabular-nums ${deltaClass(s.mean_delta)}`}
                >
                  Perubahan {fmtDelta(s.mean_delta)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-label text-muted-foreground">
        Perubahan skor EFEK hanya informasi, tidak memengaruhi hasil evaluasi
        rencana.
      </p>
    </section>
  );
}
