import { useId, useState, type ReactNode } from "react";
import {
  createTnaProgramSchema,
  rootCauseClusterIds,
  updateTnaProgramSchema,
  VALID_SERVICE_TYPES,
  type CreateTnaProgram,
  type TnaCatalogProgram,
  type TnaGapType,
} from "@trainers/types";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { SERVICE_LABELS } from "../../lib/scoring";
import { ChoiceGroup, Field, StickyBar } from "./shared";
import {
  clusterLabels,
  gapTypeLabels,
  practiceModuleLabels,
  practiceModules,
} from "./utils";

export type ProgramValues = Omit<CreateTnaProgram, "code"> & { code?: string };

const issueMessages: Record<string, string> = {
  code: "Kode: huruf kecil, angka, atau tanda hubung, 3–48 karakter, diawali huruf.",
  name: "Nama: 3–120 karakter.",
  description: "Deskripsi: 10–1000 karakter.",
};

// Selections always follow the registry order, so the same choice always
// sends the same array, whether or not the trainer touched the group.
const inOrder = <T extends string>(
  options: readonly T[],
  selected: readonly T[] = [],
) => options.filter((option) => selected.includes(option));

// Checkbox group over a registry, kept in registry order.
function Choices<T extends string>({
  legend,
  hint,
  options,
  labels,
  selected,
  onChange,
  columns = 1,
}: {
  legend: string;
  hint?: string;
  columns?: 1 | 2;
  options: readonly T[];
  labels: Record<T, string>;
  selected: T[];
  onChange: (next: T[]) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="text-label font-medium text-foreground">
        {legend}
      </legend>
      {hint && <p className="text-caption text-muted-foreground">{hint}</p>}
      <div className={columns === 2 ? "grid gap-x-6 sm:grid-cols-2" : "grid"}>
        {options.map((option) => (
          <label
            key={option}
            className="flex min-h-[44px] items-center gap-3 text-label"
          >
            <input
              type="checkbox"
              className="size-5 accent-foreground"
              checked={selected.includes(option)}
              onChange={(e) =>
                onChange(
                  options.filter((o) =>
                    o === option ? e.target.checked : selected.includes(o),
                  ),
                )
              }
            />
            {labels[option]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Create (no `program`) or edit a catalog program (plans/markdown/tna-phase-5.md
 * D26, K33): code is set once and never edited; ids follow the code registries.
 */
export function ProgramForm({
  program,
  busy,
  onSave,
  onCancel,
  extra,
}: {
  program: TnaCatalogProgram | null;
  busy: boolean;
  onSave: (values: ProgramValues) => void;
  onCancel: () => void;
  /** Isi di bawah form, di atas bilah simpan (mis. kotak nonaktifkan). */
  extra?: ReactNode;
}) {
  const codeHint = useId();
  const [code, setCode] = useState("");
  const [name, setName] = useState(program?.name ?? "");
  const [description, setDescription] = useState(program?.description ?? "");
  const [gapType, setGapType] = useState<TnaGapType>(
    program?.gap_type ?? "skill",
  );
  const [clusters, setClusters] = useState(() =>
    inOrder(rootCauseClusterIds, program?.trigger_clusters),
  );
  const [services, setServices] = useState(() =>
    inOrder(VALID_SERVICE_TYPES, program?.service_types),
  );
  const [modules, setModules] = useState(() =>
    inOrder(practiceModules, program?.suggested_modules),
  );
  const [issues, setIssues] = useState<string[]>([]);
  // Hitung perubahan terhadap program tersimpan, supaya bilah simpan bisa
  // bilang apa yang belum disimpan.
  const [initial] = useState(() => ({
    name,
    description,
    gapType,
    clusters,
    services,
    modules,
  }));
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((v, i) => v === b[i]);
  const changes = [
    name !== initial.name,
    description !== initial.description,
    gapType !== initial.gapType,
    !same(clusters, initial.clusters),
    !same(services, initial.services),
    !same(modules, initial.modules),
  ].filter(Boolean).length;

  return (
    <form
      aria-label={program ? `Ubah ${program.name}` : "Program baru"}
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault();
        const fields = {
          name,
          description,
          gap_type: gapType,
          trigger_clusters: clusters,
          service_types: services,
          suggested_modules: modules,
        };
        const parsed = program
          ? updateTnaProgramSchema.safeParse({
              ...fields,
              expected_updated_at: program.updated_at,
            })
          : createTnaProgramSchema.safeParse({ code, ...fields });
        if (!parsed.success) {
          setIssues([
            ...new Set(
              parsed.error.issues.map(
                (issue) =>
                  issueMessages[String(issue.path[0])] ??
                  "Periksa kembali data program.",
              ),
            ),
          ]);
          return;
        }
        setIssues([]);
        const { expected_updated_at: _revision, ...values } =
          parsed.data as ProgramValues & { expected_updated_at?: string };
        onSave(values as ProgramValues);
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-6">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,240px)_minmax(0,1fr)]">
          {!program && (
            <Field
              label="Kode"
              help={
                <span id={codeHint}>
                  Huruf kecil, angka, dan tanda hubung. Tidak bisa diubah
                  setelah disimpan.
                </span>
              }
            >
              <Input
                className="h-[44px] font-mono"
                value={code}
                maxLength={48}
                autoComplete="off"
                aria-describedby={codeHint}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          )}
          <div className={program ? "sm:col-span-2" : undefined}>
            <Field label="Nama">
              <Input
                className="h-[44px]"
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          </div>
        </div>
        <Field
          label="Deskripsi"
          help={`${description.length.toLocaleString("id-ID")} dari 1.000 karakter`}
        >
          <Textarea
            value={description}
            maxLength={1000}
            rows={3}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <ChoiceGroup
          legend="Jenis gap"
          name="program-gap-type"
          segmented
          value={gapType}
          onChange={(value) => setGapType(value as TnaGapType)}
          options={Object.entries(gapTypeLabels).map(([value, label]) => ({
            value,
            label,
          }))}
        />
        <Choices
          legend="Klaster pemicu"
          hint="Program disarankan untuk kebutuhan dengan penyebab ini."
          options={rootCauseClusterIds}
          labels={clusterLabels}
          selected={clusters}
          onChange={setClusters}
          columns={2}
        />
        <div className="grid gap-6 sm:grid-cols-2">
          <Choices
            legend="Layanan"
            hint="Kosongkan untuk semua layanan."
            options={VALID_SERVICE_TYPES}
            labels={SERVICE_LABELS}
            selected={services}
            onChange={setServices}
          />
          <Choices
            legend="Latihan simulasi"
            hint="Menjadi target latihan bawaan saat rencana dibuat."
            options={practiceModules}
            labels={practiceModuleLabels}
            selected={modules}
            onChange={setModules}
          />
        </div>
      </fieldset>
      {issues.length > 0 && (
        <div
          role="alert"
          className="space-y-1 text-label text-destructive-text"
        >
          {issues.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
        </div>
      )}
      {extra}
      <StickyBar>
        <span className="mr-auto text-label text-muted-foreground">
          {program
            ? changes
              ? `${changes} perubahan belum disimpan`
              : "Belum ada perubahan"
            : "Program baru belum disimpan"}
        </span>
        <Button
          className="min-h-[44px]"
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={onCancel}
        >
          Batal
        </Button>
        <Button
          className="min-h-[44px]"
          type="submit"
          disabled={busy || (program !== null && changes === 0)}
        >
          {busy ? "Menyimpan…" : "Simpan program"}
        </Button>
      </StickyBar>
    </form>
  );
}
