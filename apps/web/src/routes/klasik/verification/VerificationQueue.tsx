import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import type { KlasikApplication } from "@trainers/types";
import { cn } from "@/lib/utils";
import type { SubmittedAttempt } from "./attempt";
import {
  cardClass,
  cellClass,
  controlClass,
  controlLabelClass,
  focusClass,
  plainButtonClass,
  tableClass,
} from "./idebkuStyles";
import { TableFooter } from "./IdebkuShell";

export interface CaseResult {
  attempt: SubmittedAttempt;
}
/** Hasil terakhir per permohonan untuk sesi ini. */
export type CaseResults = Readonly<Record<string, CaseResult>>;

const WAITING = "Sedang Dalam Antrian Verifikasi";
const DONE = "Selesai Latihan";
const OFFICE = "Kantor Latihan";

const COLUMNS = [
  { key: "registration", label: "No. Pendaftaran" },
  { key: "debtorType", label: "Jenis Debitur" },
  { key: "identityType", label: "Jenis Identitas Debitur" },
  { key: "identityNumber", label: "No. Identitas Debitur" },
  { key: "name", label: "Nama Lengkap Debitur" },
  { key: "registeredAt", label: "Tanggal Pendaftaran" },
  { key: "office", label: "Nama Satker" },
  { key: "officer", label: "Petugas Verifikasi" },
  { key: "verifiedAt", label: "Tanggal Verifikasi" },
  { key: "status", label: "Status Pendaftaran" },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];
type Filters = Partial<Record<ColumnKey, string>>;
type QueueRow = Record<ColumnKey, string> & { id: string };

const formatDate = (date: Date) =>
  `${date.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })} ${date.toLocaleTimeString("id-ID")}`;

const fieldValue = (item: KlasikApplication, label: string) =>
  item.fields.find((field) => field.label === label)?.value ?? "";

function toRow(
  item: KlasikApplication,
  result: CaseResult | undefined,
  officer: string,
  startedAt: Date,
): QueueRow {
  return {
    id: item.id,
    registration: item.registration,
    debtorType: item.debtorType,
    identityType: fieldValue(item, "Jenis Identitas Debitur"),
    identityNumber: fieldValue(item, "Nomor Identitas Debitur"),
    name: item.name,
    registeredAt: formatDate(new Date(item.registeredAt)),
    office: OFFICE,
    officer,
    verifiedAt: formatDate(startedAt),
    status: result ? DONE : WAITING,
  };
}

const matches = (row: QueueRow, filters: Filters) =>
  COLUMNS.every(({ key }) =>
    row[key].toLowerCase().includes((filters[key] ?? "").trim().toLowerCase()),
  );

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className={controlLabelClass}>{label}</span>
      {children}
    </label>
  );
}

const DISABLED_FIELDS = [
  { label: "Nomor Pendaftaran", kind: "text" },
  { label: "Nama Debitur", kind: "text" },
  { label: "Jenis Debitur", kind: "select" },
  { label: "Nama Kantor Layanan", kind: "select" },
  { label: "Nomor Identitas", kind: "text" },
  { label: "Tgl Pendaftaran", kind: "date" },
] as const;

/** Hanya Status Pendaftaran yang dipakai latihan; isian lain nonaktif. */
function FilterCard({
  initialStatus,
  onApply,
}: {
  initialStatus: string;
  onApply: (status: string) => void;
}) {
  const [status, setStatus] = useState(initialStatus);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onApply(status);
      }}
      aria-label="Filter permohonan"
      className={cn(
        cardClass,
        "hidden grid-cols-3 items-end gap-x-6 gap-y-4 border-b-2 sm:grid",
      )}
    >
      {DISABLED_FIELDS.map(({ label, kind }) => (
        <Field key={label} label={label}>
          {kind === "select" ? (
            <select disabled className={controlClass}>
              <option>Pilih...</option>
            </select>
          ) : (
            <input disabled type={kind} className={controlClass} />
          )}
        </Field>
      ))}
      <Field label="Status Pendaftaran">
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className={controlClass}
        >
          <option>{WAITING}</option>
          <option>{DONE}</option>
        </select>
      </Field>
      <button
        type="submit"
        className={cn(plainButtonClass, "justify-self-start")}
      >
        Tampilkan
      </button>
    </form>
  );
}

/** Daftar "Layanan Online": pilih baris, lalu tekan Proses di bilah judul. */
export function VerificationQueue({
  applications,
  officer,
  startedAt,
  results,
  selectedId,
  onSelect,
}: {
  applications: readonly KlasikApplication[];
  officer: string;
  /** Waktu simulasi dimulai, bukan waktu keputusan dikirim. */
  startedAt: Date;
  results: CaseResults;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const [status, setStatus] = useState(() =>
    applications.length > 0 && applications.every((item) => results[item.id])
      ? DONE
      : WAITING,
  );
  const [search, setSearch] = useState<Filters>({});
  const rows = applications
    .map((item) => toRow(item, results[item.id], officer, startedAt))
    .filter((row) => row.status.startsWith(status) && matches(row, search));

  return (
    <>
      <FilterCard
        initialStatus={status}
        onApply={(next) => {
          setStatus(next);
          onSelect(null);
        }}
      />
      <ul className="divide-y divide-border border border-border bg-surface-elevated sm:hidden">
        {applications.map((item) => {
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={item.id === selectedId}
                aria-label={`Pilih ${item.registration}, ${item.name}`}
                onClick={() => onSelect(item.id)}
                className={cn(
                  "flex min-h-[60px] w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-left",
                  focusClass,
                  item.id === selectedId && "bg-(--idebku-row-selected)",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-body font-medium">
                    {item.name}
                  </span>
                  <span className="block text-caption text-fg2">
                    {item.debtorType}
                  </span>
                </span>
                <span className="shrink-0 text-caption text-fg2">
                  {results[item.id] ? "Selesai" : "Antrian"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <section
        aria-label="Daftar permohonan"
        className="hidden bg-surface-elevated p-4 shadow-sm sm:block sm:p-6"
      >
        <div className="overflow-x-auto">
          <table className={cn(tableClass, "min-w-[1040px]")}>
            <thead>
              <tr className="bg-(--idebku-head) text-center">
                <th scope="col" className={cn(cellClass, "font-normal")}>
                  No.
                </th>
                {COLUMNS.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    className={cn(cellClass, "align-middle font-normal")}
                  >
                    {label}
                  </th>
                ))}
              </tr>
              <tr className="border-b-2 border-(--idebku-line) bg-(--idebku-search)">
                <td className={cellClass} />
                {COLUMNS.map(({ key, label }) => (
                  <td
                    key={key}
                    className="border-r border-border p-0 last:border-r-0"
                  >
                    <label className="flex items-center gap-1 pl-1.5">
                      <Search aria-hidden="true" className="size-3 shrink-0" />
                      <input
                        aria-label={`Cari ${label}`}
                        value={search[key] ?? ""}
                        onChange={(event) => {
                          setSearch({ ...search, [key]: event.target.value });
                          onSelect(null);
                        }}
                        className={cn(
                          "h-[30px] w-full min-w-0 bg-transparent text-caption",
                          focusClass,
                        )}
                      />
                    </label>
                  </td>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr
                  key={row.id}
                  onClick={() => onSelect(row.id)}
                  className={cn(
                    "cursor-pointer border-b border-surface-elevated",
                    row.id === selectedId
                      ? "bg-(--idebku-row-selected)"
                      : "bg-(--idebku-row)",
                  )}
                >
                  <td className={cellClass}>{index + 1}</td>
                  {COLUMNS.map(({ key }) => (
                    <td key={key} className={cn(cellClass, "wrap-break-word")}>
                      {key === "registration" ? (
                        <button
                          type="button"
                          aria-pressed={row.id === selectedId}
                          aria-label={`Pilih ${row.registration}, ${row.name}`}
                          className={cn(
                            "min-h-[36px] cursor-pointer text-left",
                            focusClass,
                          )}
                        >
                          {row.registration}
                        </button>
                      ) : (
                        row[key]
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={COLUMNS.length + 1} className="p-6 text-center">
                    Tidak ada permohonan dengan status atau pencarian ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <TableFooter total={rows.length} />
      </section>
    </>
  );
}
