import { useEffect, useReducer, useState, type ReactNode } from "react";
import type {
  KlasikCase,
  KlasikPackage,
  KlasikSettings,
  KlasikUploadedDocument,
} from "@trainers/types";
import {
  SettingsDialog,
  type SettingsDialogTab,
} from "@/components/settings/SettingsDialog";
import { Button } from "@/components/ui/button";
import StatePanel from "@/components/ui/state-panel";
import { apiErrorMessage } from "../../../../lib/api";
import { klasikApi } from "../../../../lib/klasik";
import { notify } from "../../../../lib/toast";
import { KlasikCaseEditor } from "./KlasikCaseEditor";
import { KlasikCaseList } from "./KlasikCaseList";
import { KlasikPackageEditor, KlasikPackageList } from "./KlasikPackages";

type SettingsState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; settings: KlasikSettings };
type SettingsEvent =
  | { type: "load" }
  | { type: "loaded"; settings: KlasikSettings }
  | { type: "failed"; message: string }
  | { type: "case-saved"; item: KlasikCase }
  | { type: "case-deleted"; id: string }
  | { type: "package-saved"; item: KlasikPackage }
  | { type: "package-deleted"; id: string }
  | { type: "uploaded"; document: KlasikUploadedDocument };

/** Ganti butir ber-`id` sama, atau tambahkan di akhir. */
const upsert = <T extends { id: string }>(items: T[], item: T) =>
  items.some(({ id }) => id === item.id)
    ? items.map((other) => (other.id === item.id ? item : other))
    : [...items, item];
const without = <T extends { id: string }>(items: T[], id: string) =>
  items.filter((item) => item.id !== id);

function changeSettings(
  settings: KlasikSettings,
  event: SettingsEvent,
): KlasikSettings {
  switch (event.type) {
    case "case-saved":
      return { ...settings, cases: upsert(settings.cases, event.item) };
    case "case-deleted":
      return {
        ...settings,
        cases: without(settings.cases, event.id),
        packages: settings.packages.map((item) => ({
          ...item,
          caseIds: item.caseIds.filter((id) => id !== event.id),
        })),
      };
    case "package-saved":
      return { ...settings, packages: upsert(settings.packages, event.item) };
    case "package-deleted":
      return { ...settings, packages: without(settings.packages, event.id) };
    case "uploaded":
      return {
        ...settings,
        documentUrls: {
          ...settings.documentUrls,
          [event.document.path]: event.document.url,
        },
      };
    default:
      return settings;
  }
}

function settingsReducer(
  state: SettingsState,
  event: SettingsEvent,
): SettingsState {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "loaded":
      return { status: "ready", settings: event.settings };
    case "failed":
      return { status: "failed", message: event.message };
    default:
      return state.status === "ready"
        ? { status: "ready", settings: changeSettings(state.settings, event) }
        : state;
  }
}

type Tab = "kasus" | "paket";
/** Editor yang terbuka; `item` kosong untuk butir baru. */
type Editor =
  | { kind: "case"; item: KlasikCase | null; dirty: boolean }
  | { kind: "package"; item: KlasikPackage | null; dirty: boolean };

/** Pengaturan KLASIK: tiap kasus dan paket langsung tersimpan untuk semua. */
export default function KlasikSettingsDialog({
  onClose,
}: {
  onClose: () => void;
}) {
  const [state, dispatch] = useReducer(settingsReducer, { status: "loading" });
  const [loadCount, setLoadCount] = useState(0);
  const [tab, setTab] = useState<Tab>("kasus");
  const [editor, setEditor] = useState<Editor | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    klasikApi.settings().then(
      (settings) => current && dispatch({ type: "loaded", settings }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "failed",
          message: apiErrorMessage(error, "Kasus belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [loadCount]);

  const openEditor = (next: Editor) => {
    setSaved(null);
    setEditor(next);
  };
  const closeEditor = (event?: SettingsEvent, message?: string) => {
    if (event) dispatch(event);
    setSaved(message ?? null);
    setEditor(null);
  };
  const markDirty = () =>
    setEditor((current) => current && { ...current, dirty: true });
  const toggle = async (item: KlasikCase) => {
    setTogglingId(item.id);
    try {
      dispatch({
        type: "case-saved",
        item: await klasikApi.setCaseActive(item.id, !item.isActive),
      });
    } catch (error) {
      notify.error(apiErrorMessage(error, "Kasus belum berubah. Coba lagi."));
    } finally {
      setTogglingId(null);
    }
  };

  const whenReady = (
    render: (settings: KlasikSettings) => ReactNode,
  ): ReactNode => {
    if (state.status === "loading")
      return <StatePanel type="loading" compact title="Memuat kasus…" />;
    if (state.status === "failed")
      return (
        <StatePanel
          type="error"
          compact
          title={state.message}
          action={
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                dispatch({ type: "load" });
                setLoadCount((count) => count + 1);
              }}
              className="min-h-[44px]"
            >
              Coba lagi
            </Button>
          }
        />
      );
    return render(state.settings);
  };

  const { cases = [], packages = [] } =
    state.status === "ready" ? state.settings : {};
  const tabs: SettingsDialogTab<Tab>[] = [
    {
      id: "kasus",
      label: "Kasus",
      current: `${cases.filter(({ isActive }) => isActive).length} aktif`,
      render: (container) =>
        whenReady((settings) =>
          editor?.kind === "case" ? (
            <KlasikCaseEditor
              item={editor.item}
              documentUrls={settings.documentUrls}
              isDirty={editor.dirty}
              container={container}
              onDirty={markDirty}
              onUploaded={(document) =>
                dispatch({ type: "uploaded", document })
              }
              onSaved={(item) =>
                closeEditor({ type: "case-saved", item }, "Kasus tersimpan.")
              }
              onDeleted={(id) =>
                closeEditor({ type: "case-deleted", id }, "Kasus dihapus.")
              }
              onClose={() => closeEditor()}
            />
          ) : (
            <KlasikCaseList
              cases={settings.cases}
              togglingId={togglingId}
              container={container}
              onToggle={(item) => void toggle(item)}
              onEdit={(item) =>
                openEditor({ kind: "case", item, dirty: false })
              }
              onAdd={() =>
                openEditor({ kind: "case", item: null, dirty: false })
              }
            />
          ),
        ),
    },
    {
      id: "paket",
      label: "Paket",
      current: `${packages.length} paket`,
      render: (container) =>
        whenReady((settings) =>
          editor?.kind === "package" ? (
            <KlasikPackageEditor
              item={editor.item}
              cases={settings.cases}
              isDirty={editor.dirty}
              container={container}
              onDirty={markDirty}
              onSaved={(item) =>
                closeEditor({ type: "package-saved", item }, "Paket tersimpan.")
              }
              onDeleted={(id) =>
                closeEditor({ type: "package-deleted", id }, "Paket dihapus.")
              }
              onClose={() => closeEditor()}
            />
          ) : (
            <KlasikPackageList
              packages={settings.packages}
              cases={settings.cases}
              onEdit={(item) =>
                openEditor({ kind: "package", item, dirty: false })
              }
              onAdd={() =>
                openEditor({ kind: "package", item: null, dirty: false })
              }
            />
          ),
        ),
    },
  ];

  return (
    <SettingsDialog
      isOpen
      title="Pengaturan KLASIK"
      description="Berlaku untuk latihan yang dimulai berikutnya."
      tabs={tabs}
      activeTab={tab}
      onTabChange={(next) => {
        setSaved(null);
        setTab(next);
      }}
      editorOpen={editor !== null}
      isSaving={false}
      saveError={null}
      itemSaved={saved}
      hasUnsavedChanges={editor?.dirty ?? false}
      onDiscard={() => setEditor(null)}
      onClose={onClose}
    />
  );
}
