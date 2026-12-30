import { useState } from "react";
import {
  KLASIK_CHANNELS,
  KLASIK_DEBTOR_TYPES,
  klasikAnswerKey,
  klasikIrregularities,
  klasikIrregularityConflict,
  klasikRegistration,
  type KlasikApplication,
  type KlasikCase,
  type KlasikChannel,
  type KlasikDebtorType,
  type KlasikDocumentSlot,
  type KlasikUploadedDocument,
} from "@trainers/types";
import { SettingsItemEditor } from "@/components/settings/SettingsItemEditor";
import {
  SettingsInput,
  SettingsTextarea,
} from "@/components/settings/SettingsPrimitives";
import { SettingsRadioCard } from "@/components/settings/SettingsRadioCard";
import {
  SettingsDivider,
  SettingsSection,
} from "@/components/settings/SettingsSection";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { klasikApi } from "../../../../lib/klasik";
import { CaseDataFields } from "./CaseDataFields";
import { CaseDocuments } from "./CaseDocuments";
import {
  draftForType,
  errorIdOf,
  fakeData,
  fieldId,
  isDocumentTooLarge,
  parseDraft,
  readDocument,
  toDraft,
  type CaseDraft,
  type DraftErrors,
} from "./caseDraft";
import { EditorFailure, KlasikCheckCard, KlasikField } from "./KlasikField";
import { KlasikPreviewDialog } from "./KlasikPreviewDialog";
import { useEditorTask } from "./useEditorTask";

const DATA_TITLES: Record<KlasikDebtorType, string> = {
  PS: "Data pemohon",
  MD: "Data debitur dan ahli waris",
  BU: "Data badan usaha",
};
const TITLE_ID = fieldId("title");
const EXPLANATION_ID = fieldId("explanation");
/** Fokus pindah ke sini saat simpan ditolak karena pilihannya bertentangan. */
const CONFLICT_ID = fieldId("irregularities");

const toggled = (items: string[], item: string) =>
  items.includes(item)
    ? items.filter((other) => other !== item)
    : [...items, item];

/** Editor satu kasus; tersimpan langsung ke daftar bersama. */
export function KlasikCaseEditor({
  item,
  documentUrls,
  isDirty,
  container,
  onDirty,
  onUploaded,
  onSaved,
  onDeleted,
  onClose,
}: {
  item: KlasikCase | null;
  documentUrls: Readonly<Record<string, string>>;
  isDirty: boolean;
  container: HTMLElement | null;
  onDirty: () => void;
  onUploaded: (document: KlasikUploadedDocument) => void;
  onSaved: (item: KlasikCase) => void;
  onDeleted: (id: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<CaseDraft>(() => toDraft(item));
  /** Diisi sejak Simpan atau Pratinjau pertama, lalu mengikuti isian. */
  const [checked, setChecked] = useState(false);
  const [tooLargeSlot, setTooLargeSlot] = useState<KlasikDocumentSlot | null>(
    null,
  );
  const [preview, setPreview] = useState<KlasikApplication | null>(null);
  const { task, run } = useEditorTask<
    "save" | "delete" | "preview" | KlasikDocumentSlot
  >();

  const { debtorType } = draft;
  const active = draftForType(draft);
  const parsed = checked ? parseDraft(draft) : null;
  const errors: DraftErrors = parsed && "errors" in parsed ? parsed.errors : {};
  const conflict = klasikIrregularityConflict(
    debtorType,
    active.irregularities,
    active.documents,
  );
  const key = klasikAnswerKey(debtorType, active.irregularities);
  const rejected = key.reasons.length > 0;
  const busy = task.status === "busy" ? task.action : null;
  const failed = task.status === "failed" ? task : null;
  const slots = Object.keys(active.documents);

  const update = (change: Partial<CaseDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    onDirty();
  };
  /** Isian yang sah, atau fokus ke isian pertama yang salah. */
  const validInput = () => {
    const result = parseDraft(draft);
    setChecked(true);
    if ("input" in result) return result.input;
    const wrong = new Set(Object.keys(result.errors).map(fieldId));
    [...document.querySelectorAll<HTMLElement>("[data-klasik-editor] [id]")]
      .find(({ id }) => wrong.has(id))
      ?.focus();
    return null;
  };
  const save = async () => {
    const input = validInput();
    if (!input) return;
    const saved = await run("save", "Kasus belum tersimpan. Coba lagi.", () =>
      klasikApi.saveCase(input, item),
    );
    if (saved) onSaved(saved);
  };
  const openPreview = async () => {
    const input = validInput();
    if (!input) return;
    const application = await run(
      "preview",
      "Pratinjau belum bisa dibuka. Coba lagi.",
      () => klasikApi.previewCase(item?.number ?? null, input),
    );
    if (application) setPreview(application);
  };
  const upload = async (slot: KlasikDocumentSlot, file: File) => {
    setTooLargeSlot(isDocumentTooLarge(file) ? slot : null);
    if (isDocumentTooLarge(file)) return;
    const uploaded = await run(
      slot,
      "Berkas belum terunggah. Coba lagi.",
      async () => klasikApi.uploadDocument(await readDocument(file)),
    );
    if (!uploaded) return;
    onUploaded(uploaded);
    setDraft((current) => ({
      ...current,
      documents: { ...current.documents, [slot]: uploaded.path },
    }));
    onDirty();
  };
  const remove = async () => {
    if (!item) return false;
    const deleted = await run(
      "delete",
      "Kasus belum terhapus. Coba lagi.",
      async () => {
        await klasikApi.deleteCase(item.id);
        return true;
      },
    );
    if (deleted) onDeleted(item.id);
    return false;
  };
  const uploadError = tooLargeSlot
    ? { slot: tooLargeSlot, message: "Ukuran berkas paling besar 5 MB." }
    : failed && isSlot(failed.action)
      ? { slot: failed.action, message: failed.message }
      : null;

  return (
    <>
      <SettingsItemEditor
        id="klasik-case-editor"
        noun="kasus"
        isNew={!item}
        isDirty={isDirty}
        isSaving={busy === "save" || busy === "delete"}
        saveDisabled={busy !== null}
        onSave={() => void save()}
        onDelete={remove}
        deleteDescription="Kasus dan berkasnya dihapus untuk semua pengguna, juga dari paket yang memakainya. Tidak bisa dikembalikan."
        onClose={onClose}
        container={container}
      >
        <div data-klasik-editor className="flex max-w-3xl flex-col gap-6">
          {failed && !uploadError && <EditorFailure message={failed.message} />}
          <SettingsSection id="klasik-registration" title="Pendaftaran">
            <KlasikField
              id={TITLE_ID}
              label="Judul kasus"
              error={errors.title}
              help="Hanya terlihat di Pengaturan, supaya tidak membocorkan jawaban."
            >
              <SettingsInput
                id={TITLE_ID}
                value={draft.title}
                placeholder="Contoh: Foto KTP buram"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={
                  errors.title ? errorIdOf(TITLE_ID) : undefined
                }
                onChange={(event) => update({ title: event.target.value })}
              />
            </KlasikField>
            <div
              role="radiogroup"
              aria-label="Jalur"
              className="grid grid-cols-2 gap-2"
            >
              {(Object.keys(KLASIK_CHANNELS) as KlasikChannel[]).map((id) => (
                <SettingsRadioCard
                  key={id}
                  name="klasik-channel"
                  title={KLASIK_CHANNELS[id]}
                  meta={id}
                  selected={draft.channel === id}
                  onSelect={() => update({ channel: id })}
                />
              ))}
            </div>
            <div
              role="radiogroup"
              aria-label="Jenis debitur"
              className="grid gap-2 sm:grid-cols-3"
            >
              {(Object.keys(KLASIK_DEBTOR_TYPES) as KlasikDebtorType[]).map(
                (id) => (
                  <SettingsRadioCard
                    key={id}
                    name="klasik-debtor-type"
                    title={KLASIK_DEBTOR_TYPES[id]}
                    meta={id}
                    selected={debtorType === id}
                    onSelect={() => update({ debtorType: id })}
                  />
                ),
              )}
            </div>
            <p className="text-label text-fg2">
              Nomor pendaftaran:{" "}
              <span className="font-semibold text-foreground tabular-nums">
                {item
                  ? klasikRegistration(draft, item.number, item.createdAt)
                  : "dibuat saat disimpan"}
              </span>
            </p>
            {draft.channel === "WI" && (
              <p className="text-label text-fg2">
                Kasus Walk-in bisa disiapkan, tetapi belum dipakai: latihan
                Walk-in saat ini berupa pengisian formulir.
              </p>
            )}
          </SettingsSection>
          <SettingsDivider />
          <SettingsSection
            id="klasik-data"
            title={DATA_TITLES[debtorType]}
            description="Semua isian wajib diisi dengan data fiktif. NIK dan NPWP diawali 99, telepon 0800, email @example.com."
            action={
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  update({ data: { ...draft.data, ...fakeData(debtorType) } })
                }
                className="min-h-[44px] shrink-0"
              >
                Isi data fiktif
              </Button>
            }
          >
            <CaseDataFields
              draft={draft}
              errors={errors}
              container={container}
              onChange={(data) => update({ data: { ...draft.data, ...data } })}
            />
          </SettingsSection>
          <SettingsDivider />
          <SettingsSection
            id="klasik-documents"
            title="Foto dan dokumen"
            description="Opsional. Slot yang kosong memakai ilustrasi. Jangan mengunggah KTP, foto, atau dokumen milik konsumen asli."
          >
            <CaseDocuments
              type={debtorType}
              documents={active.documents}
              urls={documentUrls}
              busySlot={busy}
              disabled={busy !== null}
              error={uploadError}
              onPick={(slot, file) => void upload(slot, file)}
              onRemove={(slot) =>
                update({ documents: { ...draft.documents, [slot]: undefined } })
              }
            />
            <p className="text-caption text-fg2">
              JPG, PNG, atau WebP; dokumen juga boleh PDF. Paling besar 5 MB.
            </p>
          </SettingsSection>
          <SettingsDivider />
          <SettingsSection
            id="klasik-case-irregularities"
            title="Kejanggalan"
            description="Ilustrasi, dokumen, dan hasil Dukcapil mengikuti pilihan ini. Kosongkan bila permohonannya layak disetujui."
          >
            <div className="grid gap-2 sm:grid-cols-2">
              {klasikIrregularities(debtorType).map(
                ([id, { label, reason }]) => (
                  <KlasikCheckCard
                    key={id}
                    title={label}
                    description={reason}
                    checked={draft.irregularities.includes(id)}
                    onChange={() =>
                      update({
                        irregularities: toggled(draft.irregularities, id),
                      })
                    }
                  />
                ),
              )}
            </div>
            {conflict && (
              <p
                id={CONFLICT_ID}
                tabIndex={-1}
                role="alert"
                className="text-label text-destructive-text outline-none"
              >
                {conflict}
              </p>
            )}
            {rejected && slots.length > 0 && (
              <p className="text-label text-fg2">
                Berkas yang diunggah tampil apa adanya, jadi kejanggalannya
                harus sudah terlihat di berkas itu. Cek lewat pratinjau.
              </p>
            )}
          </SettingsSection>
          <SettingsDivider />
          <SettingsSection
            id="klasik-answer"
            title="Kunci jawaban"
            description="Terisi otomatis dari kejanggalan dengan alasan resmi iDebKu. Tidak tampil saat peserta mengirim; dibuka saat pembahasan."
          >
            <div
              aria-live="polite"
              className="flex flex-col items-start gap-1.5 rounded-xl border border-border p-4 text-label"
            >
              <p className="flex items-center gap-2 text-body font-semibold">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    rejected ? "bg-destructive-text" : "bg-success",
                  )}
                />
                {rejected ? "Tolak" : "Setuju"}
              </p>
              {rejected && <p>Alasan: {key.reasons.join(", ")}</p>}
              {key.optional.length > 0 && (
                <p className="text-fg2">
                  Boleh ditambah: {key.optional.join(", ")}
                </p>
              )}
              <p className="text-fg2">{key.explanation}</p>
              <Button
                type="button"
                variant="outline"
                disabled={busy !== null}
                onClick={() => void openPreview()}
                className="mt-2 min-h-[44px]"
              >
                {busy === "preview" ? "Membuka…" : "Pratinjau di iDebKu"}
              </Button>
            </div>
            <KlasikField
              id={EXPLANATION_ID}
              label="Penjelasan sendiri (opsional)"
              error={errors.explanation}
              help="Menggantikan penjelasan otomatis di atas saat pembahasan."
            >
              <SettingsTextarea
                id={EXPLANATION_ID}
                rows={3}
                maxLength={1000}
                value={draft.explanation}
                onChange={(event) =>
                  update({ explanation: event.target.value })
                }
              />
            </KlasikField>
          </SettingsSection>
        </div>
      </SettingsItemEditor>
      {preview && (
        <KlasikPreviewDialog
          application={preview}
          container={container}
          onClose={() => setPreview(null)}
        />
      )}
    </>
  );
}

const isSlot = (action: string) =>
  action !== "save" && action !== "delete" && action !== "preview";
