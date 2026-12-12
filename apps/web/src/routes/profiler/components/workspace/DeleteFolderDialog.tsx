import { useEffect, useReducer } from "react";
import { Loader2, Trash2 } from "lucide-react";
import type { ProfilerFolder } from "@trainers/types";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { profilerApi } from "../../../../lib/profilerService";

/** Folder beserta semua subfoldernya (penghapusan ber-cascade lewat parent_id). */
function folderWithDescendants(
  root: ProfilerFolder,
  folders: ProfilerFolder[],
): ProfilerFolder[] {
  const result: ProfilerFolder[] = [];
  const seen = new Set<string>();
  const queue = [root];
  while (queue.length > 0) {
    const folder = queue.shift()!;
    if (seen.has(folder.id)) continue;
    seen.add(folder.id);
    result.push(folder);
    queue.push(...folders.filter((child) => child.parent_id === folder.id));
  }
  return result;
}

type DeleteState =
  | { status: "idle" }
  | { status: "deleting" }
  | { status: "failed"; message: string };

type DeleteEvent =
  { type: "reset" } | { type: "start" } | { type: "fail"; message: string };

/** Satu-satunya tempat transisi penghapusan folder. */
function reducer(state: DeleteState, event: DeleteEvent): DeleteState {
  switch (event.type) {
    case "reset":
      return { status: "idle" };
    case "start":
      return state.status === "deleting" ? state : { status: "deleting" };
    case "fail":
      return state.status === "deleting"
        ? { status: "failed", message: event.message }
        : state;
  }
}

interface DeleteFolderDialogProps {
  folder: ProfilerFolder | null;
  folders: ProfilerFolder[];
  counts: Record<string, number>;
  onClose: () => void;
  onDeleted: (removed: ProfilerFolder[]) => void;
}

/**
 * Hapus folder hanya bila folder dan semua subfoldernya kosong (keputusan
 * Fajar 2026-12-09). Peserta ber-cascade ke folder di database, dan temuan QA
 * ber-cascade ke peserta, jadi folder berisi tidak menawarkan tombol hapus.
 * Backend menolak hal yang sama (409) bila hitungan di sini sudah usang.
 */
export default function DeleteFolderDialog({
  folder,
  folders,
  counts,
  onClose,
  onDeleted,
}: DeleteFolderDialogProps) {
  const [state, dispatch] = useReducer(reducer, { status: "idle" });

  useEffect(() => {
    dispatch({ type: "reset" });
  }, [folder?.id]);

  const tree = folder ? folderWithDescendants(folder, folders) : [];
  const pesertaCount = tree.reduce(
    (sum, item) => sum + (counts[item.name] ?? 0),
    0,
  );
  const subfolderCount = Math.max(tree.length - 1, 0);
  const deleting = state.status === "deleting";

  const handleDelete = async () => {
    if (!folder) return;
    dispatch({ type: "start" });
    try {
      await profilerApi.deleteFolder(folder.id);
    } catch (error) {
      dispatch({
        type: "fail",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Folder belum terhapus. Coba lagi.",
      });
      return;
    }
    onDeleted(tree);
    onClose();
  };

  return (
    <Dialog
      open={Boolean(folder)}
      onOpenChange={(open) => {
        if (!open && !deleting) onClose();
      }}
    >
      <DialogContent className="bg-card sm:max-w-sm" showCloseButton={false}>
        {pesertaCount > 0 ? (
          <>
            <DialogHeader>
              <DialogTitle>Folder belum bisa dihapus</DialogTitle>
              <DialogDescription>
                <strong>{folder?.name}</strong>
                {subfolderCount > 0 ? " dan subfoldernya" : ""} masih berisi{" "}
                {pesertaCount} peserta. Pindahkan atau hapus pesertanya dulu,
                karena menghapus peserta juga menghapus temuan QA mereka.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={onClose}
              >
                Mengerti
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-destructive-text">
                <Trash2 aria-hidden="true" />
                Hapus folder?
              </DialogTitle>
              <DialogDescription>
                Folder <strong>{folder?.name}</strong>
                {subfolderCount > 0
                  ? ` dan ${subfolderCount} subfoldernya`
                  : ""}{" "}
                kosong dan akan dihapus. Tindakan ini tidak dapat dibatalkan.
              </DialogDescription>
            </DialogHeader>
            {state.status === "failed" ? (
              <p role="alert" className="text-label text-destructive-text">
                {state.message}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={onClose}
                disabled={deleting}
              >
                Batal
              </Button>
              <Button
                type="button"
                variant="destructive"
                className="min-h-[44px]"
                onClick={() => void handleDelete()}
                disabled={deleting}
              >
                {deleting ? (
                  <Loader2
                    data-icon="inline-start"
                    aria-hidden="true"
                    className="animate-spin motion-reduce:animate-none"
                  />
                ) : null}
                {deleting ? "Menghapus…" : "Ya, hapus"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
