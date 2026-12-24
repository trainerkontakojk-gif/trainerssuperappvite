import { useState } from "react";
import { KETIK_PROMPT_LIMITS, type KetikScenario } from "@trainers/types";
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
import { KetikScenarioImages } from "./KetikScenarioImages";
import { normalizeKetikScenarioDraft } from "./ketikDraftNormalizers";
import type { PersistKetikItem } from "./useKetikSettingsDraft";

const SCRIPT_PLACEHOLDER = `Contoh format 1 - Dialog:
Agent: Selamat pagi, ada yang bisa saya bantu?
Konsumen: Mas saya ada masalah transaksi.

Contoh format 2 - Alur:
Awal:
- Konsumen membuka chat dengan nada panik.`;

interface KetikScenarioEditorProps {
  /** Tempat dropdown dan konfirmasi dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  scenarios: KetikScenario[];
  scenarioForm: ReturnType<typeof useCrudForm<KetikScenario>>;
  persistItem: PersistKetikItem;
  isSaving: boolean;
}

export function KetikScenarioEditor({
  container,
  scenarios,
  scenarioForm,
  persistItem,
  isSaving,
}: KetikScenarioEditorProps) {
  const { draft, editingId, setDraft } = scenarioForm;
  const [pendingReads, setPendingReads] = useState(0);
  const description = draft.description || "";
  const categories = Array.from(
    new Set(scenarios.map(({ category }) => category).filter(Boolean)),
  );

  const save = async () => {
    const item = scenarioForm.toItem(
      scenarios,
      normalizeKetikScenarioDraft(draft),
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
        pendingReads > 0 ||
        !draft.title?.trim() ||
        !description.trim() ||
        !draft.category?.trim()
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
            id="ketik-scenario-title"
            required
          >
            <SettingsInput
              className="min-h-[44px]"
              id="ketik-scenario-title"
              required
              placeholder="Contoh: Gagal transfer"
              value={draft.title || ""}
              onChange={(event) => setDraft({ title: event.target.value })}
            />
          </SettingsField>
          <SettingsCategoryField
            id="ketik-scenario-category"
            value={draft.category || ""}
            categories={categories}
            onChange={(category) => setDraft({ category })}
            container={container}
          />
        </div>
        <SettingsField
          label="Deskripsi skenario"
          id="ketik-scenario-description"
          required
        >
          <SettingsTextarea
            id="ketik-scenario-description"
            required
            rows={3}
            placeholder="Ceritakan apa yang dialami konsumen. AI memakai ini untuk memerankan konsumen."
            value={description}
            maxLength={KETIK_PROMPT_LIMITS.scenarioDescription}
            aria-describedby="ketik-scenario-description-counter"
            onChange={(event) => setDraft({ description: event.target.value })}
          />
          <p
            id="ketik-scenario-description-counter"
            className="text-caption text-muted-foreground"
          >
            {description.length.toLocaleString("id-ID")} /{" "}
            {KETIK_PROMPT_LIMITS.scenarioDescription.toLocaleString("id-ID")}
          </p>
        </SettingsField>
        <SettingsScriptField
          id="ketik-scenario-script"
          label="Alur chat"
          value={draft.script || ""}
          onChange={(script) => setDraft({ script })}
          placeholder={SCRIPT_PLACEHOLDER}
        />
        <KetikScenarioImages
          form={scenarioForm}
          pendingReads={pendingReads}
          onPendingReadsChange={(delta) =>
            setPendingReads((count) => count + delta)
          }
        />
      </div>
    </SettingsItemEditor>
  );
}
