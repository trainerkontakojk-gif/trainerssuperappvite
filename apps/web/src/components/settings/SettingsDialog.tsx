import { useState, type ReactNode } from "react";
import { Ellipsis, X } from "lucide-react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SETTINGS_EDITOR_TITLE_ID } from "./SettingsItemEditor";

export interface SettingsDialogTab<T extends string> {
  id: T;
  label: string;
  /** Pilihan yang sedang dipakai, tampil di bawah nama tab. */
  current: string;
  compact?: string;
  /** `container`: tempat merender dropdown dan konfirmasi di dalam dialog. */
  render: (container: HTMLElement | null) => ReactNode;
}

interface SettingsDialogProps<T extends string> {
  isOpen: boolean;
  title: string;
  description: string;
  tabs: readonly SettingsDialogTab<T>[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  /** Editor item memakai seluruh dialog: kepala, tab, dan kaki disembunyikan. */
  editorOpen: boolean;
  isSaving: boolean;
  saveError: string | null;
  itemSaved: string | null;
  hasUnsavedChanges: boolean;
  /** Kosong bila tiap item langsung tersimpan; kaki dialog tidak tampil. */
  onSave?: () => void;
  /** Buang draft lalu tutup. */
  onDiscard: () => void;
  onClose: () => void;
  resetDescription?: string;
  onReset?: () => Promise<void>;
}

/** Rangka dialog Pengaturan yang sama untuk KETIK, PDKT, Telefun, dan KLASIK. */
export function SettingsDialog<T extends string>({
  isOpen,
  title,
  description,
  tabs,
  activeTab,
  onTabChange,
  editorOpen,
  isSaving,
  saveError,
  itemSaved,
  hasUnsavedChanges,
  onSave,
  onDiscard,
  onClose,
  resetDescription = "",
  onReset,
}: SettingsDialogProps<T>) {
  const desktop = useMediaQuery("(min-width: 48rem)");
  const narrow = useMediaQuery("(max-width: 359px)");
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  // Konfirmasi tutup tanpa menyimpan atau pulihkan bawaan.
  const [pendingConfirm, setPendingConfirm] = useState<
    "close" | "reset" | null
  >(null);

  const closeWithoutSaving = () => {
    setPendingConfirm(null);
    onDiscard();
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
    await onReset?.();
    setPendingConfirm(null);
  };

  if (!isOpen) return null;

  const showUnsaved = hasUnsavedChanges && !isSaving;

  return (
    <div ref={setContainer} className="contents">
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open) requestClose();
        }}
      >
        <DialogContent
          container={container}
          showCloseButton={false}
          aria-busy={isSaving}
          aria-labelledby={
            editorOpen ? SETTINGS_EDITOR_TITLE_ID : "settings-modal-title"
          }
          className="w-[calc(100vw-2rem)] max-w-5xl sm:max-w-5xl flex h-[min(760px,calc(100dvh-2rem))] max-h-none min-h-0 flex-col gap-0 overflow-hidden bg-card p-0"
        >
          {editorOpen ? null : (
            <DialogHeader className="shrink-0 gap-1 border-b px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <DialogTitle
                    id="settings-modal-title"
                    className="font-display text-h3 font-bold tracking-tight sm:text-xl"
                  >
                    {title}
                  </DialogTitle>
                  <DialogDescription className="text-caption text-muted-foreground">
                    {description}
                  </DialogDescription>
                  <p
                    role="status"
                    className="text-caption font-medium text-foreground empty:hidden"
                  >
                    {itemSaved}
                  </p>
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
              if (value) onTabChange(value as T);
            }}
            orientation={desktop ? "vertical" : "horizontal"}
            // Editor mengunci isiannya sendiri dan tetap menampilkan status simpan.
            inert={isSaving && !editorOpen}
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
                className={cn(
                  "w-full shrink-0 justify-start gap-1 rounded-none p-2 md:p-3",
                  narrow && tabs.length === 4 && "grid! grid-cols-2",
                )}
              >
                {tabs.map((tab) => (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    className="h-auto min-h-[44px] min-w-0 flex-col items-start justify-center gap-0.5 px-2 py-2 text-left max-md:flex-1 max-md:px-1 max-md:after:hidden data-active:bg-background max-md:data-active:border-foreground/30 md:w-full md:flex-none md:px-3"
                  >
                    <span className="whitespace-nowrap max-md:text-caption">
                      {tab.label}
                    </span>{" "}
                    {/* Di HP lebar tab mengikuti namanya; hanya nilai ini yang boleh terpotong. */}
                    <span
                      title={tab.current}
                      className="w-full truncate text-caption font-normal text-fg2"
                    >
                      {desktop ? tab.current : (tab.compact ?? tab.current)}
                    </span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            {/* Tiap panel menggulir sendiri, jadi pindah tab selalu mulai dari atas. */}
            {tabs.map((tab) => (
              <TabsContent
                key={tab.id}
                value={tab.id}
                className={cn(
                  "min-h-0 min-w-0 flex-1",
                  editorOpen
                    ? "flex flex-col overflow-hidden"
                    : "overflow-y-auto px-5 py-6 sm:px-6",
                )}
              >
                {tab.render(container)}
              </TabsContent>
            ))}
          </Tabs>

          {editorOpen || !onSave ? null : (
            <DialogFooter className="mx-0 mb-0 shrink-0 flex-row flex-wrap items-center gap-2 rounded-none border-0 border-t border-border bg-muted/20 px-5 py-3 sm:justify-start sm:px-6">
              {saveError && (
                <p
                  role="alert"
                  className="order-first w-full text-label text-destructive-text"
                >
                  {saveError}
                </p>
              )}
              {desktop ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setPendingConfirm("reset")}
                  disabled={isSaving}
                  className="-ml-2.5 min-h-[44px] px-2.5 text-fg2"
                >
                  Pulihkan bawaan
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    disabled={isSaving}
                    render={
                      <Button
                        variant="ghost"
                        type="button"
                        aria-label="Tindakan lainnya"
                        className="size-[44px] -ml-2"
                      />
                    }
                  >
                    <Ellipsis aria-hidden="true" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    <DropdownMenuItem
                      className="min-h-[44px]"
                      onClick={() => setPendingConfirm("reset")}
                    >
                      Pulihkan bawaan
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              {showUnsaved && (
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
                  "flex gap-2 max-sm:ml-auto",
                  !showUnsaved && "ml-auto",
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
                  onClick={onSave}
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
            container={container}
            title="Tutup tanpa menyimpan?"
            description="Perubahan yang belum disimpan akan hilang."
            cancelLabel="Lanjut mengubah"
            confirmLabel="Buang perubahan"
            onConfirm={closeWithoutSaving}
            onCancel={() => setPendingConfirm(null)}
          />
          <ConfirmDialog
            open={pendingConfirm === "reset"}
            container={container}
            title="Pulihkan pengaturan bawaan?"
            description={resetDescription}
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
}
