import {
  useEffect,
  useMemo,
  useReducer,
  useState,
  type ReactNode,
} from "react";
import { Download, Loader2 } from "lucide-react";
import type {
  ProfilerFolder,
  ProfilerPeserta,
  ProfilerYear,
} from "@trainers/types";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { notify } from "@/lib/toast";
import { cn } from "@/lib/utils";

import { profilerApi } from "../../../../../lib/profilerService";
import {
  downloadCSV,
  downloadExcel,
  downloadPDF,
  downloadPPTX,
  EXPORT_COLUMN_GROUPS,
  exportFileBase,
  type ExportColumnGroup,
} from "../../../utils/profilerExportUtils";

type Scope = "folder" | "tim" | "terpilih";
type Format = "xlsx" | "csv" | "pptx" | "pdf";
type Orientation = "landscape" | "portrait";

/** Peserta folder lain di tim yang sama, dimuat saat cakupan "Seluruh tim". */
type TeamState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; peserta: ProfilerPeserta[] }
  | { status: "failed" };

type TeamEvent =
  | { type: "load" }
  | { type: "loaded"; peserta: ProfilerPeserta[] }
  | { type: "fail" };

function teamReducer(state: TeamState, event: TeamEvent): TeamState {
  switch (event.type) {
    case "load":
      return state.status === "loading" ? state : { status: "loading" };
    case "loaded":
      return state.status === "loading"
        ? { status: "ready", peserta: event.peserta }
        : state;
    case "fail":
      return state.status === "loading" ? { status: "failed" } : state;
  }
}

const GROUP_LABEL: Record<ExportColumnGroup, { label: string; hint?: string }> =
  {
    pribadi: { label: "Data pribadi & latar belakang" },
    darurat: { label: "Kontak darurat" },
    sensitif: {
      label: "Data sensitif",
      hint: "KTP, NPWP, rekening, alamat. Simpan file hasilnya di tempat aman.",
    },
  };

const FORMATS: { id: Format; tag: string; title: string; desc: string }[] = [
  {
    id: "xlsx",
    tag: "XLSX",
    title: "Excel",
    desc: "Satu baris per peserta, kolom sesuai pilihan di kiri.",
  },
  {
    id: "csv",
    tag: "CSV",
    title: "CSV",
    desc: "Teks biasa untuk dibuka aplikasi lain, kolom sesuai pilihan di kiri.",
  },
  {
    id: "pptx",
    tag: "PPTX",
    title: "PowerPoint",
    desc: "Satu slide per peserta, sama dengan tab Slide.",
  },
  {
    id: "pdf",
    tag: "PDF",
    title: "PDF",
    desc: "Satu halaman per peserta, siap dicetak.",
  },
];

interface ProfilerExportPanelProps {
  employmentFilter: string;
  batchName: string;
  peserta: ProfilerPeserta[];
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  counts: Record<string, number>;
  /** Hanya untuk tahun selain tahun berjalan. */
  yearId?: string;
  /** Pilihan "Pilih banyak" di tab Peserta; `null` bila pengguna tidak bisa memilih. */
  selectedIds: ReadonlySet<string> | null;
}

/**
 * Tab Ekspor: pilih siapa yang diekspor (folder ini, seluruh tim, peserta
 * terpilih) dan kolom Excel/CSV, lalu unduh salah satu format. Data sensitif
 * ikut secara default (keputusan Fajar 2026-12-09) dan bisa dilepas.
 */
export default function ProfilerExportPanel({
  employmentFilter,
  batchName,
  peserta,
  folders,
  years,
  counts,
  yearId,
  selectedIds,
}: ProfilerExportPanelProps) {
  const [scope, setScope] = useState<Scope>("folder");
  const [groups, setGroups] = useState<ReadonlySet<ExportColumnGroup>>(
    () => new Set(EXPORT_COLUMN_GROUPS),
  );
  const [orientation, setOrientation] = useState<Orientation>("landscape");
  const [generating, setGenerating] = useState<string | null>(null);
  const [team, dispatchTeam] = useReducer(teamReducer, { status: "idle" });
  const [teamReloadKey, setTeamReloadKey] = useState(0);

  const folder = folders.find((f) => f.name === batchName) ?? null;
  const children = (parentId: string) =>
    folders.filter((f) => f.parent_id === parentId);
  // Tim = induk folder ini, atau folder ini sendiri bila ia tim bersubfolder.
  const teamFolder = folder?.parent_id
    ? (folders.find((f) => f.id === folder.parent_id) ?? null)
    : folder && children(folder.id).length > 0
      ? folder
      : null;
  const teamBatches = teamFolder
    ? [teamFolder, ...children(teamFolder.id)].map((f) => f.name)
    : [];
  const teamTotal = teamBatches.reduce(
    (sum, name) =>
      sum + (name === batchName ? peserta.length : (counts[name] ?? 0)),
    0,
  );
  const teamSubfolders = teamFolder ? children(teamFolder.id).length : 0;
  const year = folder ? years.find((y) => y.id === folder.year_id) : undefined;
  const yearPart = year ? String(year.year) : null;

  const selected = useMemo(
    () => (selectedIds ? peserta.filter((p) => selectedIds.has(p.id)) : []),
    [peserta, selectedIds],
  );

  const teamKey = teamBatches.join("\u0000");
  useEffect(() => {
    if (scope !== "tim" || !teamKey) return;
    let cancelled = false;
    dispatchTeam({ type: "load" });
    const others = teamKey
      .split("\u0000")
      .filter(
        (name) =>
          name !== batchName &&
          (employmentFilter !== "active" || (counts[name] ?? 0) > 0),
      );
    Promise.all(
      others.map((name) => profilerApi.getPesertaByBatch(name, yearId)),
    )
      .then((lists) => {
        if (cancelled) return;
        const byName = new Map(others.map((name, i) => [name, lists[i]]));
        const all = teamKey
          .split("\u0000")
          .flatMap((name) =>
            name === batchName
              ? peserta
              : (byName.get(name) ?? []).filter(
                  (p) =>
                    employmentFilter === "all" ||
                    (employmentFilter === "active"
                      ? p.employment?.status !== "resigned"
                      : p.employment?.status === employmentFilter),
                ),
          );
        dispatchTeam({ type: "loaded", peserta: all });
      })
      .catch(() => {
        if (!cancelled) dispatchTeam({ type: "fail" });
      });
    return () => {
      cancelled = true;
    };
  }, [
    scope,
    teamKey,
    batchName,
    yearId,
    peserta,
    counts,
    teamReloadKey,
    employmentFilter,
  ]);

  const rows: ProfilerPeserta[] | null =
    scope === "folder"
      ? peserta
      : scope === "terpilih"
        ? selected
        : team.status === "ready"
          ? team.peserta
          : null;

  const fileBase = exportFileBase(
    scope === "tim"
      ? [yearPart, teamFolder?.name ?? batchName]
      : [
          yearPart,
          teamFolder && teamFolder.name !== batchName ? teamFolder.name : null,
          batchName,
          scope === "terpilih" ? "terpilih" : null,
        ],
  );

  const disabled = generating !== null || !rows || rows.length === 0;

  const run = async (format: Format) => {
    if (disabled || !rows) return;
    const rowOptions = { groups, withFolder: scope === "tim" };
    try {
      if (format === "xlsx")
        await downloadExcel(rows, fileBase, rowOptions, setGenerating);
      else if (format === "csv")
        await downloadCSV(rows, fileBase, rowOptions, setGenerating);
      else if (format === "pptx")
        await downloadPPTX(rows, fileBase, orientation, setGenerating, yearId);
      else await downloadPDF(rows, fileBase, orientation, setGenerating, yearId);
    } catch (err) {
      notify.error(
        "File belum terunduh",
        err instanceof Error ? err.message : undefined,
      );
    }
  };

  const toggleGroup = (group: ExportColumnGroup, on: boolean) => {
    const next = new Set(groups);
    if (on) next.add(group);
    else next.delete(group);
    setGroups(next);
  };

  return (
    <div className="flex flex-wrap items-start gap-5">
      <div className="flex w-full flex-col gap-4 lg:w-auto lg:max-w-[26rem] lg:flex-[1_1_21rem]">
        <fieldset className="m-0 flex flex-col gap-1 rounded-2xl border border-border bg-card p-5">
          <legend className="float-left mb-2 p-0 text-label font-semibold">
            Siapa yang diekspor
          </legend>
          <Choice
            type="radio"
            name="profiler-export-scope"
            checked={scope === "folder"}
            onChange={() => setScope("folder")}
          >
            Folder ini{" "}
            <span className="text-fg2">· {peserta.length} peserta</span>
          </Choice>
          {teamFolder && teamBatches.length > 1 ? (
            <Choice
              type="radio"
              name="profiler-export-scope"
              checked={scope === "tim"}
              onChange={() => setScope("tim")}
            >
              Seluruh {teamFolder.name}{" "}
              <span className="text-fg2">
                · {employmentFilter === "active" ? `${teamTotal} peserta, ` : team.status === "ready" ? `${team.peserta.length} peserta, ` : ""}{teamSubfolders} folder
              </span>
            </Choice>
          ) : null}
          {selectedIds ? (
            <Choice
              type="radio"
              name="profiler-export-scope"
              checked={scope === "terpilih"}
              disabled={selected.length === 0}
              onChange={() => setScope("terpilih")}
            >
              {selected.length > 0 ? (
                <>
                  Peserta terpilih{" "}
                  <span className="text-fg2">· {selected.length} peserta</span>
                </>
              ) : (
                "Peserta terpilih · pilih dulu di tab Peserta"
              )}
            </Choice>
          ) : null}
        </fieldset>

        <fieldset className="m-0 flex flex-col gap-1 rounded-2xl border border-border bg-card p-5">
          <legend className="float-left mb-2 p-0 text-label font-semibold">
            Kolom yang ikut
          </legend>
          <p className="text-label text-fg2">
            Berlaku untuk Excel dan CSV.
          </p>
          <Choice
            type="checkbox"
            checked
            disabled
            hint="Nama, jabatan, tim, NIK OJK, email, telepon, bergabung (selalu ikut)"
          >
            Identitas &amp; pekerjaan
          </Choice>
          {EXPORT_COLUMN_GROUPS.map((group) => (
            <Choice
              key={group}
              type="checkbox"
              checked={groups.has(group)}
              onChange={(on) => toggleGroup(group, on)}
              hint={GROUP_LABEL[group].hint}
            >
              {GROUP_LABEL[group].label}
            </Choice>
          ))}
        </fieldset>
      </div>

      <section
        aria-labelledby="profiler-export-format"
        className="flex min-w-0 flex-[999_1_32rem] flex-col gap-3 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="profiler-export-format"
            className="m-0 text-label font-semibold"
          >
            Format file
          </h2>
          <div
            role="group"
            aria-label="Orientasi PPTX dan PDF"
            className="flex items-center gap-2 text-label text-fg2"
          >
            Orientasi slide
            <span className="flex gap-0.5 rounded-lg border border-border p-[3px]">
              {(["landscape", "portrait"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={orientation === value}
                  onClick={() => setOrientation(value)}
                  className={cn(
                    "min-h-[36px] rounded-md px-3 text-label font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    orientation === value
                      ? "bg-muted text-foreground"
                      : "text-fg2 hover:text-foreground",
                  )}
                >
                  {value === "landscape" ? "Landscape" : "Portrait"}
                </button>
              ))}
            </span>
          </div>
        </div>

        {scope === "tim" && team.status === "loading" ? (
          <p role="status" className="text-label text-fg2">
            Memuat peserta {teamFolder?.name}…
          </p>
        ) : null}
        {scope === "tim" && team.status === "failed" ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
              Peserta folder lain di tim ini belum termuat.
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTeamReloadKey((key) => key + 1)}
              >
                Coba lagi
              </Button>
            </AlertDescription>
          </Alert>
        ) : null}
        {rows && rows.length === 0 ? (
          <p className="text-label text-fg2">
            Belum ada peserta untuk diekspor.
          </p>
        ) : null}

        <ul className="m-0 flex list-none flex-col p-0">
          {FORMATS.map((format) => (
            <li
              key={format.id}
              className="flex min-h-16 flex-wrap items-center gap-3.5 border-t border-border/60 py-2.5"
            >
              <span
                aria-hidden="true"
                className="inline-flex h-9 w-12 shrink-0 items-center justify-center rounded-md bg-muted font-mono text-caption text-fg2"
              >
                {format.tag}
              </span>
              <span className="flex min-w-0 flex-[1_1_12rem] flex-col">
                <span className="font-medium">{format.title}</span>
                <span className="text-label text-fg2">{format.desc}</span>
              </span>
              <Button
                type="button"
                variant={format.id === "xlsx" ? "default" : "outline"}
                size="lg"
                className="min-h-[44px]"
                disabled={disabled}
                onClick={() => run(format.id)}
              >
                {generating === (format.id === "xlsx" ? "excel" : format.id) ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Download aria-hidden="true" />
                )}
                Unduh .{format.id}
              </Button>
            </li>
          ))}
        </ul>
        <p className="m-0 text-label text-fg2">
          Nama file:{" "}
          <span className="break-all font-mono text-caption text-foreground">
            {fileBase}.xlsx
          </span>
        </p>
      </section>
    </div>
  );
}

function Choice({
  type,
  name,
  checked,
  disabled,
  onChange,
  hint,
  children,
}: {
  type: "radio" | "checkbox";
  name?: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex min-h-[44px] items-start gap-2.5 py-2 text-label",
        disabled && !checked
          ? "cursor-not-allowed text-muted-foreground"
          : "cursor-pointer",
      )}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange?.(event.target.checked)}
        className="mt-0.5 size-[18px] shrink-0 accent-foreground"
      />
      <span>
        {children}
        {hint ? (
          <span className="block text-[0.8571rem] text-fg2">{hint}</span>
        ) : null}
      </span>
    </label>
  );
}
