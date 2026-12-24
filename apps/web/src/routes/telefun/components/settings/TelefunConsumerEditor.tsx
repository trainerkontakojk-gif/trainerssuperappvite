import { SettingsCharacterEditor } from "@/components/settings/SettingsCharacterEditor";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import {
  ConsumerDifficulty,
  type TelefunConsumerType,
} from "../../telefunSettings";
import { normalizeTelefunConsumerDraft } from "./telefunDraftNormalizers";
import type { PersistTelefunItem } from "./useTelefunSettingsDraft";

const DIFFICULTY_OPTIONS = [
  { value: ConsumerDifficulty.Easy, label: "Mudah: konsumen sopan" },
  { value: ConsumerDifficulty.Medium, label: "Sedang: nada netral" },
  { value: ConsumerDifficulty.Hard, label: "Sulit: marah atau kritis" },
] as const satisfies readonly { value: ConsumerDifficulty; label: string }[];

interface TelefunConsumerEditorProps {
  container?: HTMLElement | null;
  consumerTypes: TelefunConsumerType[];
  consumerForm: ReturnType<typeof useCrudForm<TelefunConsumerType>>;
  persistItem: PersistTelefunItem;
  isSaving: boolean;
}

export function TelefunConsumerEditor({
  container,
  consumerTypes,
  consumerForm,
  persistItem,
  isSaving,
}: TelefunConsumerEditorProps) {
  const { draft, editingId, setDraft } = consumerForm;

  const save = async () => {
    const item = consumerForm.toItem(
      consumerTypes,
      normalizeTelefunConsumerDraft({ ...draft, gender: "random" }),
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
        difficulty: draft.difficulty || ConsumerDifficulty.Medium,
      }}
      onDraftChange={setDraft}
      difficultyOptions={DIFFICULTY_OPTIONS}
      descriptionPlaceholder="Contoh: Bicara cepat, sering menyela, dan menaikkan suara saat kesal."
      onSave={() => void save()}
      onDelete={() =>
        persistItem(
          (current) => ({
            ...current,
            consumerTypes: current.consumerTypes.filter(
              ({ id }) => id !== editingId,
            ),
            preferredConsumerTypeId:
              current.preferredConsumerTypeId === editingId
                ? "random"
                : current.preferredConsumerTypeId,
          }),
          "Karakter dihapus.",
        )
      }
      // Panggilan butuh persona konsumen.
      deleteBlockedReason={
        consumerTypes.length <= 1
          ? "Minimal satu karakter konsumen harus ada."
          : undefined
      }
      onClose={consumerForm.close}
    />
  );
}
