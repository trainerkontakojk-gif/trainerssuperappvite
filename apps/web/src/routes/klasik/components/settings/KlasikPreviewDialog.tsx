import type { KlasikApplication } from "@trainers/types";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApplicantDocuments } from "../../verification/ApplicantDocuments";
import { ApplicationData } from "../../verification/ApplicationData";
import { plainButtonClass } from "../../verification/idebkuStyles";

/** Permohonan persis seperti yang dilihat peserta, tanpa tombol keputusan. */
export function KlasikPreviewDialog({
  application,
  container,
  onClose,
}: {
  application: KlasikApplication;
  container: HTMLElement | null;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        container={container}
        showCloseButton={false}
        className="idebku flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-[3px] p-0 font-sans sm:max-w-5xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-border p-4 sm:px-6">
          <div>
            <DialogTitle>Pratinjau di iDebKu</DialogTitle>
            <DialogDescription>
              Tampilan peserta setelah menekan Verifikasi Dukcapil.
            </DialogDescription>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            className={plainButtonClass}
          >
            Tutup
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-8 overflow-y-auto p-4 sm:p-6">
          <ApplicationData item={application} dukcapilChecked />
          <ApplicantDocuments
            photos={application.photos}
            files={application.files}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
