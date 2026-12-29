import { useState } from "react";
import { Plus } from "lucide-react";
import {
  isKlasikCaseInQueue,
  KLASIK_DEBTOR_TYPES,
  klasikPackageInputSchema,
  type KlasikCase,
  type KlasikPackage,
} from "@trainers/types";
import { SettingsItemEditor } from "@/components/settings/SettingsItemEditor";
import { SettingsInput } from "@/components/settings/SettingsPrimitives";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { klasikApi } from "../../../../lib/klasik";
import { answerSummary, errorIdOf } from "./caseDraft";
import { EditorFailure, KlasikCheckCard, KlasikField } from "./KlasikField";
import { useEditorTask } from "./useEditorTask";

export function KlasikPackageList({
  packages,
  cases,
  onEdit,
  onAdd,
}: {
  packages: readonly KlasikPackage[];
  cases: readonly KlasikCase[];
  onEdit: (item: KlasikPackage) => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex flex-col gap-5">
      <SettingsSection
        id="klasik-packages"
        title="Paket"
        description="Satu paket dipilih saat Mulai simulasi, jadi semua peserta mengerjakan kasus yang sama."
        action={
          <Button
            type="button"
            onClick={onAdd}
            className="min-h-[44px] shrink-0"
          >
            <Plus data-icon="inline-start" />
            Paket baru
          </Button>
        }
      />
      {packages.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-label text-fg2">
          Belum ada paket. Buat paket supaya latihan bisa dimulai.
        </p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {packages.map((item) => {
            const queue = cases.filter(
              (entry) =>
                item.caseIds.includes(entry.id) && isKlasikCaseInQueue(entry),
            );
            const rejected = queue.filter(
              ({ irregularities }) => irregularities.length > 0,
            ).length;
            return (
              <li key={item.id} className="flex items-center gap-3 p-3 pl-4">
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="line-clamp-2 font-semibold">
                    {item.title}
                  </span>
                  <span className="flex flex-wrap gap-x-3 text-caption text-fg2">
                    <span>{queue.length} kasus</span>
                    <span>
                      {queue.length - rejected} setuju, {rejected} tolak
                    </span>
                  </span>
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onEdit(item)}
                  aria-label={`Ubah ${item.title}`}
                  className="min-h-[44px] shrink-0"
                >
                  Ubah
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const TITLE_ID = "klasik-package-title";
const CASES_ID = "klasik-package-cases";

/** Kasus dicentang sesuai urutan antreannya. */
export function KlasikPackageEditor({
  item,
  cases,
  isDirty,
  container,
  onDirty,
  onSaved,
  onDeleted,
  onClose,
}: {
  item: KlasikPackage | null;
  cases: readonly KlasikCase[];
  isDirty: boolean;
  container: HTMLElement | null;
  onDirty: () => void;
  onSaved: (item: KlasikPackage) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item?.title ?? "");
  const [caseIds, setCaseIds] = useState<string[]>(item?.caseIds ?? []);
  const [checked, setChecked] = useState(false);
  const { task, run } = useEditorTask<"save" | "delete">();
  const parsed = klasikPackageInputSchema.safeParse({ title, caseIds });
  const errorOf = (key: "title" | "caseIds") =>
    checked && !parsed.success
      ? parsed.error.issues.find(({ path }) => path[0] === key)?.message
      : undefined;
  const titleError = errorOf("title");
  const casesError = errorOf("caseIds");

  const save = async () => {
    setChecked(true);
    if (!parsed.success) {
      if (parsed.error.issues.some(({ path }) => path[0] === "title"))
        document.getElementById(TITLE_ID)?.focus();
      return;
    }
    const saved = await run("save", "Paket belum tersimpan. Coba lagi.", () =>
      klasikApi.savePackage(parsed.data, item),
    );
    if (saved) onSaved(saved);
  };
  const remove = async () => {
    if (!item) return false;
    const deleted = await run(
      "delete",
      "Paket belum terhapus. Coba lagi.",
      async () => {
        await klasikApi.deletePackage(item.id);
        return true;
      },
    );
    if (deleted) onDeleted(item.id);
    return false;
  };

  return (
    <SettingsItemEditor
      id="klasik-package-editor"
      noun="paket"
      isNew={!item}
      isDirty={isDirty}
      isSaving={task.status === "busy"}
      onSave={() => void save()}
      onDelete={remove}
      deleteDescription="Paket dihapus untuk semua pengguna. Kasusnya tetap ada."
      onClose={onClose}
      container={container}
    >
      <div className="flex max-w-3xl flex-col gap-6">
        {task.status === "failed" && <EditorFailure message={task.message} />}
        <KlasikField id={TITLE_ID} label="Nama paket" error={titleError}>
          <SettingsInput
            id={TITLE_ID}
            value={title}
            placeholder="Contoh: Dasar verifikasi"
            aria-invalid={Boolean(titleError)}
            aria-describedby={titleError ? errorIdOf(TITLE_ID) : undefined}
            onChange={(event) => {
              setTitle(event.target.value);
              onDirty();
            }}
          />
        </KlasikField>
        <SettingsSection
          id={CASES_ID}
          title="Kasus di paket ini"
          description="Urutan antrean mengikuti urutan Anda mencentang."
        >
          {casesError && (
            <p role="alert" className="text-label text-destructive-text">
              {casesError}
            </p>
          )}
          <div
            role="group"
            aria-labelledby={CASES_ID}
            className="grid gap-2 sm:grid-cols-2"
          >
            {cases.map((entry) => {
              const position = caseIds.indexOf(entry.id);
              const notes = [
                KLASIK_DEBTOR_TYPES[entry.debtorType],
                answerSummary(entry),
                ...(entry.isActive ? [] : ["nonaktif"]),
                ...(entry.channel === "WI" ? ["Walk-in, belum tampil"] : []),
              ];
              return (
                <KlasikCheckCard
                  key={entry.id}
                  title={
                    position < 0
                      ? entry.title
                      : `${position + 1}. ${entry.title}`
                  }
                  description={notes.join(", ")}
                  checked={position >= 0}
                  onChange={() => {
                    setCaseIds(
                      position < 0
                        ? [...caseIds, entry.id]
                        : caseIds.filter((id) => id !== entry.id),
                    );
                    onDirty();
                  }}
                />
              );
            })}
          </div>
        </SettingsSection>
      </div>
    </SettingsItemEditor>
  );
}
