import { SettingsItemEditor } from "@/components/settings/SettingsItemEditor";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "@/components/settings/SettingsPrimitives";
import {
  SettingsCategoryField,
  SettingsScriptField,
} from "@/components/settings/SettingsScenarioFields";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import type { TelefunScenario } from "../../telefunSettings";
import { normalizeTelefunScenarioDraft } from "./telefunDraftNormalizers";
import type { PersistTelefunItem } from "./useTelefunSettingsDraft";

const SCRIPT_PLACEHOLDER = `Contoh format 1 - Dialog:
Agent: Selamat pagi, ada yang bisa saya bantu?
Konsumen: Mas saya ada masalah transaksi.

Contoh format 2 - Alur:
Awal:
- Konsumen membuka telepon dengan nada panik.`;

interface TelefunScenarioEditorProps {
  /** Tempat dropdown dan konfirmasi dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  scenarios: TelefunScenario[];
  scenarioForm: ReturnType<typeof useCrudForm<TelefunScenario>>;
  persistItem: PersistTelefunItem;
  isSaving: boolean;
}

export function TelefunScenarioEditor({
  container,
  scenarios,
  scenarioForm,
  persistItem,
  isSaving,
}: TelefunScenarioEditorProps) {
  const { draft, editingId, setDraft } = scenarioForm;
  const instruction = draft.instruction || "";
  const categories = Array.from(
    new Set(scenarios.flatMap(({ category }) => (category ? [category] : []))),
  );

  const save = async () => {
    const item = scenarioForm.toItem(
      scenarios,
      normalizeTelefunScenarioDraft(draft),
    );
    if (!item) return;
    const stored = await persistItem(
      (current) => ({
        ...current,
        scenarios: upsertById(current.scenarios, item),
      }),
      "Skenario tersimpan.",
    );
    if (stored) scenarioForm.close();
  };

  return (
    <SettingsItemEditor
      id="scenario-form"
      noun="skenario"
      container={container}
      isNew={!editingId}
      isDirty={scenarioForm.isDirty(scenarios)}
      isSaving={isSaving}
      saveDisabled={
        !draft.title?.trim() || !instruction.trim() || !draft.category?.trim()
      }
      onSave={() => void save()}
      onDelete={() =>
        persistItem(
          (current) => ({
            ...current,
            scenarios: current.scenarios.filter(({ id }) => id !== editingId),
          }),
          "Skenario dihapus.",
        )
      }
      onClose={scenarioForm.close}
    >
      <div className="flex max-w-3xl flex-col gap-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_220px]">
          <SettingsField
            label="Judul skenario"
            id="telefun-scenario-title"
            required
          >
            <SettingsInput
              className="min-h-[44px]"
              id="telefun-scenario-title"
              required
              placeholder="Contoh: Gagal transfer"
              value={draft.title || ""}
              onChange={(event) => setDraft({ title: event.target.value })}
            />
          </SettingsField>
          <SettingsCategoryField
            id="telefun-scenario-category"
            value={draft.category || ""}
            categories={categories}
            onChange={(category) => setDraft({ category })}
            container={container}
          />
        </div>
        <SettingsField
          label="Deskripsi skenario"
          id="telefun-scenario-instruction"
          required
        >
          <SettingsTextarea
            id="telefun-scenario-instruction"
            required
            rows={3}
            placeholder="Tulis masalah dan fakta yang diketahui konsumen, seperti tanggal, nominal, nama lembaga, dan urutan kejadian."
            value={instruction}
            onChange={(event) => setDraft({ instruction: event.target.value })}
          />
        </SettingsField>
        <SettingsScriptField
          id="telefun-scenario-script"
          label="Alur panggilan"
          value={draft.script || ""}
          onChange={(script) => setDraft({ script })}
          placeholder={SCRIPT_PLACEHOLDER}
        />
      </div>
    </SettingsItemEditor>
  );
}
