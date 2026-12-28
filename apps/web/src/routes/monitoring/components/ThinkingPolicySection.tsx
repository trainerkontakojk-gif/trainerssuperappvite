import { useCallback, useEffect, useReducer } from "react";
import {
  AI_THINKING_LEVELS,
  TELEFUN_LIVE_THINKING_SCOPE,
  type AiThinkingLevel,
  type AiThinkingPolicyAuditEntry,
  type AiThinkingPolicyListResponse,
  type AiThinkingPolicyItem,
  type AiThinkingScope,
} from "@trainers/types";
import { InfoTip } from "@/components/sidak/InfoTip";
import { Button } from "../../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { aiClient, unwrapResponse } from "../../../lib/api";
import { notify } from "../../../lib/toast";

type Snapshot = {
  policy: AiThinkingPolicyListResponse;
  audit: AiThinkingPolicyAuditEntry[];
};

type State = {
  status: "loading" | "ready" | "saving" | "error";
  items: AiThinkingPolicyItem[];
  models: AiThinkingPolicyListResponse["models"];
  audit: AiThinkingPolicyAuditEntry[];
  editingScope: AiThinkingScope | null;
  draft: AiThinkingLevel | null;
  error: string | null;
};

type Action =
  | { type: "loading" }
  | { type: "loaded"; snapshot: Snapshot }
  | { type: "load-failed" }
  | { type: "open"; item: AiThinkingPolicyItem }
  | { type: "close" }
  | { type: "select"; level: AiThinkingLevel | null }
  | { type: "save-started" }
  | { type: "mutation-completed" }
  | { type: "save-failed" }
  | { type: "reset-started" };

const initialState: State = {
  status: "loading",
  items: [],
  models: [],
  audit: [],
  editingScope: null,
  draft: null,
  error: null,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "loading":
      return { ...state, status: "loading", error: null };
    case "loaded":
      return {
        ...state,
        status: "ready",
        items: action.snapshot.policy.items,
        models: action.snapshot.policy.models,
        audit: action.snapshot.audit,
        error: null,
      };
    case "mutation-completed":
      return {
        ...state,
        status: "ready",
        editingScope: null,
        draft: null,
        error: null,
      };
    case "load-failed":
      return { ...state, status: "error", error: "Pengaturan thinking level gagal dimuat." };
    case "open":
      return {
        ...state,
        editingScope: action.item.scope,
        draft: action.item.thinkingLevel,
        error: null,
      };
    case "close":
      return { ...state, editingScope: null, draft: null };
    case "select":
      return { ...state, draft: action.level };
    case "save-started":
      return { ...state, status: "saving", error: null };
    case "reset-started":
      return { ...state, status: "saving", error: null };
    case "save-failed":
      return {
        ...state,
        status: "ready",
        error: "Thinking level gagal disimpan. Coba lagi.",
      };
  }
}

const summaryClass =
  "cursor-pointer px-4 py-3 text-label font-medium text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground";

function displayLevel(level: AiThinkingLevel | null): string {
  if (level === null) return "Bawaan model";
  return `${level[0]}${level.slice(1).toLowerCase()}`;
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

async function loadSnapshot(): Promise<Snapshot> {
  const [policy, audit] = await Promise.all([
    aiClient["monitoring/thinking"].$get().then(unwrapResponse),
    aiClient["monitoring/thinking/audit"].$get().then(unwrapResponse),
  ]);
  return { policy, audit: audit.items };
}

export function ThinkingPolicySection({ canWrite }: { canWrite: boolean }) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const refresh = useCallback(async () => {
    dispatch({ type: "loading" });
    try {
      dispatch({ type: "loaded", snapshot: await loadSnapshot() });
    } catch {
      dispatch({ type: "load-failed" });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const editingItem = state.items.find(
    (item) => item.scope === state.editingScope,
  );
  const isSaving = state.status === "saving";
  const modelsForScope = state.models.filter(
    (model) =>
      Boolean(model.realtime) ===
      (editingItem?.scope === TELEFUN_LIVE_THINKING_SCOPE),
  );
  const selectedModels =
    state.draft === null
      ? []
      : modelsForScope.filter((model) =>
          model.supportedLevels?.includes(state.draft as AiThinkingLevel),
        );
  const ignoredModels =
    state.draft === null
      ? []
      : modelsForScope.filter(
          (model) => !model.supportedLevels?.includes(state.draft as AiThinkingLevel),
        );

  const save = async () => {
    if (!state.editingScope) return;
    dispatch({ type: "save-started" });
    try {
      await unwrapResponse(
        await aiClient["monitoring/thinking/:scope"].$put({
          param: { scope: state.editingScope },
          json: { thinkingLevel: state.draft },
        }),
      );
      dispatch({ type: "mutation-completed" });
      notify.success("Thinking level berhasil diperbarui.");
      await refresh();
    } catch {
      dispatch({ type: "save-failed" });
      notify.error("Gagal menyimpan thinking level.");
    }
  };

  const reset = async () => {
    if (!state.editingScope) return;
    dispatch({ type: "reset-started" });
    try {
      await unwrapResponse(
        await aiClient["monitoring/thinking/:scope"].$delete({
          param: { scope: state.editingScope },
        }),
      );
      dispatch({ type: "mutation-completed" });
      notify.success("Thinking level dikembalikan ke bawaan kode.");
      await refresh();
    } catch {
      dispatch({ type: "save-failed" });
      notify.error("Gagal mengembalikan thinking level.");
    }
  };

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex items-center gap-1 border-b border-border px-4 py-3">
        <h2 className="text-label font-semibold text-foreground">
          Tingkat berpikir AI per tugas
        </h2>
        <InfoTip label="Tentang tingkat berpikir">
          Makin tinggi, makin teliti, tetapi lebih lambat dan lebih mahal. Model
          yang tidak mendukung tingkat yang dipilih memakai bawaan model itu.
        </InfoTip>
      </div>

      {state.error && (
        <p role="alert" className="px-4 pt-4 text-label text-destructive-text sm:px-5">
          {state.error}
        </p>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-label max-sm:block">
          <thead className="border-b border-border bg-muted/40 text-caption max-sm:sr-only text-muted-foreground">
            <tr>
              <th className="px-4 py-2.5 font-medium">Tugas</th>
              <th className="px-4 py-2.5 font-medium">Tingkat berpikir</th>
              <th className="px-4 py-2.5">
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border max-sm:block">
            {state.items.map((item) => (
              <tr
                key={item.scope}
                className="hover:bg-muted/20 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:gap-y-1 max-sm:px-4 max-sm:py-3"
              >
                <td className="px-4 py-2.5 max-sm:p-0">
                  <div className="font-medium text-foreground">{item.label}</div>
                  <div className="mt-0.5 text-caption text-muted-foreground">
                    {item.description}
                  </div>
                </td>
                <td className="px-4 py-2.5 text-label font-semibold text-foreground max-sm:p-0">
                  {displayLevel(item.thinkingLevel)}
                  <div className="text-caption font-normal text-muted-foreground">
                    {item.source === "policy"
                      ? `Diubah ${item.updatedAt ? formatDate(item.updatedAt) : "admin"} · bawaan ${item.codeDefault ? displayLevel(item.codeDefault) : "model"}`
                      : "Bawaan sistem"}
                  </div>
                </td>
                <td className="px-4 py-2 text-right max-sm:row-span-2 max-sm:row-start-1 max-sm:col-start-2 max-sm:p-0">
                  {canWrite && (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-[44px]"
                      disabled={isSaving}
                      onClick={() => dispatch({ type: "open", item })}
                    >
                      Ubah
                    </Button>
                  )}
                </td>
              </tr>
            ))}
            {state.items.length === 0 && state.status === "loading" && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                  Memuat pengaturan tingkat berpikir…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <details className="border-t border-border">
        <summary className={summaryClass}>
          Tingkat yang didukung tiap model
        </summary>
        <ul className="grid gap-1 px-4 pb-3 text-caption text-muted-foreground sm:grid-cols-2">
          {state.models.map((model) => (
            <li key={model.id}>
              <span className="font-mono text-foreground">{model.id}</span>: {" "}
              {model.supportedLevels?.join(", ") ?? "belum diverifikasi"}
            </li>
          ))}
        </ul>
      </details>

      <details className="border-t border-border">
        <summary className={summaryClass}>
          Riwayat perubahan tingkat berpikir
        </summary>
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full text-left text-caption max-sm:block">
            <thead className="border-b border-border/80 bg-muted/40 text-muted-foreground max-sm:sr-only">
              <tr>
                <th className="px-4 py-2 font-medium">Waktu</th>
                <th className="px-4 py-2 font-medium">Tugas</th>
                <th className="px-4 py-2 font-medium">Tingkat lama → baru</th>
                <th className="px-4 py-2 font-medium">Oleh</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border max-sm:block">
              {state.audit.map((entry) => {
                const label = state.items.find((item) => item.scope === entry.scope)?.label ?? entry.scope;
                return (
                  <tr key={entry.id} className="max-sm:block max-sm:px-4 max-sm:py-2.5">
                    <td className="px-4 py-2 text-muted-foreground max-sm:mr-2 max-sm:inline max-sm:p-0">
                      {formatDate(entry.changedAt)}
                    </td>
                    <td className="px-4 py-2 font-medium max-sm:block max-sm:p-0">
                      {label}
                    </td>
                    <td className="px-4 py-2 font-mono max-sm:block max-sm:p-0">
                      {displayLevel(entry.oldThinkingLevel)} → {displayLevel(entry.newThinkingLevel)}
                    </td>
                    <td className="px-4 py-2 text-muted-foreground max-sm:inline max-sm:p-0">
                      {entry.changedByName || entry.changedBy || "Sistem"}
                    </td>
                  </tr>
                );
              })}
              {state.audit.length === 0 && state.status === "ready" && (
                <tr>
                  <td colSpan={4} className="px-4 py-5 text-center text-muted-foreground">
                    Belum ada riwayat perubahan tingkat berpikir.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </details>

      <Dialog
        open={state.editingScope !== null}
        onOpenChange={(open) => !open && !isSaving && dispatch({ type: "close" })}
      >
        <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden sm:max-w-xl">
          <DialogHeader className="shrink-0">
            <DialogTitle>
              Ubah thinking level: {editingItem?.label ?? "use case"}
            </DialogTitle>
            <DialogDescription>{editingItem?.description ?? ""}</DialogDescription>
          </DialogHeader>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto py-2">
            <div role="radiogroup" aria-label="Pilih thinking level" className="space-y-2">
              {[null, ...AI_THINKING_LEVELS].map((level) => {
                const value = level as AiThinkingLevel | null;
                const id = `thinking-${editingItem?.scope ?? "closed"}-${value ?? "default"}`;
                return (
                  <label
                    key={id}
                    htmlFor={id}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-label transition-colors ${
                      state.draft === value
                        ? "border-primary bg-primary/5 ring-1 ring-primary"
                        : "border-border hover:bg-muted/40"
                    }`}
                  >
                    <input
                      type="radio"
                      id={id}
                      name="thinking-level-selection"
                      checked={state.draft === value}
                      onChange={() => dispatch({ type: "select", level: value })}
                      className="h-4 w-4 text-primary focus:ring-primary"
                    />
                    <span>{displayLevel(value)}</span>
                  </label>
                );
              })}
            </div>

            {state.draft === null ? (
              <p className="rounded-md bg-muted/60 p-3 text-caption text-muted-foreground">
                Bawaan model: API tidak mengirim <code>thinkingConfig</code>.
              </p>
            ) : (
              <div className="space-y-2 rounded-md bg-muted/60 p-3 text-caption">
                <p>
                  <strong>Dikirim pada model:</strong>{" "}
                  {selectedModels.map((model) => model.id).join(", ") || "tidak ada model terverifikasi"}
                </p>
                <p className="text-warning">
                  Model yang mengabaikan {displayLevel(state.draft)}: {" "}
                  {ignoredModels.map((model) => model.id).join(", ") || "tidak ada"}.
                  {" "}Permintaan tetap memakai bawaan model untuk model tersebut.
                </p>
              </div>
            )}
          </div>

          <DialogFooter className="shrink-0 gap-2 sm:gap-0">
            {editingItem?.source === "policy" && (
              <Button type="button" variant="ghost" onClick={() => void reset()} disabled={isSaving}>
                Bawaan sistem
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => dispatch({ type: "close" })} disabled={isSaving}>
              Batal
            </Button>
            <Button
              type="button"
              onClick={() => void save()}
              disabled={!editingItem || isSaving || state.draft === editingItem.thinkingLevel}
            >
              {isSaving ? "Menyimpan…" : "Simpan perubahan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
