import { useState, type ReactNode } from "react";
import {
  createTnaPlanSchema,
  type CreateTnaPlan,
  type PhotoFrameValue,
  type TnaPracticeModule,
  type TnaPracticeTarget,
  type TnaProgram,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import type { SimulationSubjectOption } from "../../lib/api/rpc-client";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { PersonPhoto } from "@/components/ui/person-photo";
import { ChoiceGroup, DataTable, Field, State, StickyBar } from "./shared";
import {
  interventionLabels,
  number,
  practiceModuleLabels,
  practiceModules,
  telefunPracticeNote,
} from "./utils";

type PracticeState = Record<
  TnaPracticeModule,
  { on: boolean; sessions: string }
>;
const DEFAULT_PRACTICE_SESSIONS = "3";
const MAX_PARTICIPANTS = 200;
function practiceState(targets: TnaPracticeTarget[]): PracticeState {
  return Object.fromEntries(
    practiceModules.map((module) => {
      const target = targets.find((t) => t.module === module);
      return [
        module,
        {
          on: Boolean(target),
          sessions: String(target?.min_sessions ?? DEFAULT_PRACTICE_SESSIONS),
        },
      ];
    }),
  ) as PracticeState;
}

export type ParticipantOption = {
  id: string;
  name: string;
  team?: string | null;
  photo?: string | null;
  frame?: PhotoFrameValue | null;
  findings?: number;
};

/** Satu bagian form dengan judul kecil dan garis pemisah di atasnya. */
function FormPart({
  legend,
  caption,
  children,
}: {
  legend: string;
  caption?: ReactNode;
  children: ReactNode;
}) {
  return (
    <fieldset className="min-w-0 space-y-4 border-t border-border pt-5">
      <legend className="float-left mb-1 w-full font-heading text-h3 font-semibold">
        {legend}
      </legend>
      {caption && (
        <p className="clear-left max-w-[70ch] text-caption text-muted-foreground">
          {caption}
        </p>
      )}
      <div className="clear-left space-y-4">{children}</div>
    </fieldset>
  );
}

export function PlanForm({
  initial,
  programs,
  programHints = {},
  participants,
  current,
  suggestedIntervention,
  busy,
  disabled,
  editing = false,
  onSave,
}: {
  initial: CreateTnaPlan;
  programs: TnaProgram[];
  /** Program yang disarankan, dengan alasan cocoknya. Urutan = urutan tampil. */
  programHints?: Record<string, string>;
  participants: ParticipantOption[];
  /** Angka sekarang, ditampilkan di samping isian target. */
  current?: { rate: number | null; spread: number | null };
  suggestedIntervention?: CreateTnaPlan["intervention_type"];
  busy: boolean;
  disabled: boolean;
  editing?: boolean;
  onSave: (values: CreateTnaPlan) => void;
}) {
  const [selected, setSelected] = useState(initial.participant_peserta_ids);
  const [options, setOptions] = useState(participants);
  const [search, setSearch] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [programId, setProgramId] = useState(initial.program_id);
  const suggested = programs.filter((p) => p.id in programHints);
  const [allPrograms, setAllPrograms] = useState(
    suggested.length === 0 ||
      (initial.program_id !== "" && !(initial.program_id in programHints)),
  );
  const shownPrograms = allPrograms
    ? [...suggested, ...programs.filter((p) => !(p.id in programHints))]
    : suggested;
  // D19: new plans start from the program's suggested modules until the
  // trainer edits the practice targets; saved plans start from their targets.
  const programTargets = (id: string): TnaPracticeTarget[] => {
    const modules = programs.find((p) => p.id === id)?.suggested_modules ?? [];
    return practiceModules
      .filter((module) => modules.includes(module))
      .map((module) => ({ module, min_sessions: 3 }));
  };
  const [practice, setPractice] = useState<PracticeState>(() =>
    practiceState(
      initial.practice_targets ?? programTargets(initial.program_id),
    ),
  );
  const [practiceTouched, setPracticeTouched] = useState(false);
  const updatePractice = (
    module: TnaPracticeModule,
    change: Partial<PracticeState[TnaPracticeModule]>,
  ) => {
    setPracticeTouched(true);
    setPractice((state) => ({
      ...state,
      [module]: { ...state[module], ...change },
    }));
  };
  const results = useApi<SimulationSubjectOption[]>(
    search.trim().length >= 2
      ? `/profiler/peserta/options?search=${encodeURIComponent(search.trim())}`
      : null,
  );
  const lock = busy || disabled;
  return (
    <form
      className="space-y-8"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const parsed = createTnaPlanSchema.safeParse({
          need_id: initial.need_id,
          program_id: editing ? initial.program_id : programId,
          title: f.get("title"),
          intervention_type: f.get("intervention"),
          start_date: f.get("start"),
          end_date: f.get("end"),
          evaluation_due_date: f.get("evaluation"),
          target_max_rate_per_100: Number(f.get("rate")),
          target_max_spread_pct: Number(f.get("spread")),
          participant_peserta_ids: selected,
          practice_targets: practiceModules
            .filter((module) => practice[module].on)
            .map((module) => ({
              module,
              min_sessions: Number(practice[module].sessions),
            })),
        });
        setInvalid(!parsed.success);
        if (parsed.success) onSave(parsed.data);
      }}
    >
      <fieldset disabled={lock} className="min-w-0 space-y-8">
        {!editing && (
          <FormPart legend="Program">
            <div className="space-y-1">
              {shownPrograms.map((p) => (
                <label
                  key={p.id}
                  className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-[10px] px-2 py-2 hover:bg-surface-sunken has-[:checked]:bg-surface-sunken"
                >
                  <input
                    type="radio"
                    name="program"
                    required
                    value={p.id}
                    checked={programId === p.id}
                    onChange={() => {
                      setProgramId(p.id);
                      if (!practiceTouched)
                        setPractice(practiceState(programTargets(p.id)));
                    }}
                    className="mt-0.5 size-5 shrink-0 accent-foreground"
                  />
                  <span className="min-w-0">
                    <span className="block text-body font-medium text-foreground">
                      {p.name}
                    </span>
                    <span className="block text-caption text-muted-foreground">
                      {[
                        p.code,
                        programHints[p.id],
                        p.suggested_modules.length
                          ? `latihan ${p.suggested_modules.map((m) => practiceModuleLabels[m]).join(", ")}`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            {!programs.length && (
              <p className="text-label text-muted-foreground">
                Belum ada program aktif di katalog.
              </p>
            )}
            {!allPrograms && programs.length > suggested.length && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-[44px]"
                onClick={() => setAllPrograms(true)}
              >
                Pilih dari semua program aktif
              </Button>
            )}
          </FormPart>
        )}

        <FormPart legend="Rencana">
          <Field label="Judul rencana">
            <Input
              className="h-[44px]"
              name="title"
              required
              minLength={5}
              maxLength={160}
              defaultValue={initial.title}
            />
          </Field>
          <ChoiceGroup
            legend="Jenis intervensi"
            name="intervention"
            segmented
            defaultValue={initial.intervention_type}
            options={Object.entries(interventionLabels).map(
              ([value, label]) => ({ value, label }),
            )}
            help={
              suggestedIntervention
                ? `Disarankan dari angka: ${interventionLabels[suggestedIntervention]}`
                : undefined
            }
          />
        </FormPart>

        <FormPart
          legend="Jadwal"
          caption="Tanggal evaluasi harus sesudah tanggal selesai."
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Tanggal mulai">
              <Input
                className="h-[44px] min-w-0"
                name="start"
                type="date"
                required
                defaultValue={initial.start_date}
              />
            </Field>
            <Field label="Tanggal selesai">
              <Input
                className="h-[44px] min-w-0"
                name="end"
                type="date"
                required
                defaultValue={initial.end_date}
              />
            </Field>
            <Field label="Tanggal evaluasi">
              <Input
                className="h-[44px] min-w-0"
                name="evaluation"
                type="date"
                required
                defaultValue={initial.evaluation_due_date}
              />
            </Field>
          </div>
        </FormPart>

        <FormPart legend="Target">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Target tingkat maksimal (per 100 sesi sampel)"
              help={
                current && current.rate !== null
                  ? `Sekarang ${number(current.rate)}`
                  : undefined
              }
            >
              <Input
                className="h-[44px] tabular-nums"
                name="rate"
                type="number"
                required
                min={0}
                max={100}
                step="any"
                defaultValue={initial.target_max_rate_per_100}
              />
            </Field>
            <Field
              label="Target sebaran maksimal (%)"
              help={
                current && current.spread !== null
                  ? `Sekarang ${number(current.spread)}%`
                  : undefined
              }
            >
              <Input
                className="h-[44px] tabular-nums"
                name="spread"
                type="number"
                required
                min={0}
                max={100}
                step="any"
                defaultValue={initial.target_max_spread_pct}
              />
            </Field>
          </div>
        </FormPart>

        <FormPart
          legend="Latihan simulasi"
          caption="Opsional. Sesi yang sudah dinilai dihitung dari tanggal mulai sampai tanggal evaluasi (WIB). Target dikunci saat rencana diaktifkan."
        >
          <div className="max-w-xl divide-y divide-border border-y border-border">
            {practiceModules.map((module) => {
              const label = practiceModuleLabels[module];
              const entry = practice[module];
              return (
                <div
                  key={module}
                  className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1"
                >
                  <label className="flex min-h-[44px] items-center gap-3 text-body font-medium">
                    <input
                      type="checkbox"
                      className="size-5 accent-foreground"
                      checked={entry.on}
                      onChange={(e) =>
                        updatePractice(module, { on: e.target.checked })
                      }
                    />
                    {label}
                  </label>
                  {entry.on ? (
                    <label className="flex items-center gap-3 text-label text-muted-foreground">
                      Sesi minimal
                      <Input
                        className="h-[44px] w-20 text-foreground tabular-nums"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={20}
                        step={1}
                        required
                        aria-label={`Sesi minimal ${label}`}
                        value={entry.sessions}
                        onChange={(e) =>
                          updatePractice(module, { sessions: e.target.value })
                        }
                      />
                    </label>
                  ) : (
                    <span className="text-label text-muted-foreground">
                      Tidak dipakai
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          {practice.telefun.on && (
            <p className="max-w-[70ch] text-label text-muted-foreground">
              {telefunPracticeNote}
            </p>
          )}
        </FormPart>

        <FormPart
          legend="Peserta"
          caption={`Terisi dari agen terdampak. Pilih 1–${MAX_PARTICIPANTS} peserta; daftar dikunci saat rencana diaktifkan.`}
        >
          {options.length ? (
            <DataTable label="Peserta rencana">
              <thead>
                <tr>
                  <th scope="col">Peserta</th>
                  <th scope="col" className="num">
                    Temuan
                  </th>
                  <th scope="col" className="num">
                    Ikut
                  </th>
                </tr>
              </thead>
              <tbody>
                {options.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <PersonPhoto
                          name={p.name}
                          src={p.photo ?? null}
                          frame={p.frame ?? null}
                          personId={p.id}
                          size="md"
                          alt=""
                          lazy
                        />
                        <div className="min-w-0">
                          <p className="font-medium">{p.name}</p>
                          {p.team && (
                            <p className="text-caption text-muted-foreground">
                              {p.team}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td data-label="Temuan" className="num">
                      {p.findings ?? "–"}
                    </td>
                    <td data-label="Ikut" className="num">
                      <input
                        type="checkbox"
                        aria-label={p.name}
                        className="size-5 accent-foreground"
                        checked={selected.includes(p.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, p.id]
                              : selected.filter((id) => id !== p.id),
                          )
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          ) : (
            <p className="text-label text-muted-foreground">
              Belum ada peserta. Cari dan tambahkan peserta.
            </p>
          )}
          <Field label="Cari peserta">
            <Input
              className="h-[44px]"
              maxLength={100}
              value={search}
              placeholder="Nama peserta, minimal 2 huruf"
              onChange={(e) => setSearch(e.target.value)}
            />
          </Field>
          <State
            loading={results.loading}
            error={results.error}
            retry={results.refetch}
          />
          {search.trim().length >= 2 &&
            !results.loading &&
            results.data?.length === 0 && (
              <p className="text-label text-muted-foreground">
                Peserta tidak ditemukan.
              </p>
            )}
          {results.data
            ?.filter((p) => !options.some((o) => o.id === p.id))
            .map((p) => (
              <div
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2"
                key={p.id}
              >
                <p className="text-label">
                  {p.nama}
                  <span className="text-muted-foreground"> · {p.tim}</span>
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px]"
                  disabled={selected.length >= MAX_PARTICIPANTS}
                  onClick={() => {
                    setOptions([
                      ...options,
                      { id: p.id, name: p.nama, team: p.tim },
                    ]);
                    setSelected([...selected, p.id]);
                  }}
                >
                  Tambah {p.nama}
                </Button>
              </div>
            ))}
        </FormPart>
      </fieldset>
      {invalid && (
        <p role="alert" className="text-label text-destructive-text">
          Periksa judul (minimal 5 karakter), program, target 0–100, sesi
          latihan 1–20, dan 1–200 peserta unik. Tanggal selesai tidak boleh
          sebelum mulai; evaluasi harus setelah selesai.
        </p>
      )}
      <StickyBar className="justify-between">
        <p className="text-label text-muted-foreground tabular-nums">
          {selected.length} peserta dipilih
        </p>
        <Button className="min-h-[44px]" type="submit" disabled={lock}>
          {busy ? "Menyimpan…" : editing ? "Simpan perubahan" : "Buat rencana"}
        </Button>
      </StickyBar>
    </form>
  );
}
