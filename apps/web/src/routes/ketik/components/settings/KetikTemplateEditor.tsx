import type { KetikQuickTemplate } from "@trainers/types";
import { SettingsItemEditor } from "@/components/settings/SettingsItemEditor";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "@/components/settings/SettingsPrimitives";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import { notify } from "../../../../lib/toast";
import { normalizeKetikQuickTemplateDraft } from "./ketikDraftNormalizers";
import type {
  KetikSettingsDraft,
  KetikTemplateScope,
  PersistKetikItem,
} from "./useKetikSettingsDraft";

/** Bagian draft yang menyimpan tiap jenis template. */
const LAYER = {
  global: "globalQuickTemplates",
  personal: "personalQuickTemplates",
} as const satisfies Record<KetikTemplateScope, keyof KetikSettingsDraft>;

interface KetikTemplateEditorProps {
  container?: HTMLElement | null;
  scope: KetikTemplateScope;
  draft: KetikSettingsDraft;
  templateForm: ReturnType<typeof useCrudForm<KetikQuickTemplate>>;
  persistTemplate: PersistKetikItem;
  isSaving: boolean;
}

export function KetikTemplateEditor({
  container,
  scope,
  draft: settings,
  templateForm,
  persistTemplate,
  isSaving,
}: KetikTemplateEditorProps) {
  const { draft, editingId, setDraft } = templateForm;
  const layer = LAYER[scope];
  const templates = settings[layer];

  const editLayer = (
    edit: (templates: KetikQuickTemplate[]) => KetikQuickTemplate[],
    successMessage: string,
  ) =>
    persistTemplate(
      (current) => ({ ...current, [layer]: edit(current[layer]) }),
      successMessage,
    );

  const save = async () => {
    const normalized = normalizeKetikQuickTemplateDraft(draft);
    if (
      scope === "personal" &&
      settings.globalQuickTemplates.some(
        ({ keyword }) => keyword.trim().toLowerCase() === normalized.keyword,
      )
    ) {
      notify.warning(
        "Kata kunci ini sudah dipakai template standar. Pakai kata kunci lain.",
      );
      return;
    }
    const item = templateForm.toItem(templates, normalized);
    if (!item) return;
    const stored = await editLayer(
      (current) => upsertById(current, item),
      "Template tersimpan.",
    );
    if (stored) templateForm.close();
  };

  return (
    <SettingsItemEditor
      id="template-form"
      noun="template"
      titleNoun={scope === "global" ? "template standar" : "template pribadi"}
      deleteDescription={
        scope === "global"
          ? "Template langsung dihapus untuk semua pengguna KETIK dan tidak bisa dikembalikan."
          : undefined
      }
      container={container}
      isNew={!editingId}
      isDirty={templateForm.isDirty(templates)}
      isSaving={isSaving}
      saveDisabled={!draft.keyword?.trim() || !draft.content?.trim()}
      onSave={() => void save()}
      onDelete={() =>
        editLayer(
          (current) => current.filter(({ id }) => id !== editingId),
          "Template dihapus.",
        )
      }
      onClose={templateForm.close}
    >
      <div className="flex max-w-3xl flex-col gap-4">
        <SettingsField
          label="Kata kunci"
          id="ketik-template-keyword"
          required
          helperText="Ketik / lalu kata kunci ini di kotak chat. Tanpa spasi."
        >
          <div className="relative">
            <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-label font-semibold text-muted-foreground">
              /
            </span>
            <SettingsInput
              id="ketik-template-keyword"
              required
              className="min-h-[44px] pl-7"
              value={draft.keyword || ""}
              onChange={(event) =>
                setDraft({
                  keyword: event.target.value
                    .toLowerCase()
                    .replace(/\s+/g, "-"),
                })
              }
              placeholder="contoh: salam"
            />
          </div>
        </SettingsField>
        <SettingsField
          label="Isi template"
          id="ketik-template-content"
          required
          helperText={
            scope === "global"
              ? "Perubahan langsung berlaku untuk semua pengguna KETIK."
              : undefined
          }
        >
          <SettingsTextarea
            id="ketik-template-content"
            required
            className="min-h-32"
            rows={5}
            value={draft.content || ""}
            onChange={(event) => setDraft({ content: event.target.value })}
            placeholder="Pesan yang muncul saat kata kunci dipanggil"
          />
        </SettingsField>
      </div>
    </SettingsItemEditor>
  );
}
