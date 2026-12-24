import type { KetikConsumerType } from "@trainers/types";
import { SettingsCharacterEditor } from "@/components/settings/SettingsCharacterEditor";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import { normalizeKetikConsumerDraft } from "./ketikDraftNormalizers";
import type { PersistKetikItem } from "./useKetikSettingsDraft";

const DIFFICULTY_OPTIONS = [
  { value: "Mudah", label: "Mudah: konsumen sopan" },
  { value: "Sedang", label: "Sedang: nada netral" },
  { value: "Sulit", label: "Sulit: marah atau kritis" },
] as const;

interface KetikConsumerEditorProps {
  container?: HTMLElement | null;
  consumerTypes: KetikConsumerType[];
  consumerForm: ReturnType<typeof useCrudForm<KetikConsumerType>>;
  persistItem: PersistKetikItem;
  isSaving: boolean;
}

export function KetikConsumerEditor({
  container,
  consumerTypes,
  consumerForm,
  persistItem,
  isSaving,
}: KetikConsumerEditorProps) {
  const { draft, editingId, setDraft } = consumerForm;

  const save = async () => {
    const item = consumerForm.toItem(
      consumerTypes,
      normalizeKetikConsumerDraft(draft),
    );
    if (!item) return;
    const stored = await persistItem(
      (current) => ({
        ...current,
        consumerTypes: upsertById(current.consumerTypes, item),
      }),
      "Karakter tersimpan.",
    );
    if (stored) consumerForm.close();
  };

  return (
    <SettingsCharacterEditor
      container={container}
      isNew={!editingId}
      isDirty={consumerForm.isDirty(consumerTypes)}
      isSaving={isSaving}
      draft={{
        name: draft.name || "",
        description: draft.description || "",
        difficulty: draft.difficulty || "Sedang",
      }}
      onDraftChange={setDraft}
      difficultyOptions={DIFFICULTY_OPTIONS}
      descriptionPlaceholder="Contoh: Membalas singkat, sering menyela, dan memakai huruf kapital saat kesal."
      onSave={() => void save()}
      onDelete={() =>
        persistItem(
          (current) => ({
            ...current,
            consumerTypes: current.consumerTypes.filter(
              ({ id }) => id !== editingId,
            ),
            activeConsumerTypeId:
              current.activeConsumerTypeId === editingId
                ? "random"
                : current.activeConsumerTypeId,
          }),
          "Karakter dihapus.",
        )
      }
      onClose={consumerForm.close}
    />
  );
}
