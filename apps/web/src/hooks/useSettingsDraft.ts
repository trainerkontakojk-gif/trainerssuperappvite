import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { notify } from "../lib/toast";

/** Satu-satunya status penyimpanan dialog Pengaturan. */
type SettingsSaveStatus =
  | { phase: "ready" }
  | { phase: "itemSaved"; message: string }
  | { phase: "saving" }
  | { phase: "failed"; message: string };

function reduceSave(
  status: SettingsSaveStatus,
  next: SettingsSaveStatus,
): SettingsSaveStatus {
  if (next.phase === "failed" && status.phase !== "saving") return status;
  if (next.phase === "saving" && status.phase === "saving") return status;
  return next;
}

export interface UseSettingsDraftOptions<S, D> {
  settings: S;
  isOpen: boolean;
  /** Bentuk yang diubah di dialog; juga dasar penanda "Belum disimpan". */
  toDraft: (settings: S) => D;
  toSettings: (settings: S, draft: D) => S;
  onSave: (next: S) => Promise<void>;
  onClose: () => void;
  errorMessage: (error: unknown) => string;
  /** Tutup semua editor; harus stabil antar-render. */
  closeEditors: () => void;
}

/** Ganti item dengan id yang sama, atau tambahkan di akhir. */
export function upsertById<T extends { id: string }>(items: T[], item: T): T[] {
  return items.some((current) => current.id === item.id)
    ? items.map((current) => (current.id === item.id ? item : current))
    : [...items, item];
}

/**
 * Draft bersama dialog Pengaturan KETIK, PDKT, dan Telefun: `handleSave`
 * mengirim seluruh draft, `persistItem` mengirim satu item dari editornya.
 * `toDraft` dan `toSettings` harus fungsi stabil (tingkat modul).
 */
export function useSettingsDraft<S extends object, D extends object>({
  settings,
  isOpen,
  toDraft,
  toSettings,
  onSave,
  onClose,
  errorMessage,
  closeEditors,
}: UseSettingsDraftOptions<S, D>) {
  const [status, dispatch] = useReducer(reduceSave, { phase: "ready" });
  // Dibaca di antara render supaya klik ganda tidak mengirim dua kali.
  const statusRef = useRef(status);
  const transition = useCallback((next: SettingsSaveStatus) => {
    statusRef.current = reduceSave(statusRef.current, next);
    dispatch(next);
  }, []);
  useEffect(() => {
    if (status.phase !== "itemSaved") return;
    const timer = window.setTimeout(() => {
      if (statusRef.current === status) transition({ phase: "ready" });
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [status, transition]);

  /** Pengaturan yang baru dikirim `persistItem`; draft sudah memuatnya. */
  const persistedRef = useRef<S | null>(null);
  const saved = useMemo(() => toDraft(settings), [settings, toDraft]);
  const [draft, setDraft] = useState<D>(saved);

  const updateDraft = useCallback(
    (patch: Partial<D>) => setDraft((previous) => ({ ...previous, ...patch })),
    [],
  );

  const resetDraft = useCallback(
    (next: D) => {
      setDraft(next);
      closeEditors();
      if (statusRef.current.phase !== "saving") transition({ phase: "ready" });
    },
    [closeEditors, transition],
  );

  // Muat ulang draft saat dialog dibuka atau pengaturan tersimpan berganti,
  // kecuali bila pergantian itu berasal dari `persistItem`: draft masih memuat
  // perubahan lain yang belum disimpan.
  useEffect(() => {
    if (!isOpen) return;
    const ownSave = persistedRef.current === settings;
    persistedRef.current = null;
    if (!ownSave) resetDraft(saved);
  }, [isOpen, settings, saved, resetDraft]);

  /** Kirim ke server; galat ditampilkan di sini. True bila tersimpan. */
  const send = async (
    next: S,
    write: (next: S) => Promise<void>,
    successMessage?: string,
  ): Promise<boolean> => {
    if (statusRef.current.phase === "saving") return false;
    transition({ phase: "saving" });
    try {
      await write(next);
      transition(
        successMessage
          ? { phase: "itemSaved", message: successMessage }
          : { phase: "ready" },
      );
      return true;
    } catch (error) {
      console.error(error);
      const message = errorMessage(error);
      transition({ phase: "failed", message });
      notify.error(message);
      return false;
    }
  };

  const handleSave = async () => {
    if (!(await send(toSettings(settings, draft), onSave))) return;
    notify.success("Pengaturan tersimpan.");
    onClose();
  };

  /**
   * Simpan satu perubahan dari editor. `edit` diterapkan ke pengaturan
   * tersimpan terakhir, jadi perubahan lain yang belum disimpan tidak ikut
   * terkirim, lalu ke draft supaya perubahan itu tetap ada.
   */
  const persistItem = async (
    edit: (current: D) => D,
    successMessage: string,
    write: (next: S) => Promise<void> = onSave,
  ): Promise<boolean> => {
    if (statusRef.current.phase === "saving") return false;
    const next = toSettings(settings, edit(saved));
    persistedRef.current = next;
    if (!(await send(next, write, successMessage))) {
      persistedRef.current = null;
      return false;
    }
    setDraft(edit);
    return true;
  };

  /** Pulihkan bawaan dan langsung simpan; konfirmasi ada di dialog. */
  const restoreDefaults = async (defaults: S) => {
    if (await send(defaults, onSave)) onClose();
  };

  // Skenario bisa memuat lampiran base64: tiap bagian dibandingkan lebih dulu
  // berdasarkan referensi, baru isinya bila referensinya berbeda.
  const hasDraftChanges = useMemo(
    () =>
      draft !== saved &&
      [...new Set([...Object.keys(draft), ...Object.keys(saved)])].some(
        (key) => {
          const current: unknown = Reflect.get(draft, key);
          const original: unknown = Reflect.get(saved, key);
          return (
            !Object.is(current, original) &&
            JSON.stringify(current) !== JSON.stringify(original)
          );
        },
      ),
    [draft, saved],
  );

  return {
    draft,
    updateDraft,
    handleSave,
    persistItem,
    restoreDefaults,
    hasDraftChanges,
    discardUnsavedChanges: () => resetDraft(saved),
    isSaving: status.phase === "saving",
    itemSaved: status.phase === "itemSaved" ? status.message : null,
    saveError: status.phase === "failed" ? status.message : null,
  };
}

/** Kirim satu item dari editor; lihat `useSettingsDraft`. */
export type PersistSettingsItem<S, D> = (
  edit: (current: D) => D,
  successMessage: string,
  write?: (next: S) => Promise<void>,
) => Promise<boolean>;
