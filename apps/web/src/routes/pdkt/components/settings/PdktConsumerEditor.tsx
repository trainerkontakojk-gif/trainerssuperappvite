import type { PdktConsumerType } from "@trainers/types";
import { SettingsCharacterEditor } from "@/components/settings/SettingsCharacterEditor";
import {
  SettingsField,
  SettingsInput,
} from "@/components/settings/SettingsPrimitives";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import { normalizePdktConsumerDraft } from "./pdktDraftNormalizers";
import type { PersistPdktItem } from "./usePdktSettingsDraft";

const DIFFICULTY_OPTIONS = [
  { value: "Easy", label: "Mudah: konsumen sopan" },
  { value: "Medium", label: "Sedang: nada netral" },
  { value: "Hard", label: "Sulit: marah atau kritis" },
] as const;

interface PdktConsumerEditorProps {
  /** Tempat konfirmasi dan daftar dropdown dirender (wadah dialog). */
  container?: HTMLElement | null;
  consumerTypes: PdktConsumerType[];
  consumerForm: ReturnType<typeof useCrudForm<PdktConsumerType>>;
  persistItem: PersistPdktItem;
  isSaving: boolean;
}

export function PdktConsumerEditor({
  container,
  consumerTypes,
  consumerForm,
  persistItem,
  isSaving,
}: PdktConsumerEditorProps) {
  const { draft, editingId, setDraft } = consumerForm;

  const save = async () => {
    const item = consumerForm.toItem(
      consumerTypes,
      normalizePdktConsumerDraft(draft),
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
        difficulty: draft.difficulty || "Medium",
      }}
      onDraftChange={setDraft}
      difficultyOptions={DIFFICULTY_OPTIONS}
      descriptionPlaceholder="Contoh: Menuntut jawaban cepat, sering menyela, dan memakai huruf kapital."
      extraField={
        <SettingsField
          label="Gaya bicara"
          id="consumer-tone"
          helperText="Kata kunci gaya bahasa, misalnya ketus atau menuntut."
        >
          <SettingsInput
            className="min-h-[44px]"
            id="consumer-tone"
            placeholder="Contoh: ketus, menuntut"
            value={draft.tone || ""}
            onChange={(event) => setDraft({ tone: event.target.value })}
          />
        </SettingsField>
      }
      onSave={() => void save()}
      onDelete={() =>
        persistItem(
          (current) => ({
            ...current,
            consumerTypes: current.consumerTypes.filter(
              (consumer) => consumer.id !== editingId,
            ),
            globalConsumerTypeId:
              current.globalConsumerTypeId === editingId
                ? "random"
                : current.globalConsumerTypeId,
          }),
          "Karakter dihapus.",
        )
      }
      onClose={consumerForm.close}
    />
  );
}
