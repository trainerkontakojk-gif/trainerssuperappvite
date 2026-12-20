import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import type {
  TnaCatalogProgram,
  TnaProgramCoverage,
  UpdateTnaProgram,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { rpcClient } from "../../lib/api/rpc-client";
import { unwrapResponse } from "../../lib/api/unwrap-response";
import { SERVICE_LABELS } from "../../lib/scoring";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "../../components/ui/dialog";
import {
  DataTable,
  MutationState,
  Section,
  State,
  StatusDot,
  Surface,
} from "./shared";
import { ProgramForm, type ProgramValues } from "./ProgramForm";
import { TnaTabs } from "./TnaTabs";
import {
  clusterLabels,
  gapTypeLabels,
  practiceModuleLabels,
  tnaResponse,
  useTnaMutation,
} from "./utils";

const STALE = "Program sudah berubah, muat ulang";
const listOr = (items: string[], empty: string) =>
  items.length ? items.join(", ") : empty;
const usedBy = (count: number) => `${count.toLocaleString("id-ID")} rencana`;

// TNA phase 5 catalog (docs/archive/plans/tna-phase-5.md D26, K33, K36, P-2).
// Programs are never deleted: deactivating hides them from suggestions and
// new plans while plans that already use them keep running. The list is a
// table; adding or changing a program opens its own workspace (?ubah=).
export default function TnaCatalog() {
  const search = useSearch({ from: "/tna/katalog" });
  const navigate = useNavigate({ from: "/tna/katalog" });
  const programs = useApi<TnaCatalogProgram[]>(
    "/tna/programs?include_inactive=1",
    { reuseRecent: true },
  );
  const coverage = useApi<TnaProgramCoverage>("/tna/programs/coverage", {
    reuseRecent: true,
  });
  const mutation = useTnaMutation();
  const [confirming, setConfirming] = useState(false);
  const reload = () => Promise.all([programs.refetch(), coverage.refetch()]);
  const sorted = [...(programs.data ?? [])].sort(
    (a, b) =>
      Number(b.is_active) - Number(a.is_active) ||
      a.name.localeCompare(b.name, "id"),
  );
  const active = sorted.filter((p) => p.is_active);
  const inactive = sorted.filter((p) => !p.is_active);

  const openEditor = (ubah?: string) => {
    mutation.reset();
    setConfirming(false);
    void navigate({ search: ubah ? { ubah } : {} });
  };

  const save = (program: TnaCatalogProgram | null, values: ProgramValues) =>
    mutation.run(
      async () => {
        if (program) {
          const { code: _code, ...fields } = values;
          await tnaResponse(
            rpcClient.v1.tna.programs[":id"].$patch(
              { param: { id: program.id } },
              {
                init: {
                  body: JSON.stringify({
                    ...fields,
                    expected_updated_at: program.updated_at,
                  } satisfies UpdateTnaProgram),
                },
              },
            ),
            STALE,
          );
        } else {
          // Create has no revision: a 409 here is a duplicate code to fix in
          // the form, not a stale page.
          await unwrapResponse(
            await rpcClient.v1.tna.programs.$post({
              json: values as Required<ProgramValues>,
            }),
          );
        }
        void navigate({ search: {} });
        await reload();
      },
      program ? "Program disimpan" : "Program ditambahkan",
    );

  const setActive = (program: TnaCatalogProgram, isActive: boolean) =>
    mutation.run(
      async () => {
        try {
          await tnaResponse(
            rpcClient.v1.tna.programs[":id"].active.$post(
              { param: { id: program.id } },
              {
                init: {
                  body: JSON.stringify({
                    active: isActive,
                    expected_updated_at: program.updated_at,
                  }),
                },
              },
            ),
            STALE,
          );
        } finally {
          setConfirming(false);
        }
        void navigate({ search: {} });
        await reload();
      },
      isActive ? "Program diaktifkan" : "Program dinonaktifkan",
    );

  const mutationState = (
    <MutationState
      mutation={mutation}
      reload={async () => {
        mutation.reset();
        setConfirming(false);
        await reload();
      }}
    />
  );

  if (search.ubah) {
    const isNew = search.ubah === "baru";
    const program = isNew
      ? null
      : (programs.data?.find((p) => p.id === search.ubah) ?? null);
    const location = [
      { label: "TNA", link: { to: "/tna" } },
      { label: "Katalog program", link: { to: "/tna/katalog" } },
      { label: isNew ? "Program baru" : `Ubah ${program?.code ?? "program"}` },
    ];
    if (!isNew && !program) {
      return (
        <Surface title="Ubah program" location={location}>
          <State
            loading={programs.loading}
            error={programs.error}
            retry={programs.refetch}
          />
          {programs.data && (
            <p className="text-body text-fg2">
              Program ini tidak ada di katalog.{" "}
              <Link to="/tna/katalog" className="underline underline-offset-4">
                Kembali ke katalog program
              </Link>
            </p>
          )}
        </Surface>
      );
    }
    return (
      <Surface
        title={program ? `Ubah ${program.name}` : "Tambah program"}
        location={location}
        meta={
          program
            ? `${program.code} · ${program.is_active ? "Aktif" : "Nonaktif"} · dipakai ${usedBy(program.plan_count)}`
            : undefined
        }
        description={
          program
            ? "Perubahan berlaku untuk saran dan rencana baru. Rencana yang sudah aktif tetap memakai salinan program saat diaktifkan."
            : "Program baru langsung aktif dan muncul di saran untuk klaster pemicunya."
        }
      >
        {mutationState}
        <ProgramForm
          key={program?.id ?? "baru"}
          program={program}
          busy={mutation.busy}
          onSave={(values) => save(program, values)}
          onCancel={() => openEditor()}
          extra={
            program && (
              <section
                aria-label="Status program"
                className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-border p-4"
              >
                <div className="min-w-0 max-w-[60ch] space-y-1">
                  <h2 className="text-h3 font-semibold">
                    {program.is_active
                      ? "Nonaktifkan program"
                      : "Aktifkan program"}
                  </h2>
                  <p className="text-label text-muted-foreground">
                    {program.is_active
                      ? `Tidak muncul lagi di saran dan rencana baru. ${usedBy(program.plan_count)} yang memakainya tetap berjalan.`
                      : "Program kembali muncul di saran dan bisa dipilih untuk rencana baru."}
                  </p>
                </div>
                <Button
                  type="button"
                  variant={program.is_active ? "destructive" : "outline"}
                  className="min-h-[44px]"
                  disabled={mutation.busy}
                  onClick={() => {
                    mutation.reset();
                    if (program.is_active) setConfirming(true);
                    else setActive(program, true);
                  }}
                >
                  {program.is_active ? "Nonaktifkan" : "Aktifkan"}
                </Button>
              </section>
            )
          }
        />
        {program && (
          <Dialog
            open={confirming}
            onOpenChange={(open) => {
              if (!open && !mutation.busy) setConfirming(false);
            }}
          >
            <DialogContent showCloseButton={false}>
              <DialogTitle>Nonaktifkan {program.name}?</DialogTitle>
              <DialogDescription>
                Dipakai {usedBy(program.plan_count)}. Rencana itu tetap berjalan
                dengan program ini; program tidak lagi muncul di saran dan
                rencana baru.
              </DialogDescription>
              <DialogFooter>
                <Button
                  className="min-h-[44px]"
                  variant="outline"
                  disabled={mutation.busy}
                  onClick={() => setConfirming(false)}
                >
                  Kembali
                </Button>
                <Button
                  className="min-h-[44px]"
                  disabled={mutation.busy}
                  onClick={() => setActive(program, false)}
                >
                  {mutation.busy ? "Memproses…" : "Nonaktifkan"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </Surface>
    );
  }

  return (
    <Surface
      title="Katalog program"
      description="Program yang disarankan saat menyusun rencana. Program tidak dihapus; nonaktifkan yang tidak dipakai lagi."
      actions={
        <Button
          className="min-h-[44px]"
          disabled={mutation.busy}
          onClick={() => openEditor("baru")}
        >
          Tambah program
        </Button>
      }
    >
      <TnaTabs current="katalog" />
      {mutationState}
      <section aria-label="Klaster tanpa program" className="space-y-2">
        <State
          loading={coverage.loading}
          error={coverage.error}
          retry={coverage.refetch}
          skeleton={{ rows: 1, columns: 2 }}
        />
        {coverage.data &&
          (coverage.data.uncovered_clusters.length ? (
            <div className="space-y-1 text-label">
              <StatusDot tone="warn">
                {coverage.data.uncovered_clusters.length} klaster penyebab belum
                punya program aktif. Kebutuhan dengan penyebab ini belum
                mendapat saran program.
              </StatusDot>
              <ul className="flex flex-wrap gap-x-1 pl-4 font-medium">
                {coverage.data.uncovered_clusters.map((cluster, index, all) => (
                  <li key={cluster}>
                    {clusterLabels[cluster]}
                    {index < all.length - 1 ? "," : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <StatusDot tone="good">
              Setiap klaster penyebab sudah dipicu minimal satu program aktif.
            </StatusDot>
          ))}
      </section>

      <Section
        id="tna-programs-heading"
        title="Program"
        caption={
          programs.data
            ? `${active.length} aktif, ${inactive.length} nonaktif`
            : undefined
        }
      >
        <State
          loading={programs.loading && !programs.data}
          error={programs.error}
          retry={programs.refetch}
          skeleton={{ rows: 4, columns: 6 }}
        />
        {programs.data && (
          <DataTable label="Daftar program">
            <thead>
              <tr>
                <th scope="col">Program</th>
                <th scope="col">Jenis gap</th>
                <th scope="col">Klaster pemicu</th>
                <th scope="col">Layanan</th>
                <th scope="col">Latihan</th>
                <th scope="col" className="num">
                  Dipakai
                </th>
                <th scope="col">
                  <span className="sr-only">Tindakan</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {active.map((p) => (
                <ProgramRow
                  key={p.id}
                  program={p}
                  busy={mutation.busy}
                  onEdit={() => openEditor(p.id)}
                />
              ))}
              {inactive.length > 0 && (
                <tr data-group-label>
                  <td
                    colSpan={7}
                    data-label=""
                    className="pt-6 text-label font-medium text-muted-foreground"
                  >
                    Nonaktif ({inactive.length})
                  </td>
                </tr>
              )}
              {inactive.map((p) => (
                <ProgramRow
                  key={p.id}
                  program={p}
                  busy={mutation.busy}
                  onEdit={() => openEditor(p.id)}
                  onActivate={() => {
                    mutation.reset();
                    setActive(p, true);
                  }}
                />
              ))}
            </tbody>
          </DataTable>
        )}
      </Section>
    </Surface>
  );
}

function ProgramRow({
  program: p,
  busy,
  onEdit,
  onActivate,
}: {
  program: TnaCatalogProgram;
  busy: boolean;
  onEdit: () => void;
  onActivate?: () => void;
}) {
  const quiet = p.is_active ? undefined : "text-fg2";
  return (
    <tr data-program={p.code}>
      <td data-label="">
        <span className={`font-medium ${quiet ?? "text-foreground"}`}>
          {p.name}
        </span>
        <span className="block font-mono text-caption text-muted-foreground">
          {p.code}
        </span>
      </td>
      <td data-label="Jenis gap" className={quiet}>
        {gapTypeLabels[p.gap_type]}
      </td>
      <td
        data-label="Klaster pemicu"
        className={`max-w-[240px] text-label ${quiet ?? ""}`}
      >
        {listOr(
          p.trigger_clusters.map((c) => clusterLabels[c]),
          "Tidak ada",
        )}
      </td>
      <td data-label="Layanan" className={`text-label ${quiet ?? ""}`}>
        {listOr(
          p.service_types.map((s) => SERVICE_LABELS[s]),
          "Semua layanan",
        )}
      </td>
      <td data-label="Latihan" className={`text-label ${quiet ?? ""}`}>
        {listOr(
          p.suggested_modules.map((m) => practiceModuleLabels[m]),
          "Tanpa latihan",
        )}
      </td>
      <td data-label="Dipakai" className="num">
        {usedBy(p.plan_count)}
      </td>
      <td data-label="">
        <div className="flex flex-wrap justify-end gap-1">
          {onActivate && (
            <Button
              variant="outline"
              className="min-h-[44px]"
              aria-label={`Aktifkan ${p.name}`}
              disabled={busy}
              onClick={onActivate}
            >
              Aktifkan
            </Button>
          )}
          <Button
            variant="ghost"
            className="min-h-[44px]"
            aria-label={`Ubah ${p.name}`}
            disabled={busy}
            onClick={onEdit}
          >
            Ubah
          </Button>
        </div>
      </td>
    </tr>
  );
}
