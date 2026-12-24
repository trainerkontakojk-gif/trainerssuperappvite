import React, { useEffect, useRef, useState } from "react";
import type { PdktScenario } from "@trainers/types";
import { SettingsScenarioList } from "../../../../components/settings/SettingsScenarioList";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import { notify } from "../../../../lib/toast";
import { upsertById } from "../../../../hooks/useSettingsDraft";
import type { PersistPdktItem } from "./usePdktSettingsDraft";
import {
  findInvalidPdktRecipientEmails,
  normalizePdktScenarioDraft,
} from "./pdktDraftNormalizers";
import { ScenarioDirection } from "./scenarios/ScenarioDirection";
import { ScenarioEditor } from "./scenarios/ScenarioEditor";
import {
  getScenarioCreationValidation,
  type ScenarioCreationMode,
  type ScenarioValidationErrorKey,
} from "./scenarios/ScenarioCreationValidation";

interface Props {
  /** Tempat dropdown dan konfirmasi dirender (wadah dialog Pengaturan). */
  container?: HTMLElement | null;
  scenarios: PdktScenario[];
  scenarioForm: ReturnType<typeof useCrudForm<PdktScenario>>;
  /** Perubahan daftar yang menunggu tombol Simpan (aktif/nonaktif). */
  onScenariosChange: (scenarios: PdktScenario[]) => void;
  /** Simpan atau hapus satu skenario langsung ke server. */
  persistItem: PersistPdktItem;
  isSaving: boolean;
}

type ErrorKey = ScenarioValidationErrorKey;

function focusField(id: string) {
  window.setTimeout(() => {
    const element = document.getElementById(id) as HTMLElement | null;
    element?.focus();
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 0);
}

function inferScenarioCreationMode(
  scenario: PdktScenario,
): ScenarioCreationMode {
  return scenario.alwaysUseSampleEmail ? "manual" : "ai";
}

export function PdktScenariosTab({
  container,
  scenarios,
  scenarioForm,
  onScenariosChange,
  persistItem,
  isSaving,
}: Props) {
  const [creationMode, setCreationMode] = useState<ScenarioCreationMode>("ai");
  const [attempted, setAttempted] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [pendingAttachmentReads, setPendingAttachmentReads] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const editorGenerationRef = useRef(0);
  const pendingAttachmentReadsRef = useRef(0);

  useEffect(() => {
    return () => {
      editorGenerationRef.current += 1;
    };
  }, []);

  const draft = scenarioForm.draft;
  const categories = Array.from(
    new Set(scenarios.map((scenario) => scenario.category).filter(Boolean)),
  );
  const category = (draft.category || "").trim();
  const { errors, manualEmailBody } = getScenarioCreationValidation({
    draft,
    category,
    creationMode,
  });
  const visibleErrors: Partial<Record<ErrorKey, string>> = attempted
    ? errors
    : {};

  const resetEditorState = () => {
    editorGenerationRef.current += 1;
    pendingAttachmentReadsRef.current = 0;
    setPendingAttachmentReads(0);
    setAttempted(false);
    setAdvancedOpen(false);
  };

  const openEditor = (editing: PdktScenario | null) => {
    resetEditorState();
    setCreationMode(editing ? inferScenarioCreationMode(editing) : "ai");
    if (editing) scenarioForm.openEdit(editing);
    else scenarioForm.openAdd();
  };

  const closeEditor = () => {
    resetEditorState();
    scenarioForm.close();
  };

  const saveScenario = async () => {
    if (pendingAttachmentReads > 0) return;
    // Urutan sesuai tampilan editor: judul, kategori, isi kasus, lalu email
    // identitas di Opsi tambahan.
    const fields: Array<[ErrorKey, string]> = [
      ["title", "scenario-title"],
      ["category", "scenario-category"],
      creationMode === "manual"
        ? ["manualEmail", "scenario-template-body"]
        : ["description", "scenario-description"],
      ["email", "custom-email"],
    ];
    const failing = fields.find(([key]) => errors[key]);
    const invalidRecipients = findInvalidPdktRecipientEmails(
      draft.recipientEmails,
    );
    if (failing || invalidRecipients.length) {
      setAttempted(true);
      if (errors.email) setAdvancedOpen(true);
      if (failing) {
        focusField(failing[1]);
      } else {
        const index = (draft.recipientEmails ?? []).findIndex((email) =>
          invalidRecipients.includes(email.trim().toLowerCase()),
        );
        focusField(`scenario-recipient-email-${Math.max(index, 0)}`);
      }
      return;
    }
    const normalized = normalizePdktScenarioDraft({
      ...draft,
      category,
      description:
        draft.description?.trim() ||
        (creationMode === "manual" ? manualEmailBody : ""),
      alwaysUseSampleEmail: creationMode === "manual",
    });
    const item = scenarioForm.toItem(scenarios, normalized);
    if (!item) return;
    const stored = await persistItem(
      (current) => ({
        ...current,
        scenarios: upsertById(current.scenarios, item),
      }),
      "Skenario tersimpan.",
    );
    if (stored) closeEditor();
  };

  const updateIdentity = (
    key: "name" | "bodyName" | "email" | "city",
    value: string,
  ) => {
    scenarioForm.setDraft({
      identity: { ...draft.identity, [key]: value },
    });
  };

  const uploadAttachment = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const readGeneration = editorGenerationRef.current;
    if (!file) {
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const isPdf =
      file.type === "application/pdf" ||
      file.name.toLowerCase().endsWith(".pdf");
    const isImage = file.type.startsWith("image/");
    if (!isImage && !isPdf) {
      notify.error("Format lampiran belum didukung. Gunakan gambar atau PDF.");
    } else if (file.size > (isPdf ? 2 * 1024 * 1024 : 500 * 1024)) {
      notify.error(
        isPdf
          ? "PDF terlalu besar. Ukuran maksimal 2 MB."
          : "Gambar terlalu besar. Ukuran maksimal 500 KB.",
      );
    } else if ((draft.attachmentImages || []).length >= 5) {
      notify.warning("Maksimal 5 lampiran per skenario.");
    } else {
      const draftGeneration = scenarioForm.getDraftGeneration();
      const reader = new FileReader();
      let settled = false;
      pendingAttachmentReadsRef.current += 1;
      setPendingAttachmentReads(pendingAttachmentReadsRef.current);
      const finishRead = () => {
        if (settled) return;
        settled = true;
        if (editorGenerationRef.current === readGeneration) {
          pendingAttachmentReadsRef.current = Math.max(
            0,
            pendingAttachmentReadsRef.current - 1,
          );
          setPendingAttachmentReads(pendingAttachmentReadsRef.current);
        }
      };
      const isCurrentEditor = () =>
        editorGenerationRef.current === readGeneration &&
        scenarioForm.getDraftGeneration() === draftGeneration &&
        scenarioForm.isOpen;
      reader.onloadend = () => {
        if (settled) return;
        if (!isCurrentEditor()) {
          finishRead();
          return;
        }
        if (typeof reader.result !== "string") {
          notify.error(
            `Berkas ${file.name} tidak bisa dibaca. Pilih ulang berkasnya.`,
          );
          finishRead();
          return;
        }
        scenarioForm.setDraft((previous) => {
          if ((previous.attachmentImages || []).length >= 5) {
            notify.warning("Maksimal 5 lampiran per skenario.");
            return {};
          }
          return {
            attachmentImages: [
              ...(previous.attachmentImages || []),
              reader.result as string,
            ],
          };
        });
        finishRead();
      };
      reader.onerror = () => {
        if (settled) return;
        if (isCurrentEditor()) {
          notify.error(
            `Berkas ${file.name} tidak bisa dibaca. Pilih ulang berkasnya.`,
          );
        }
        finishRead();
      };
      reader.readAsDataURL(file);
    }
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  if (scenarioForm.isOpen) {
    const { editingId } = scenarioForm;
    return (
      <ScenarioEditor
        isNew={!editingId}
        isDirty={scenarioForm.isDirty(scenarios)}
        draft={draft}
        onDraftChange={(updates) => scenarioForm.setDraft(updates)}
        creationMode={creationMode}
        onModeChange={setCreationMode}
        categories={categories}
        errors={visibleErrors}
        advancedOpen={advancedOpen}
        onAdvancedOpenChange={setAdvancedOpen}
        onIdentityChange={updateIdentity}
        attachments={{
          onUpload: uploadAttachment,
          onRemove: (index) =>
            scenarioForm.setDraft({
              attachmentImages: (draft.attachmentImages || []).filter(
                (_, current) => current !== index,
              ),
            }),
          fileInputRef,
          pendingReads: pendingAttachmentReads,
        }}
        onClose={closeEditor}
        onSave={() => void saveScenario()}
        isSaving={isSaving}
        onDelete={() =>
          persistItem(
            (current) => ({
              ...current,
              scenarios: current.scenarios.filter(
                (scenario) => scenario.id !== editingId,
              ),
            }),
            "Skenario dihapus.",
          )
        }
        container={container}
      />
    );
  }

  return (
    <SettingsScenarioList
      description="Kasus yang menjadi dasar email konsumen. Hanya skenario aktif yang bisa dipilih saat membuat email."
      container={container}
      scenarios={scenarios}
      onScenariosChange={onScenariosChange}
      onEdit={openEditor}
      onAdd={() => openEditor(null)}
      searchText={(scenario) => scenario.description}
      renderMeta={(scenario) => (
        <>
          <ScenarioDirection scenario={scenario} />
          <span className="whitespace-nowrap">
            {scenario.alwaysUseSampleEmail ? "Email tetap" : "Dibuat AI"}
          </span>
        </>
      )}
    />
  );
}
