import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import {
  SettingsDropdown,
  type SettingsDropdownOption,
} from "./SettingsDropdown";
import { SettingsItemEditor } from "./SettingsItemEditor";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "./SettingsPrimitives";

interface CharacterDraft<D extends string> {
  name: string;
  description: string;
  difficulty: D;
}

interface SettingsCharacterEditorProps<D extends string> {
  draft: CharacterDraft<D>;
  onDraftChange: (patch: Partial<CharacterDraft<D>>) => void;
  difficultyOptions: readonly SettingsDropdownOption<D>[];
  descriptionPlaceholder: string;
  /** Isian khusus modul di samping tingkat kesulitan. */
  extraField?: ReactNode;
  isNew: boolean;
  isDirty: boolean;
  isSaving: boolean;
  onSave: () => void;
  onDelete: () => Promise<boolean>;
  deleteBlockedReason?: string;
  onClose: () => void;
  container?: HTMLElement | null;
}

/** Editor karakter konsumen yang sama untuk ketiga modul latihan. */
export function SettingsCharacterEditor<D extends string>({
  draft,
  onDraftChange,
  difficultyOptions,
  descriptionPlaceholder,
  extraField,
  container,
  ...editor
}: SettingsCharacterEditorProps<D>) {
  return (
    <SettingsItemEditor
      {...editor}
      id="consumer-form"
      noun="karakter"
      container={container}
      saveDisabled={!draft.name.trim() || !draft.description.trim()}
    >
      <div className="flex max-w-3xl flex-col gap-4">
        <SettingsField label="Nama karakter" id="consumer-name" required>
          <SettingsInput
            className="min-h-[44px]"
            id="consumer-name"
            required
            placeholder="Contoh: Konsumen yang menuntut jawaban cepat"
            value={draft.name}
            onChange={(event) => onDraftChange({ name: event.target.value })}
          />
        </SettingsField>
        <div
          className={cn(
            "grid grid-cols-1 gap-4",
            extraField && "md:grid-cols-2",
          )}
        >
          <SettingsField
            label="Tingkat kesulitan"
            id="consumer-difficulty"
            required
          >
            <SettingsDropdown
              id="consumer-difficulty"
              label="Tingkat kesulitan"
              container={container}
              value={draft.difficulty}
              options={difficultyOptions}
              onValueChange={(difficulty) => onDraftChange({ difficulty })}
              className={cn(!extraField && "sm:max-w-sm")}
            />
          </SettingsField>
          {extraField}
        </div>
        <SettingsField
          label="Deskripsi karakter"
          id="consumer-description"
          required
          helperText="Jelaskan perilaku karakter ini agar AI dapat menirunya."
        >
          <SettingsTextarea
            id="consumer-description"
            required
            rows={4}
            placeholder={descriptionPlaceholder}
            value={draft.description}
            onChange={(event) =>
              onDraftChange({ description: event.target.value })
            }
          />
        </SettingsField>
      </div>
    </SettingsItemEditor>
  );
}
