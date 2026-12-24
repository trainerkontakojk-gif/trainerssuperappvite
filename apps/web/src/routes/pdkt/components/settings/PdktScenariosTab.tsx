import React, { useEffect, useRef, useState } from "react";
import type { PdktScenario } from "@trainers/types";
import { ConfirmDialog } from "../../../../components/ConfirmDialog";
import { useCrudForm } from "../../../../hooks/useCrudForm";
import { notify } from "../../../../lib/toast";
import { upsertById, type usePdktSettingsDraft } from "./usePdktSettingsDraft";
import {
  findInvalidPdktRecipientEmails,
  normalizePdktScenarioDraft,
} from "./pdktDraftNormalizers";
import { ScenarioList } from "./scenarios/ScenarioList";
import { ScenarioEditor } from "./scenarios/ScenarioEditor";
import {
  getScenarioCreationValidation,
  type ScenarioCreationMode,
  type ScenarioValidationErrorKey,
} from "./scenarios/ScenarioCreationValidation";

interface Props {
  /** Tempat dialog konfirmasi dirender (wadah dialog Pengaturan). */
  confirmContainer?: HTMLElement | null;
  scenarios: PdktScenario[];
  scenarioForm: ReturnType<typeof useCrudForm<PdktScenario>>;
  /** Perubahan daftar yang menunggu tombol Simpan (aktif/nonaktif). */
  onScenariosChange: (scenarios: PdktScenario[]) => void;
  /** Simpan atau hapus satu skenario langsung ke server. */
  persistItem: ReturnType<typeof usePdktSettingsDraft>["persistItem"];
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
  confirmContainer,
  scenarios,
  scenarioForm,
  onScenariosChange,
  persistItem,
  isSaving,
}: Props) {
  const [pendingConfirm, setPendingConfirm] = useState<
    { kind: "discard" } | { kind: "delete"; id: string } | null
  >(null);
  const [creationMode, setCreationMode] = useState<ScenarioCreationMode>("ai");
  const [newCategory, setNewCategory] = useState("");
  const [newCategoryMode, setNewCategoryMode] = useState(false);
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
  const category = (
    newCategoryMode ? newCategory : draft.category || ""
  ).trim();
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
    setNewCategory(editing?.category ?? "");
    setNewCategoryMode(
      Boolean(editing?.category) && !categories.includes(editing!.category),
    );
    if (editing) scenarioForm.openEdit(editing);
    else scenarioForm.openAdd();
  };

  const closeEditor = () => {
    resetEditorState();
    scenarioForm.close();
  };

  const cancel = () => {
    if (scenarioForm.isDirty(scenarios)) {
      setPendingConfirm({ kind: "discard" });
      return;
    }
    closeEditor();
  };

  const confirmPending = async () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.kind === "delete") {
      const { id } = pendingConfirm;
      const deleted = await persistItem(
        (current) => ({
          ...current,
          scenarios: current.scenarios.filter((scenario) => scenario.id !== id),
        }),
        "Skenario dihapus.",
      );
      if (deleted) closeEditor();
    } else {
      closeEditor();
    }
    setPendingConfirm(null);
  };

  const confirmDialog = (
    <ConfirmDialog
      open={pendingConfirm !== null}
      container={confirmContainer}
      {...(pendingConfirm?.kind === "discard"
        ? {
            title: "Buang perubahan skenario?",
            description: "Perubahan yang belum disimpan akan hilang.",
            cancelLabel: "Lanjut mengubah",
            confirmLabel: "Buang perubahan",
          }
        : {
            title: "Hapus skenario ini?",
            description:
              "Skenario langsung dihapus dan tidak bisa dikembalikan.",
            confirmLabel: "Hapus skenario",
          })}
      busy={isSaving}
      onConfirm={() => void confirmPending()}
      onCancel={() => setPendingConfirm(null)}
    />
  );

  const saveScenario = async () => {
    if (pendingAttachmentReads > 0) return;
    // Urutan sesuai tampilan editor: judul, kategori, isi kasus, lalu email
    // identitas di Opsi tambahan.
    const fields: Array<[ErrorKey, string]> = [
      ["title", "scenario-title"],
      [
        "category",
        newCategoryMode ? "scenario-category-new" : "scenario-category",
      ],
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
    const { editingId } = scenarioForm;
    const item = scenarioForm
      .save(scenarios, normalized)
      .find((scenario, index) =>
        editingId ? scenario.id === editingId : index === scenarios.length,
      );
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
    const editingId = scenarioForm.editingId;
    return (
      <>
        <ScenarioEditor
          isNew={!editingId}
          draft={draft}
          onDraftChange={(updates) => scenarioForm.setDraft(updates)}
          creationMode={creationMode}
          onModeChange={setCreationMode}
          categories={categories}
          newCategory={newCategory}
          newCategoryMode={newCategoryMode}
          onNewCategoryChange={setNewCategory}
          onNewCategoryModeChange={setNewCategoryMode}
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
          onCancel={cancel}
          onSave={() => void saveScenario()}
          isSaving={isSaving}
          onDelete={
            editingId
              ? () => setPendingConfirm({ kind: "delete", id: editingId })
              : undefined
          }
          dropdownContainer={confirmContainer}
        />
        {confirmDialog}
      </>
    );
  }

  const setAllActive = (isActive: boolean) =>
    onScenariosChange(scenarios.map((scenario) => ({ ...scenario, isActive })));

  return (
    <ScenarioList
      dropdownContainer={confirmContainer}
      scenarios={scenarios}
      onSelectAll={() => setAllActive(true)}
      onUnselectAll={() => setAllActive(false)}
      onToggleScenario={(id) =>
        onScenariosChange(
          scenarios.map((scenario) =>
            scenario.id === id
              ? { ...scenario, isActive: !scenario.isActive }
              : scenario,
          ),
        )
      }
      onEdit={openEditor}
      onAdd={() => openEditor(null)}
    />
  );
}
