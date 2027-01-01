import type {
  ProfilerFolder,
  ProfilerPeserta,
  ProfilerYear,
} from "@trainers/types";

import { cn } from "@/lib/utils";
import { pageTitleClass } from "@/components/ui/page-header";

import { locateFolder } from "../locate";
import ProfilerBreadcrumb from "../ProfilerBreadcrumb";
import ProfilerAddForm from "./ProfilerAddForm";
import ProfilerCopyPicker from "./ProfilerCopyPicker";

/** Cara menambah yang dirender di halaman ini; Impor punya halaman sendiri. */
export type ProfilerAddMode = "manual" | "salin";

const OPTIONS: {
  value: ProfilerAddMode | "impor";
  label: string;
  hint: string;
}[] = [
  {
    value: "manual",
    label: "Isi manual",
    hint: "Satu peserta, semua kolom profil.",
  },
  {
    value: "impor",
    label: "Impor dari Excel",
    hint: "Banyak peserta sekaligus dari template.",
  },
  {
    value: "salin",
    label: "Pilih dari folder lain",
    hint: "Salin peserta yang sudah ada, termasuk dari tahun lalu.",
  },
];

interface ProfilerAddPageProps {
  /** Folder tujuan dari `?batch=`; `null` bila dibuka tanpa folder. */
  batchName: string | null;
  mode: ProfilerAddMode;
  /** Peserta folder tujuan; `undefined` selama dimuat. */
  members: ProfilerPeserta[] | undefined;
  folders: ProfilerFolder[];
  years: ProfilerYear[];
  /** Folder sumber "Salin dari folder lain", termasuk folder tahun lain. */
  copySources: { folders: ProfilerFolder[]; years: ProfilerYear[] };
  onModeChange: (mode: ProfilerAddMode | "impor") => void;
  onCancel: () => void;
  onSaved: (batchName: string, created: ProfilerPeserta) => void;
  onCopied: (batchName: string, created: ProfilerPeserta[]) => void;
}

/**
 * Tambah peserta (`?view=tambah`, `&cara=salin`): pilihan cara menambah di atas,
 * lalu form isi manual atau daftar salin dari folder lain. Salin dan Impor butuh
 * folder tujuan; tanpa folder hanya Isi manual yang tersedia.
 */
export default function ProfilerAddPage({
  batchName,
  mode,
  members,
  folders,
  years,
  copySources,
  onModeChange,
  onCancel,
  onSaved,
  onCopied,
}: ProfilerAddPageProps) {
  const location = batchName ? locateFolder(batchName, folders, years) : null;
  const activeMode = batchName ? mode : "manual";

  return (
    <section
      aria-labelledby="profiler-add-title"
      className="mx-auto flex w-full max-w-5xl flex-col gap-6 p-4 sm:p-6 lg:p-8"
    >
      <ProfilerBreadcrumb
        yearLabel={location?.yearLabel ?? null}
        teamName={location?.teamName ?? null}
        batchName={batchName}
        trail={[{ label: "Tambah peserta" }]}
      />
      <div className="flex flex-col gap-1">
        <h1
          id="profiler-add-title"
          className={`${pageTitleClass} break-words`}
        >
          {batchName ? `Tambah peserta ke ${batchName}` : "Tambah peserta"}
        </h1>
        {!batchName ? (
          <p className="text-label text-muted-foreground">
            Pilih folder tujuan di form. Impor dan salin dari folder lain bisa
            dipakai setelah membuka folder.
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2.5">
        <span
          id="profiler-add-mode"
          className="text-label font-medium text-fg2"
        >
          Cara menambah
        </span>
        <div
          role="radiogroup"
          aria-labelledby="profiler-add-mode"
          className="flex flex-wrap gap-3"
        >
          {OPTIONS.map((option) => {
            const checked = option.value === activeMode;
            const disabled = !batchName && option.value !== "manual";
            return (
              <label
                key={option.value}
                className={cn(
                  "flex min-h-[44px] flex-[1_1_15rem] items-start gap-3 rounded-xl border bg-card p-4",
                  checked
                    ? "border-foreground ring-1 ring-foreground"
                    : "border-border",
                  disabled
                    ? "cursor-not-allowed opacity-60"
                    : "cursor-pointer hover:bg-muted/40",
                )}
              >
                <input
                  type="radio"
                  name="profiler-add-mode"
                  value={option.value}
                  checked={checked}
                  disabled={disabled}
                  onChange={() => onModeChange(option.value)}
                  className="mt-1 size-4 shrink-0 accent-foreground"
                />
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold text-foreground">
                    {option.label}
                  </span>
                  <span className="text-label text-muted-foreground">
                    {option.hint}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </div>

      {activeMode === "salin" && batchName ? (
        <ProfilerCopyPicker
          batchName={batchName}
          members={members}
          folders={copySources.folders}
          years={copySources.years}
          onCancel={onCancel}
          onCopied={(created) => onCopied(batchName, created)}
        />
      ) : (
        <ProfilerAddForm
          initialBatch={batchName ?? ""}
          years={years}
          folders={folders}
          onCancel={onCancel}
          onSaved={onSaved}
        />
      )}
    </section>
  );
}
