import { apiErrorMessage } from "@/lib/api";
import React, { useEffect, useReducer, useRef, useState } from "react";
import { pageTitleClass } from "@/components/ui/page-header";
import {
  CheckCircle,
  CircleAlert,
  Download,
  FileSpreadsheet,
  Loader2,
  MinusCircle,
  Upload,
} from "lucide-react";
import type {
  ProfilerFolder,
  ProfilerPeserta,
  ProfilerYear,
} from "@trainers/types";
import { labelJabatan } from "@trainers/types";
import { profilerApi } from "../../../../lib/profilerService";
import {
  generateProfilerTemplate,
  readWorkbookRaw,
} from "../../../../lib/excel-utils";
import { supabase } from "../../../../lib/supabase";
import { notify } from "../../../../lib/toast";
import { Button } from "../../../../components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../../../../components/ui/table";
import { cn } from "@/lib/utils";
import { locateFolder } from "../locate";
import ProfilerBreadcrumb from "../ProfilerBreadcrumb";

type Step = 1 | 2 | 3 | 4;
type ImportPhase =
  "start" | "upload" | "reading" | "review" | "saving" | "finished";
type ImportAction =
  | "template-ready"
  | "read"
  | "read-failed"
  | "read-success"
  | "save"
  | "finish"
  | "restart";

function importPhaseReducer(
  phase: ImportPhase,
  action: ImportAction,
): ImportPhase {
  switch (action) {
    case "template-ready":
      return phase === "start" ? "upload" : phase;
    case "read":
      return phase === "start" || phase === "upload" ? "reading" : phase;
    case "read-failed":
      return phase === "reading" ? "upload" : phase;
    case "read-success":
      return phase === "reading" ? "review" : phase;
    case "save":
      return phase === "review" ? "saving" : phase;
    case "finish":
      return phase === "saving" ? "finished" : phase;
    case "restart":
      return phase === "review" || phase === "finished" ? "upload" : phase;
  }
}

const STEPS: { step: Step; label: string }[] = [
  { step: 1, label: "Unduh template" },
  { step: 2, label: "Unggah file" },
  { step: 3, label: "Periksa" },
  { step: 4, label: "Selesai" },
];

/** Nama kolom (sudah dinormalkan) yang diterima untuk tiap field peserta. */
const HEADER_ALIASES: Record<string, keyof ProfilerPeserta> = {
  "nama lengkap": "nama",
  nama: "nama",
  tim: "tim",
  jabatan: "jabatan",
  "nik ojk": "nik_ojk",
  "nip ojk": "nik_ojk",
  "tanggal bergabung": "bergabung_date",
  "tgl bergabung": "bergabung_date",
  "bergabung di 157": "bergabung_date",
  "email ojk": "email_ojk",
  "no telepon": "no_telepon",
  "no telepon darurat": "no_telepon_darurat",
  "no telp darurat": "no_telepon_darurat",
  "nama kontak darurat": "nama_kontak_darurat",
  "hubungan kontak darurat": "hubungan_kontak_darurat",
  "hubungan kontak": "hubungan_kontak_darurat",
  "jenis kelamin": "jenis_kelamin",
  agama: "agama",
  "tanggal lahir": "tgl_lahir",
  "tgl lahir": "tgl_lahir",
  "status perkawinan": "status_perkawinan",
  pendidikan: "pendidikan",
  "no ktp": "no_ktp",
  "no npwp": "no_npwp",
  "nomor rekening": "nomor_rekening",
  "no rekening": "nomor_rekening",
  "nama bank": "nama_bank",
  "alamat tinggal": "alamat_tinggal",
  "status tempat tinggal": "status_tempat_tinggal",
  "status hunian": "status_tempat_tinggal",
  "nama lembaga pendidikan": "nama_lembaga",
  "nama lembaga": "nama_lembaga",
  jurusan: "jurusan",
  "previous company": "previous_company",
  "perusahaan sebelumnya": "previous_company",
  "pengalaman kontak ojk 157": "pengalaman_cc",
  "pengalaman cc": "pengalaman_cc",
  "catatan tambahan": "catatan_tambahan",
  keterangan: "keterangan",
};

/** Label jabatan dari template lama yang bukan label `labelJabatan`. */
const JABATAN_ALIASES: Record<string, string> = {
  "contact center agent (157)": "cca",
  "contact center agent": "cca",
  "quality assurance": "qa",
  tl: "team_leader",
};

const DATE_FIELDS: { key: keyof ProfilerPeserta; label: string }[] = [
  { key: "tgl_lahir", label: "Tanggal lahir" },
  { key: "bergabung_date", label: "Tanggal bergabung" },
];

const TEMPLATE_GROUPS = [
  { label: "Identitas utama", items: "Nama, tim, jabatan" },
  { label: "Data kerja", items: "NIK, tanggal bergabung, email, telepon" },
  { label: "Data pribadi", items: "Jenis kelamin, agama, tanggal lahir" },
  { label: "Data sensitif", items: "KTP, NPWP, rekening, bank" },
];

const IMPORT_CHUNK_SIZE = 100;

type ReviewRow = {
  /** Nomor baris di file (baris 1 = judul kolom). */
  line: number;
  data: Partial<ProfilerPeserta>;
  status: "ready" | "duplicate" | "invalid";
  reason?: string;
};

type SaveFailure = { nama: string; message: string };

const normalizeHeader = (header: string) =>
  header
    .toLowerCase()
    .replace(/\(.*?\)/g, "")
    .replace(/[*.]/g, "")
    .replace(/\s+/g, " ")
    .trim();

function resolveJabatan(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  if (labelJabatan[value]) return value;
  const byLabel = Object.entries(labelJabatan).find(
    ([, label]) => label.toLowerCase() === value,
  );
  if (byLabel) return byLabel[0];
  return JABATAN_ALIASES[value] ?? null;
}

async function readRows(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) {
    const { parseCsv } = await import("../../../../lib/excel-utils");
    return parseCsv(await file.text());
  }
  const { names, sheets } = await readWorkbookRaw(await file.arrayBuffer());
  return (sheets[names[0]] ?? []).map((row) =>
    row.map((cell) => String(cell ?? "")),
  );
}

/** "Nama wajib diisi, jabatan "X" tidak dikenal": satu kalimat per baris. */
const joinReasons = (problems: string[]) =>
  problems
    .map(
      (problem, index) =>
        (index === 0
          ? problem.charAt(0).toUpperCase()
          : problem.charAt(0).toLowerCase()) + problem.slice(1),
    )
    .join(", ");

const normalize = (value: string | null | undefined) =>
  (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** TTTT-BB-HH yang benar-benar ada di kalender (31 Februari ditolak). */
function isCalendarDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

type Identity = { nama: string; nik: string };

/** Orang yang sama: NIK OJK sama bila keduanya punya, selain itu nama sama. */
function matchBy(a: Identity, b: Identity): "nik" | "nama" | null {
  if (a.nik && b.nik) return a.nik === b.nik ? "nik" : null;
  return a.nama && a.nama === b.nama ? "nama" : null;
}

/** Ubah tabel mentah jadi baris pemeriksaan; `null` jika kolomnya tidak dikenali. */
function reviewRows(
  table: string[][],
  batchName: string,
  existing: ProfilerPeserta[],
): ReviewRow[] | null {
  const header = (table[0] ?? []).map(
    (cell) => HEADER_ALIASES[normalizeHeader(cell)] ?? null,
  );
  if (!header.includes("nama")) return null;

  const inFolder: Identity[] = existing.map((p) => ({
    nama: normalize(p.nama),
    nik: normalize(p.nik_ojk),
  }));
  const earlier: Array<Identity & { line: number }> = [];
  const rows: ReviewRow[] = [];
  table.slice(1).forEach((cells, index) => {
    const line = index + 2;
    if (cells.every((cell) => !cell.trim())) return;

    const data: Partial<ProfilerPeserta> = { batch_name: batchName };
    header.forEach((field, column) => {
      const value = (cells[column] ?? "").trim();
      if (field && value) (data as Record<string, string>)[field] = value;
    });
    const nama = data.nama ?? "";
    // Baris contoh di template lama.
    if (nama.toLowerCase().includes("budi santoso")) return;

    const problems: string[] = [];
    if (!nama) problems.push("Nama wajib diisi");
    if (!data.tim) problems.push("Tim wajib diisi");
    if (!data.jabatan) {
      problems.push("Jabatan wajib diisi");
    } else {
      const jabatan = resolveJabatan(data.jabatan);
      if (jabatan) data.jabatan = jabatan;
      else problems.push(`jabatan "${data.jabatan}" tidak dikenal`);
    }
    for (const { key, label } of DATE_FIELDS) {
      const value = data[key] as string | undefined;
      if (value && !isCalendarDate(value)) {
        problems.push(`${label} “${value}” tidak valid (format TTTT-BB-HH)`);
      }
    }

    if (problems.length > 0) {
      rows.push({
        line,
        data,
        status: "invalid",
        reason: joinReasons(problems),
      });
      return;
    }

    const self: Identity = { nama: normalize(nama), nik: normalize(data.nik_ojk) };
    const folderMatch = inFolder
      .map((other) => matchBy(self, other))
      .find((match) => match !== null);
    if (folderMatch) {
      rows.push({
        line,
        data,
        status: "duplicate",
        reason: `Sudah ada di folder ini (${folderMatch === "nik" ? "NIK" : "nama"} sama), dilewati`,
      });
      return;
    }
    for (const other of earlier) {
      const match = matchBy(self, other);
      if (match) {
        rows.push({
          line,
          data,
          status: "duplicate",
          reason: `${match === "nik" ? "NIK OJK" : "Nama"} sama dengan baris ${other.line}, dilewati`,
        });
        return;
      }
    }
    earlier.push({ ...self, line });
    rows.push({ line, data, status: "ready" });
  });
  return rows;
}

interface ProfilerImportFlowProps {
  batchName: string;
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  onCancel: () => void;
  /** Dipanggil setelah ada peserta tersimpan, supaya daftar folder dimuat ulang. */
  onImported: (count: number) => void;
  onFinish: () => void;
}

/** Impor 4 langkah di area utama workspace (`?view=impor`). */
export default function ProfilerImportFlow({
  batchName,
  folders,
  years,
  onCancel,
  onImported,
  onFinish,
}: ProfilerImportFlowProps) {
  const [phase, transition] = useReducer(importPhaseReducer, "start");
  const step: Step =
    phase === "start"
      ? 1
      : phase === "upload" || phase === "reading"
        ? 2
        : phase === "review" || phase === "saving"
          ? 3
          : 4;
  const busy = phase === "reading" || phase === "saving";
  const [timList, setTimList] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [savedCount, setSavedCount] = useState(0);
  const [failures, setFailures] = useState<SaveFailure[]>([]);
  const [hasUnknownResult, setHasUnknownResult] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const operationRef = useRef<"read" | "save" | null>(null);

  useEffect(() => {
    profilerApi
      .getTeams()
      .then((teams) => setTimList(teams.map((team) => team.nama)))
      .catch((error) => console.error("Gagal memuat tim", error));
  }, []);

  const downloadTemplate = async () => {
    try {
      await generateProfilerTemplate(batchName, timList);
      transition("template-ready");
    } catch (error) {
      console.error("Gagal membuat template:", error);
      notify.error("Gagal membuat template Excel");
    }
  };

  const handleFile = async (file: File) => {
    if ((phase !== "start" && phase !== "upload") || operationRef.current)
      return;
    setFileError(null);
    if (!/\.(xlsx|csv)$/i.test(file.name)) {
      setFileError(
        "Format file harus .xlsx atau .csv. File .xls disimpan ulang sebagai .xlsx dulu.",
      );
      return;
    }
    operationRef.current = "read";
    transition("read");
    try {
      const table = await readRows(file);
      const existing = await profilerApi.getPesertaByBatch(batchName);
      const reviewed = reviewRows(table, batchName, existing);
      if (!reviewed) {
        transition("read-failed");
        setFileError(
          "Kolom di file tidak cocok dengan template. Unduh template lalu salin data ke sana.",
        );
        return;
      }
      if (reviewed.length === 0) {
        transition("read-failed");
        setFileError("File tidak berisi baris peserta.");
        return;
      }
      setFileName(file.name);
      setRows(reviewed);
      transition("read-success");
    } catch (error: any) {
      transition("read-failed");
      setFileError(`File tidak bisa dibaca. ${error?.message ?? ""}`.trim());
    } finally {
      operationRef.current = null;
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const ready = rows.filter((row) => row.status === "ready");
  const duplicateCount = rows.filter(
    (row) => row.status === "duplicate",
  ).length;
  const invalidCount = rows.filter((row) => row.status === "invalid").length;
  const visibleRows = onlyProblems
    ? rows.filter((row) => row.status !== "ready")
    : rows;
  const location = locateFolder(batchName, folders, years);

  const save = async () => {
    if (phase !== "review" || operationRef.current) return;
    operationRef.current = "save";
    transition("save");
    let saved = 0;
    const failed: SaveFailure[] = [];
    let unknown = false;
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const items = ready.map((row) => ({ ...row.data, trainer_id: user?.id }));
      for (let index = 0; index < items.length; index += IMPORT_CHUNK_SIZE) {
        const chunk = items.slice(index, index + IMPORT_CHUNK_SIZE);
        try {
          const inserted = await profilerApi.bulkCreatePeserta(chunk);
          const insertedNames = new Set(
            inserted.map((item) => item.nama?.trim().toLowerCase()),
          );
          for (const item of chunk) {
            if (insertedNames.has((item.nama ?? "").trim().toLowerCase())) {
              saved += 1;
            } else {
              failed.push({
                nama: item.nama || "Tanpa nama",
                message: "Tidak disimpan oleh server; periksa daftar peserta.",
              });
            }
          }
        } catch {
          // Respons yang hilang tidak membuktikan transaksi gagal. Jangan tulis
          // ulang: server mungkin sudah menyimpan seluruh potongan ini.
          unknown = true;
          for (const item of chunk) {
            failed.push({
              nama: item.nama || "Tanpa nama",
              message:
                "Hasil belum dapat dipastikan. Periksa daftar peserta sebelum mencoba lagi.",
            });
          }
          break;
        }
      }
    } catch (error) {
      notify.error("Impor terhenti", apiErrorMessage(error, "Coba lagi."));
    }
    for (const row of ready.slice(saved + failed.length)) {
      failed.push({
        nama: row.data.nama || "Tanpa nama",
        message: "Belum disimpan karena impor terhenti",
      });
    }
    setSavedCount(saved);
    setFailures(failed);
    setHasUnknownResult(unknown);
    transition("finish");
    operationRef.current = null;
    if (saved > 0 || unknown) onImported(saved);
  };

  const restart = () => {
    setRows([]);
    setOnlyProblems(false);
    setFileName("");
    setFailures([]);
    setHasUnknownResult(false);
    setSavedCount(0);
    setFileError(null);
    transition("restart");
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) void handleFile(file);
  };

  return (
    <section
      aria-labelledby="profiler-import-title"
      className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6 lg:p-8"
    >
<ProfilerBreadcrumb
        yearLabel={location.yearLabel}
        teamName={location.teamName}
        batchName={batchName}
        trail={[
          {
            label: "Tambah peserta",
            search: { batch: batchName, view: "tambah" },
          },
          { label: "Impor dari Excel" },
        ]}
      />
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1
            id="profiler-import-title"
            className={`${pageTitleClass} break-words`}
          >
            Impor peserta ke {batchName}
          </h1>
          {step === 3 ? (
            <p className="mt-1 text-label text-muted-foreground">
              File:{" "}
              <span className="font-mono text-foreground">{fileName}</span> ·{" "}
              {rows.length} baris terbaca
            </p>
          ) : null}
        </div>
        {step !== 4 ? (
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="min-h-[44px] shrink-0"
            onClick={onCancel}
            disabled={busy}
          >
            Batal impor
          </Button>
        ) : null}
      </header>

      <ol
        aria-label="Langkah impor"
        className="flex flex-wrap items-center gap-x-2 gap-y-2 text-label"
      >
        {STEPS.map(({ step: value, label }, index) => {
          const done = value < step;
          const current = value === step;
          return (
            <li key={value} className="flex items-center gap-2">
              {index > 0 ? (
                <span aria-hidden="true" className="h-px w-6 bg-border" />
              ) : null}
              <span
                aria-hidden="true"
                className={cn(
                  "grid size-6 place-items-center rounded-full border text-caption tabular-nums",
                  current
                    ? "border-foreground bg-foreground text-background"
                    : done
                      ? "border-foreground text-foreground"
                      : "border-border text-muted-foreground",
                )}
              >
                {done ? <CheckCircle className="size-3.5" /> : value}
              </span>
              <span
                aria-current={current ? "step" : undefined}
                className={cn(
                  current
                    ? "font-semibold text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {label}
              </span>
            </li>
          );
        })}
      </ol>

      {step === 1 || step === 2 ? (
        <div className="flex flex-col gap-6">
          <section className="flex flex-col gap-3">
            <h2 className="border-b border-border pb-2 text-label font-semibold text-foreground">
              1. Unduh template
            </h2>
            <p className="text-label text-muted-foreground">
              Template Excel berisi pilihan isian dan format tanggal yang benar.
              Kolom wajib: Nama lengkap, Tim, Jabatan.
            </p>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              {TEMPLATE_GROUPS.map((group) => (
                <div
                  key={group.label}
                  className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)] gap-4 border-b border-border py-2 text-label"
                >
                  <dt className="text-foreground">{group.label}</dt>
                  <dd className="text-muted-foreground">{group.items}</dd>
                </div>
              ))}
            </dl>
            <div>
              <Button
                type="button"
                variant={step === 1 ? "default" : "outline"}
                size="lg"
                className="min-h-[44px]"
                onClick={() => void downloadTemplate()}
              >
                <Download data-icon="inline-start" aria-hidden="true" />
                Unduh template .xlsx
              </Button>
            </div>
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="border-b border-border pb-2 text-label font-semibold text-foreground">
              2. Unggah file
            </h2>
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn(
                "flex flex-col items-center gap-3 rounded-lg border-2 border-dashed p-8 text-center transition-colors",
                dragging ? "border-foreground bg-muted/50" : "border-border",
              )}
            >
              {busy ? (
                <p
                  role="status"
                  className="flex items-center gap-2 text-label text-muted-foreground"
                >
                  <Loader2
                    aria-hidden="true"
                    className="size-4 animate-spin motion-reduce:animate-none"
                  />
                  Membaca file…
                </p>
              ) : (
                <>
                  <FileSpreadsheet
                    aria-hidden="true"
                    className="size-8 text-muted-foreground"
                  />
                  <p className="text-label text-foreground">
                    Seret file ke sini atau pilih dari perangkat.
                  </p>
                  <p className="text-label text-muted-foreground">
                    Format .xlsx atau .csv
                  </p>
                  <Button
                    type="button"
                    variant={step === 2 ? "default" : "outline"}
                    size="lg"
                    className="min-h-[44px]"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload data-icon="inline-start" aria-hidden="true" />
                    Pilih file
                  </Button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    aria-label="Pilih file"
                    className="sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleFile(file);
                    }}
                  />
                </>
              )}
            </div>
            {fileError ? (
              <p role="alert" className="text-label text-destructive-text">
                {fileError}
              </p>
            ) : null}
          </section>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="flex flex-col gap-4">
          <ul
            aria-label="Ringkasan pemeriksaan"
            className="grid gap-3 sm:grid-cols-3"
          >
            {[
              { label: "Siap diimpor", count: ready.length, tone: "" },
              {
                label: "Perlu diperbaiki di Excel",
                count: invalidCount,
                tone: invalidCount > 0 ? "text-destructive-text" : "",
              },
              {
                label: "Sudah ada di folder (dilewati)",
                count: duplicateCount,
                tone: "",
              },
            ].map((item) => (
              <li
                key={item.label}
                className="flex flex-col rounded-lg border border-border bg-card p-4"
              >
                <span className="text-label text-muted-foreground">
                  {item.label}
                </span>
                <span
                  className={cn(
                    "font-outfit text-h2 font-bold tabular-nums",
                    item.tone,
                  )}
                >
                  {item.count} baris
                </span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-outfit text-h3 font-semibold tracking-tight">
              Hasil pemeriksaan
            </h2>
            <div
              role="group"
              aria-label="Saring baris"
              className="flex flex-wrap gap-1.5"
            >
              {[
                { value: false, label: `Semua · ${rows.length}` },
                {
                  value: true,
                  label: `Bermasalah · ${rows.length - ready.length}`,
                },
              ].map((option) => (
                <button
                  key={option.label}
                  type="button"
                  aria-pressed={onlyProblems === option.value}
                  onClick={() => setOnlyProblems(option.value)}
                  className={cn(
                    "min-h-[44px] rounded-full border px-4 text-label font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    onlyProblems === option.value
                      ? "border-foreground bg-foreground text-background"
                      : "border-border bg-card text-foreground hover:bg-muted/50",
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <Table aria-label="Hasil pemeriksaan">
              <TableHeader>
                <TableRow className="text-caption">
                  <TableHead className="w-16">Baris</TableHead>
                  <TableHead>Nama</TableHead>
                  <TableHead>Tim</TableHead>
                  <TableHead>Jabatan</TableHead>
                  <TableHead>NIK OJK</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.line}>
                    <TableCell className="font-mono text-caption text-muted-foreground tabular-nums">
                      {row.line}
                    </TableCell>
                    <TableCell className="font-medium">
                      {row.data.nama || (
                        <span className="font-normal text-muted-foreground">
                          (kosong)
                        </span>
                      )}
                    </TableCell>
                    <TableCell>{row.data.tim || "-"}</TableCell>
                    <TableCell>
                      {row.data.jabatan
                        ? labelJabatan[row.data.jabatan] || row.data.jabatan
                        : "-"}
                    </TableCell>
                    <TableCell className="font-mono text-caption">
                      {row.data.nik_ojk || "-"}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <StatusText row={row} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-label text-muted-foreground">
              Baris bermasalah tidak ikut diimpor. Perbaiki di Excel lalu unggah
              ulang, atau impor yang siap sekarang dan tambah sisanya nanti.
            </p>
            <div className="flex shrink-0 gap-2">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="min-h-[44px]"
                onClick={restart}
                disabled={busy}
              >
                <Upload data-icon="inline-start" aria-hidden="true" />
                Unggah ulang
              </Button>
              <Button
                type="button"
                size="lg"
                className="min-h-[44px]"
                onClick={() => void save()}
                disabled={busy || ready.length === 0}
              >
                {busy ? (
                  <Loader2
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="animate-spin motion-reduce:animate-none"
                  />
                ) : null}
                {busy ? "Mengimpor…" : `Impor ${ready.length} peserta`}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {step === 4 ? (
        <div className="flex flex-col gap-4">
          <p className="text-label text-foreground">
            {savedCount} peserta{" "}
            {hasUnknownResult ? "dikonfirmasi tersimpan" : "disimpan"} ke{" "}
            {batchName}.
            {failures.length > 0
              ? ` ${failures.length} peserta perlu diperiksa:`
              : ""}
          </p>
          {failures.length > 0 ? (
            <ul className="flex flex-col border-t border-border text-label">
              {failures.map((failure, index) => (
                <li
                  key={`${failure.nama}-${index}`}
                  className="grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] gap-4 border-b border-border py-2"
                >
                  <span className="text-foreground">{failure.nama}</span>
                  <span className="text-destructive-text">{failure.message}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="min-h-[44px]"
              onClick={restart}
            >
              Impor file lain
            </Button>
            <Button
              type="button"
              size="lg"
              className="min-h-[44px]"
              onClick={onFinish}
            >
              Lihat peserta
            </Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

function StatusText({ row }: { row: ReviewRow }) {
  if (row.status === "ready") {
    return (
      <span className="flex items-center gap-1.5 text-foreground">
        <CheckCircle aria-hidden="true" className="size-4 shrink-0" />
        Siap
      </span>
    );
  }
  if (row.status === "duplicate") {
    return (
      <span className="flex items-center gap-1.5 text-muted-foreground">
        <MinusCircle aria-hidden="true" className="size-4 shrink-0" />
        {row.reason}
      </span>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-destructive-text">
      <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
      {row.reason}
    </span>
  );
}
