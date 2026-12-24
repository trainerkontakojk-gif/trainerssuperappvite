import type React from "react";
import { PDKT_PROMPT_INPUT_LIMITS, type PdktScenario } from "@trainers/types";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "@/components/settings/SettingsPrimitives";
import { SettingsCategoryField } from "@/components/settings/SettingsScenarioFields";
import { SettingsItemEditor } from "@/components/settings/SettingsItemEditor";
import { ScenarioAttachments } from "./ScenarioAttachments";
import { ScenarioModeField } from "./ScenarioModeField";
import { ScenarioRecipientsField } from "./ScenarioRecipientsField";
import { ScenarioTemplateField } from "./ScenarioTemplateField";
import type {
  ScenarioCreationMode,
  ScenarioValidationErrorKey,
} from "./ScenarioCreationValidation";
import { getReplyDirection } from "./replyDirections";

type IdentityKey = "name" | "bodyName" | "email" | "city";

interface Props {
  isNew: boolean;
  isDirty: boolean;
  draft: Partial<PdktScenario>;
  onDraftChange: (updates: Partial<PdktScenario>) => void;
  creationMode: ScenarioCreationMode;
  onModeChange: (mode: ScenarioCreationMode) => void;
  categories: string[];
  /** Pesan galat yang sudah boleh tampil (setelah pengguna mencoba menyimpan). */
  errors: Partial<Record<ScenarioValidationErrorKey, string>>;
  advancedOpen: boolean;
  onAdvancedOpenChange: (open: boolean) => void;
  onIdentityChange: (key: IdentityKey, value: string) => void;
  attachments: {
    onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
    onRemove: (index: number) => void;
    fileInputRef: React.RefObject<HTMLInputElement | null>;
    pendingReads: number;
  };
  onClose: () => void;
  onSave: () => void;
  isSaving: boolean;
  onDelete: () => Promise<boolean>;
  /** Tempat dropdown dan konfirmasi dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
}

function SectionHeading({
  id,
  number,
  title,
  description,
}: {
  id: string;
  number: number;
  title: string;
  description?: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-caption font-bold text-primary-foreground"
        >
          {number}
        </span>
        <h4 id={id} className="text-[15px] font-semibold text-foreground">
          {title}
        </h4>
      </div>
      {description && (
        <p className="pl-[34px] text-label leading-5 text-fg2">{description}</p>
      )}
    </div>
  );
}

/**
 * Editor skenario PDKT satu halaman: kasus, arah balasan, dan kunci jawaban
 * tampil bersamaan; identitas khusus dan lampiran ada di "Opsi tambahan".
 */
export function ScenarioEditor({
  isNew,
  isDirty,
  draft,
  onDraftChange,
  creationMode,
  onModeChange,
  categories,
  errors,
  advancedOpen,
  onAdvancedOpenChange,
  onIdentityChange,
  attachments,
  onClose,
  onSave,
  isSaving,
  onDelete,
  container,
}: Props) {
  const hiddenOjkRequest = getReplyDirection(draft) === "ojk_request_in_body";
  const descriptionLength = (draft.description || "").length;

  return (
    <SettingsItemEditor
      id="scenario-form"
      noun="skenario"
      isNew={isNew}
      isDirty={isDirty}
      saveDisabled={attachments.pendingReads > 0}
      isSaving={isSaving}
      onSave={onSave}
      onDelete={onDelete}
      onClose={onClose}
      container={container}
    >
      <div className="flex max-w-3xl flex-col gap-7">
        <section
          aria-labelledby="scenario-section-case"
          className="flex flex-col gap-4"
        >
          <SectionHeading id="scenario-section-case" number={1} title="Kasus" />
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
            <SettingsField
              label="Judul skenario"
              id="scenario-title"
              required
              error={errors.title}
            >
              <SettingsInput
                className="min-h-[44px]"
                id="scenario-title"
                required
                value={draft.title || ""}
                placeholder="Contoh: Pinjaman lunas tetapi masih ditagih"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={
                  errors.title ? "scenario-title-error" : undefined
                }
                onChange={(event) =>
                  onDraftChange({ title: event.target.value })
                }
              />
            </SettingsField>
            <SettingsCategoryField
              id="scenario-category"
              value={draft.category || ""}
              categories={categories}
              onChange={(category) => onDraftChange({ category })}
              error={errors.category}
              container={container}
            />
          </div>

          <ScenarioModeField value={creationMode} onChange={onModeChange} />

          {creationMode === "ai" ? (
            <SettingsField
              label="Ringkasan masalah"
              id="scenario-description"
              required
              error={errors.description}
            >
              <SettingsTextarea
                id="scenario-description"
                required
                rows={3}
                value={draft.description || ""}
                placeholder="Ceritakan apa yang dialami konsumen. AI memakai ini untuk menulis email."
                aria-invalid={Boolean(errors.description)}
                aria-describedby={[
                  "scenario-description-counter",
                  errors.description ? "scenario-description-error" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                maxLength={PDKT_PROMPT_INPUT_LIMITS.longText}
                onChange={(event) =>
                  onDraftChange({ description: event.target.value })
                }
              />
              <p
                id="scenario-description-counter"
                className="text-caption text-muted-foreground"
              >
                {descriptionLength.toLocaleString("id-ID")} /{" "}
                {PDKT_PROMPT_INPUT_LIMITS.longText.toLocaleString("id-ID")}
              </p>
            </SettingsField>
          ) : (
            <ScenarioTemplateField
              draft={draft}
              onDraftChange={onDraftChange}
              error={errors.manualEmail}
            />
          )}
        </section>

        <div aria-hidden="true" className="h-px bg-border" />

        <section
          aria-labelledby="scenario-section-direction"
          className="flex flex-col gap-4"
        >
          <SectionHeading
            id="scenario-section-direction"
            number={2}
            title="Arah balasan"
            description="Kepada siapa konsumen sebenarnya meminta jawaban? AI menelaah ini pada aspek Arah penerima. Peserta tidak melihat pilihan ini."
          />
          <ScenarioRecipientsField
            draft={draft}
            onDraftChange={onDraftChange}
            labelledBy="scenario-section-direction"
          />
        </section>

        <div aria-hidden="true" className="h-px bg-border" />

        <section
          aria-labelledby="scenario-section-answer"
          className="flex flex-col gap-3"
        >
          <SectionHeading
            id="scenario-section-answer"
            number={3}
            title="Kunci jawaban"
            description="Inti tindakan atau informasi yang wajib ada di balasan. AI memakainya untuk menelaah, tanpa pernah menampilkannya ke peserta."
          />
          <SettingsTextarea
            id="scenario-expected-answer"
            aria-label="Kunci jawaban"
            aria-describedby="scenario-expected-answer-hint"
            rows={4}
            maxLength={PDKT_PROMPT_INPUT_LIMITS.longText}
            value={draft.expectedAnswer || ""}
            placeholder="Contoh: minta bukti pelunasan, jelaskan OJK akan meneruskan pengaduan, dan sebutkan perkiraan waktu tindak lanjut."
            onChange={(event) =>
              onDraftChange({ expectedAnswer: event.target.value })
            }
          />
          <p
            id="scenario-expected-answer-hint"
            className="text-caption leading-[18px] text-muted-foreground"
          >
            {hiddenOjkRequest
              ? 'Untuk arah "minta bantuan OJK", tulis jawaban substansi sesuai standar, bukan sekadar ucapan terima kasih.'
              : "Tulis poin intinya saja. Redaksi peserta boleh berbeda selama maksudnya sama."}
          </p>
        </section>

        <details
          open={advancedOpen}
          onToggle={(event) => onAdvancedOpenChange(event.currentTarget.open)}
          className="rounded-xl border border-border"
        >
          <summary className="flex min-h-[44px] cursor-pointer items-center px-4 text-label font-medium text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            Opsi tambahan: identitas pengirim dan lampiran
          </summary>
          <div className="flex flex-col gap-6 border-t border-border p-4">
            <div className="flex flex-col gap-4">
              <div>
                <h4 className="text-label font-medium text-foreground">
                  Identitas pengirim khusus skenario ini
                </h4>
                <p className="mt-0.5 text-caption leading-relaxed text-muted-foreground">
                  Kosongkan untuk memakai pengaturan di tab Konsumen.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <SettingsField
                  label="Nama lengkap"
                  id="custom-sender-name"
                  optional
                >
                  <SettingsInput
                    className="min-h-[44px]"
                    id="custom-sender-name"
                    value={draft.identity?.name || ""}
                    onChange={(event) =>
                      onIdentityChange("name", event.target.value)
                    }
                  />
                </SettingsField>
                <SettingsField
                  label="Nama panggilan"
                  id="custom-body-name"
                  optional
                >
                  <SettingsInput
                    className="min-h-[44px]"
                    id="custom-body-name"
                    value={draft.identity?.bodyName || ""}
                    onChange={(event) =>
                      onIdentityChange("bodyName", event.target.value)
                    }
                  />
                </SettingsField>
                <SettingsField
                  label="Alamat email"
                  id="custom-email"
                  optional
                  error={errors.email}
                >
                  <SettingsInput
                    className="min-h-[44px]"
                    id="custom-email"
                    type="email"
                    value={draft.identity?.email || ""}
                    aria-invalid={Boolean(errors.email)}
                    aria-describedby={
                      errors.email ? "custom-email-error" : undefined
                    }
                    onChange={(event) =>
                      onIdentityChange("email", event.target.value)
                    }
                  />
                </SettingsField>
                <SettingsField label="Kota" id="custom-city" optional>
                  <SettingsInput
                    className="min-h-[44px]"
                    id="custom-city"
                    value={draft.identity?.city || ""}
                    onChange={(event) =>
                      onIdentityChange("city", event.target.value)
                    }
                  />
                </SettingsField>
              </div>
            </div>
            {attachments.pendingReads > 0 && (
              <p role="status" className="text-caption text-muted-foreground">
                Membaca lampiran…
              </p>
            )}
            <ScenarioAttachments
              attachmentImages={draft.attachmentImages || []}
              onUpload={attachments.onUpload}
              onRemove={attachments.onRemove}
              fileInputRef={attachments.fileInputRef}
            />
          </div>
        </details>
      </div>
    </SettingsItemEditor>
  );
}
