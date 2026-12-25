import type { ChangeEvent } from "react";
import { Image as ImageIcon, X } from "lucide-react";
import { KETIK_PROMPT_LIMITS, type KetikScenario } from "@trainers/types";
import { SettingsTextarea } from "@/components/settings/SettingsPrimitives";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { useCrudForm } from "../../../../hooks/useCrudForm";
import { notify } from "../../../../lib/toast";

interface KetikScenarioImagesProps {
  form: ReturnType<typeof useCrudForm<KetikScenario>>;
  pendingReads: number;
  /** +1 saat berkas mulai dibaca, -1 saat selesai. */
  onPendingReadsChange: (delta: 1 | -1) => void;
}

/** Lampiran gambar skenario beserta keterangan tiap gambar. */
export function KetikScenarioImages({
  form,
  pendingReads,
  onPendingReadsChange,
}: KetikScenarioImagesProps) {
  const { draft, setDraft, getDraftGeneration } = form;

  const readImage = (file: File) => {
    if (file.size > 500 * 1024) {
      notify.error(
        `File ${file.name} terlalu besar (>500KB). Mohon kompres gambar terlebih dahulu.`,
      );
      return;
    }
    // Editor yang ditutup atau dibuka ulang memulai generasi baru, jadi hasil
    // baca yang terlambat tidak masuk ke skenario lain.
    const generation = getDraftGeneration();
    const reader = new FileReader();
    onPendingReadsChange(1);
    reader.onloadend = () => {
      onPendingReadsChange(-1);
      if (getDraftGeneration() !== generation) return;
      const { result } = reader;
      if (typeof result !== "string") {
        notify.error(`Gagal membaca file ${file.name}.`);
        return;
      }
      setDraft((previous) => ({
        images: [...(previous.images || []), result],
        imageAlts: [...(previous.imageAlts || []), ""],
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleImageUpload = (event: ChangeEvent<HTMLInputElement>) => {
    Array.from(event.target.files ?? []).forEach(readImage);
    event.target.value = "";
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setDraft((previous) => ({
      images: (previous.images || []).filter((_, idx) => idx !== indexToRemove),
      imageAlts: (previous.imageAlts || []).filter(
        (_, idx) => idx !== indexToRemove,
      ),
    }));
  };

  const handleAltChange = (index: number, value: string) => {
    if (value.length > KETIK_PROMPT_LIMITS.imageAlt) return;
    setDraft((previous) => {
      const nextAlts = [...(previous.imageAlts || [])];
      // ensure length matches images length (pad with empty strings if needed for legacy data)
      const imgLen = (previous.images || []).length;
      while (nextAlts.length < imgLen) nextAlts.push("");
      nextAlts[index] = value;
      return { imageAlts: nextAlts };
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <Label className="text-caption font-medium text-muted-foreground">
        Lampiran gambar
      </Label>
      <label className="relative flex h-32 w-full cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-border transition-colors hover:border-foreground/30 hover:bg-muted/30 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
        <div className="flex flex-col items-center justify-center py-4">
          <ImageIcon className="mb-2 size-5 text-muted-foreground" />
          <p className="text-caption font-medium text-foreground">
            Pilih gambar untuk dilampirkan
          </p>
          <p className="mt-0.5 text-caption text-muted-foreground">
            PNG atau JPG, maksimal 500 KB
          </p>
        </div>
        <input
          type="file"
          accept="image/*"
          multiple
          onChange={handleImageUpload}
          className="sr-only"
        />
      </label>
      {pendingReads > 0 && (
        <p role="status" className="mt-3 text-caption text-muted-foreground">
          Membaca lampiran...
        </p>
      )}
      {draft.images && draft.images.length > 0 && (
        <div className="mt-2 flex gap-3 overflow-x-auto pb-2">
          {draft.images.map((img, idx) => {
            const alt = draft.imageAlts?.[idx] ?? "";
            const counterId = `ketik-image-alt-counter-${idx}`;
            return (
              <div
                key={idx}
                className="flex w-64 max-w-full shrink-0 flex-col gap-2"
              >
                <div className="relative h-20 w-28">
                  <img
                    src={img}
                    alt={alt || `Preview ${idx + 1}`}
                    className="h-full w-full rounded-md border border-border object-cover"
                  />
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon-sm"
                    onClick={() => handleRemoveImage(idx)}
                    className="absolute top-1 right-1 rounded-full shadow"
                    aria-label={`Hapus gambar ${idx + 1}`}
                  >
                    <X data-icon="inline" />
                  </Button>
                  <span className="absolute bottom-1 left-1 rounded-md bg-foreground/75 px-1.5 text-caption font-medium text-background">
                    #{idx}
                  </span>
                </div>
                <SettingsTextarea
                  rows={4}
                  value={alt}
                  onChange={(e) => handleAltChange(idx, e.target.value)}
                  placeholder="Keterangan gambar..."
                  maxLength={KETIK_PROMPT_LIMITS.imageAlt}
                  aria-label={`Keterangan gambar ${idx + 1}`}
                  aria-describedby={counterId}
                  className="field-sizing-fixed"
                />
                <p
                  id={counterId}
                  className="text-right text-caption text-muted-foreground"
                >
                  {alt.length}/{KETIK_PROMPT_LIMITS.imageAlt}
                </p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
