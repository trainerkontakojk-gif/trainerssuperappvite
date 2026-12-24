import { useState } from "react";
import type { PdktConsumerType } from "@trainers/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import {
  SettingsField,
  SettingsInput,
  SettingsTextarea,
} from "@/components/settings/SettingsPrimitives";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { normalizePdktConsumerDraft } from "./pdktDraftNormalizers";
import { SettingsEditorShell } from "./SettingsEditorShell";
import { upsertById, type usePdktSettingsDraft } from "./usePdktSettingsDraft";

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
  persistItem: ReturnType<typeof usePdktSettingsDraft>["persistItem"];
  isSaving: boolean;
}

export function PdktConsumerEditor({
  container,
  consumerTypes,
  consumerForm,
  persistItem,
  isSaving,
}: PdktConsumerEditorProps) {
  const [pendingConfirm, setPendingConfirm] = useState<
    "discard" | "delete" | null
  >(null);
  const { draft, editingId, setDraft } = consumerForm;
  const complete = Boolean(draft.name?.trim() && draft.description?.trim());

  const save = async () => {
    const item = consumerForm
      .save(consumerTypes, normalizePdktConsumerDraft(draft))
      .find((consumer, index) =>
        editingId ? consumer.id === editingId : index === consumerTypes.length,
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

  const confirmPending = async () => {
    if (pendingConfirm === "delete") {
      const deleted = await persistItem(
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
      );
      if (deleted) consumerForm.close();
    } else {
      consumerForm.close();
    }
    setPendingConfirm(null);
  };

  return (
    <>
      <SettingsEditorShell
        id="consumer-form"
        title={editingId ? "Ubah karakter" : "Karakter baru"}
        backLabel="Semua karakter"
        saveLabel="Simpan karakter"
        saveDisabled={!complete}
        isSaving={isSaving}
        onSave={() => void save()}
        onCancel={() => {
          if (consumerForm.isDirty(consumerTypes)) setPendingConfirm("discard");
          else consumerForm.close();
        }}
        deletion={
          editingId
            ? {
                label: "Hapus karakter",
                onDelete: () => setPendingConfirm("delete"),
              }
            : undefined
        }
      >
        <div className="flex max-w-3xl flex-col gap-4">
          <SettingsField label="Nama karakter" id="consumer-name" required>
            <SettingsInput
              className="min-h-[44px]"
              id="consumer-name"
              required
              placeholder="Contoh: Konsumen yang menuntut jawaban cepat"
              value={draft.name || ""}
              onChange={(event) => setDraft({ name: event.target.value })}
            />
          </SettingsField>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <SettingsField
              label="Tingkat kesulitan"
              id="consumer-difficulty"
              required
            >
              <SettingsDropdown
                id="consumer-difficulty"
                label="Tingkat kesulitan"
                container={container}
                value={draft.difficulty || "Medium"}
                options={DIFFICULTY_OPTIONS}
                onValueChange={(difficulty) => setDraft({ difficulty })}
              />
            </SettingsField>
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
              placeholder="Contoh: Menuntut jawaban cepat, sering menyela, dan memakai huruf kapital."
              value={draft.description || ""}
              onChange={(event) =>
                setDraft({ description: event.target.value })
              }
            />
          </SettingsField>
        </div>
      </SettingsEditorShell>
      <ConfirmDialog
        open={pendingConfirm !== null}
        container={container}
        {...(pendingConfirm === "discard"
          ? {
              title: "Buang perubahan karakter?",
              description: "Perubahan yang belum disimpan akan hilang.",
              cancelLabel: "Lanjut mengubah",
              confirmLabel: "Buang perubahan",
            }
          : {
              title: "Hapus karakter ini?",
              description:
                "Karakter langsung dihapus dan tidak bisa dikembalikan.",
              confirmLabel: "Hapus karakter",
            })}
        busy={isSaving}
        onConfirm={() => void confirmPending()}
        onCancel={() => setPendingConfirm(null)}
      />
    </>
  );
}
