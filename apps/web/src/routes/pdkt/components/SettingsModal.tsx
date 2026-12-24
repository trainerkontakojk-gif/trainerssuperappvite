import React, { useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../../components/ui/tabs";
import { usePdktSettingsDraft } from "./settings/usePdktSettingsDraft";
import { PdktSystemTab } from "./settings/PdktSystemTab";
import { PdktScenariosTab } from "./settings/PdktScenariosTab";
import { PdktConsumersTab } from "./settings/PdktConsumersTab";
import { PdktConsumerEditor } from "./settings/PdktConsumerEditor";
import { SETTINGS_EDITOR_TITLE_ID } from "./settings/SettingsEditorShell";
import type { PdktScenario, PdktConsumerType } from "@trainers/types";
import {
  TEXT_MODELS,
  type PdktAppSettings as AppSettings,
} from "../pdktSettings";

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onSave: (newSettings: AppSettings) => Promise<void>;
  defaultScenarios: PdktScenario[];
  defaultConsumerTypes: PdktConsumerType[];
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onSave,
  defaultScenarios,
  defaultConsumerTypes,
}) => {
  const [dialogContainer, setDialogContainer] = useState<HTMLDivElement | null>(
    null,
  );
  // Konfirmasi tutup tanpa menyimpan atau pulihkan bawaan.
  const [pendingConfirm, setPendingConfirm] = useState<
    "close" | "reset" | null
  >(null);

  const {
    activeTab,
    setActiveTab,
    draft,
    updateDraft,
    scenarioForm,
    consumerForm,
    handleSave,
    persistItem,
    handleResetDefaults,
    hasUnsavedChanges,
    isSaving,
    discardUnsavedChanges,
  } = usePdktSettingsDraft({
    settings,
    isOpen,
    onSave,
    onClose,
    defaultScenarios,
    defaultConsumerTypes,
  });

  const closeWithoutSaving = () => {
    setPendingConfirm(null);
    discardUnsavedChanges();
    onClose();
  };

  const requestClose = () => {
    if (isSaving) return;
    if (hasUnsavedChanges) {
      setPendingConfirm("close");
      return;
    }
    closeWithoutSaving();
  };

  const confirmReset = async () => {
    await handleResetDefaults();
    setPendingConfirm(null);
  };

  if (!isOpen) return null;

  // Editor skenario dan karakter memakai seluruh dialog, sehingga kepala, tab,
  // dan kaki pengaturan disembunyikan selama editor terbuka.
  const editorOpen = scenarioForm.isOpen || consumerForm.isOpen;

  const activeScenarioCount = draft.scenarios.filter(
    (scenario) => scenario.isActive,
  ).length;
  const consumerName =
    draft.consumerTypes.find(
      (consumer) => consumer.id === draft.globalConsumerTypeId,
    )?.name ?? "Acak";
  const styleName =
    draft.writingStyleMode === "realistic" ? "realistis" : "rapi";
  const tabs = [
    {
      id: "scenarios" as const,
      label: "Skenario",
      current: `${activeScenarioCount} dari ${draft.scenarios.length} aktif`,
    },
    {
      id: "consumers" as const,
      label: "Konsumen",
      current: `${consumerName}, ${styleName}`,
    },
    {
      id: "system" as const,
      label: "AI & gambar",
      current:
        TEXT_MODELS.find((model) => model.id === draft.selectedModel)?.name ??
        draft.selectedModel,
    },
  ];

  // Tiap panel menggulir sendiri, jadi pindah tab selalu mulai dari atas.
  const panelClass = cn(
    "min-h-0 flex-1",
    editorOpen
      ? "flex flex-col overflow-hidden"
      : "overflow-y-auto px-5 py-6 sm:px-6",
  );

  return (
    <div ref={setDialogContainer} className="contents">
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent
          container={dialogContainer}
          showCloseButton={false}
          aria-labelledby={
            editorOpen ? SETTINGS_EDITOR_TITLE_ID : "settings-modal-title"
          }
          className="w-[calc(100vw-2rem)] max-w-5xl sm:max-w-5xl flex h-[min(760px,calc(100dvh-2rem))] max-h-none min-h-0 flex-col gap-0 overflow-hidden bg-card p-0"
        >
          {editorOpen ? null : (
            <DialogHeader className="shrink-0 gap-1 border-b px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="min-w-0">
                    <DialogTitle
                      id="settings-modal-title"
                      className="font-display text-h3 font-bold tracking-tight sm:text-xl"
                    >
                      Pengaturan PDKT
                    </DialogTitle>
                    <DialogDescription className="text-caption text-muted-foreground">
                      Berlaku untuk sesi berikutnya. Peserta tidak melihat
                      isinya.
                    </DialogDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  onClick={requestClose}
                  disabled={isSaving}
                  className="min-h-[44px] min-w-[44px]"
                  aria-label="Tutup pengaturan"
                >
                  <X data-icon="inline" />
                </Button>
              </div>
            </DialogHeader>
          )}

          <Tabs
            value={activeTab}
            onValueChange={(value) => {
              if (value) {
                setActiveTab(value as typeof activeTab);
              }
            }}
            orientation="vertical"
            className="min-h-0 flex-1 flex-col md:flex-row"
          >
            <div
              className={cn(
                "flex shrink-0 flex-col border-b bg-muted/20 md:w-60 md:border-r md:border-b-0",
                editorOpen && "hidden",
              )}
            >
              <TabsList
                variant="line"
                aria-label="Bagian pengaturan"
                className="w-full shrink-0 justify-start gap-1 rounded-none p-2 max-md:flex-row! md:p-3"
              >
                {tabs.map((tab) => (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    className="h-auto min-h-[44px] min-w-0 flex-col items-start justify-center gap-0.5 px-2.5 py-2 text-left max-md:flex-1 max-md:after:hidden data-active:bg-background max-md:data-active:border-foreground/30 md:w-full md:flex-none md:px-3"
                  >
                    <span className="max-w-full truncate">{tab.label}</span>{" "}
                    <span className="max-w-full truncate text-caption font-normal text-fg2">
                      {tab.current}
                    </span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsContent value="scenarios" className={panelClass}>
              <PdktScenariosTab
                confirmContainer={dialogContainer}
                scenarios={draft.scenarios}
                scenarioForm={scenarioForm}
                onScenariosChange={(scenarios) => updateDraft({ scenarios })}
                persistItem={persistItem}
                isSaving={isSaving}
              />
            </TabsContent>

            <TabsContent value="consumers" className={panelClass}>
              {consumerForm.isOpen ? (
                <PdktConsumerEditor
                  container={dialogContainer}
                  consumerTypes={draft.consumerTypes}
                  consumerForm={consumerForm}
                  persistItem={persistItem}
                  isSaving={isSaving}
                />
              ) : (
                <PdktConsumersTab
                  dropdownContainer={dialogContainer}
                  draft={draft}
                  onChange={updateDraft}
                  onAddConsumer={consumerForm.openAdd}
                  onEditConsumer={consumerForm.openEdit}
                />
              )}
            </TabsContent>

            <TabsContent value="system" className={panelClass}>
              <PdktSystemTab
                dropdownContainer={dialogContainer}
                selectedModel={draft.selectedModel}
                onModelChange={(selectedModel) =>
                  updateDraft({ selectedModel })
                }
                enableImageGeneration={draft.enableImageGeneration}
                onImageGenerationChange={(enableImageGeneration) =>
                  updateDraft({ enableImageGeneration })
                }
              />
            </TabsContent>
          </Tabs>

          {editorOpen ? null : (
            <DialogFooter className="mx-0 mb-0 shrink-0 flex-row flex-wrap items-center gap-3 rounded-none border-0 border-t border-border bg-muted/20 px-5 py-3 sm:justify-start sm:px-6">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setPendingConfirm("reset")}
                disabled={isSaving}
                className="-ml-2.5 min-h-[44px] px-2.5 text-fg2"
              >
                Pulihkan bawaan
              </Button>
              {hasUnsavedChanges && !isSaving && (
                // Di HP jadi baris sendiri di atas tombol, supaya tombol sebaris.
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 text-caption text-fg2 max-sm:order-first max-sm:w-full sm:ml-auto"
                >
                  <span
                    aria-hidden="true"
                    className="size-1.5 rounded-full bg-chart-orange"
                  />
                  Belum disimpan
                </span>
              )}
              <span
                className={cn(
                  "flex gap-3 max-sm:ml-auto",
                  !(hasUnsavedChanges && !isSaving) && "ml-auto",
                )}
              >
                <Button
                  type="button"
                  variant="outline"
                  onClick={requestClose}
                  disabled={isSaving}
                  className="min-h-[44px]"
                >
                  Tutup
                </Button>
                <Button
                  type="button"
                  onClick={handleSave}
                  disabled={isSaving || !hasUnsavedChanges}
                  className="min-h-[44px] px-5"
                >
                  {isSaving ? "Menyimpan…" : "Simpan"}
                </Button>
              </span>
            </DialogFooter>
          )}

          <ConfirmDialog
            open={pendingConfirm === "close"}
            container={dialogContainer}
            title="Tutup tanpa menyimpan?"
            description="Perubahan yang belum disimpan akan hilang."
            cancelLabel="Lanjut mengubah"
            confirmLabel="Buang perubahan"
            onConfirm={closeWithoutSaving}
            onCancel={() => setPendingConfirm(null)}
          />
          <ConfirmDialog
            open={pendingConfirm === "reset"}
            container={dialogContainer}
            title="Pulihkan pengaturan bawaan?"
            description="Skenario, karakter konsumen, identitas konsumen, gaya tulisan, dan model AI kembali ke bawaan dan langsung disimpan. Skenario dan karakter buatan Anda akan hilang."
            confirmLabel="Pulihkan bawaan"
            busy={isSaving}
            busyLabel="Memulihkan…"
            onConfirm={() => void confirmReset()}
            onCancel={() => setPendingConfirm(null)}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
};
