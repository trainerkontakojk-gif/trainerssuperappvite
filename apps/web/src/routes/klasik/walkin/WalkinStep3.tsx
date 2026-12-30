import holdingId from "./assets/with-id.png";
import { walkinBlueButtonClass } from "./walkinStyles";
import {
  greenButtonClass,
  plainButtonClass,
} from "../verification/idebkuStyles";
import { WalkinField, WalkinFilePreview } from "./WalkinField";
import type { WalkinAction, WalkinState } from "./walkinState";

function FilePicker({
  id,
  onSelect,
}: {
  id: string;
  onSelect: (file: File | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-label">
      <div className="relative rounded-[3px] border border-border px-5 py-2 focus-within:outline-2 focus-within:outline-ring">
        <span aria-hidden="true">Pilih File</span>
        <input
          id={id}
          type="file"
          accept=".jpg,.jpeg,.png,image/jpeg,image/png"
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          onChange={(event) => onSelect(event.target.files?.[0] ?? null)}
        />
      </div>
      <span>Maksimal 4 MB : .jpg, .jpeg, .png</span>
    </div>
  );
}

export function WalkinStep3({
  state,
  dispatch,
  onOpenSelfieGuide,
}: {
  state: WalkinState;
  dispatch: (action: WalkinAction) => void;
  onOpenSelfieGuide: () => void;
}) {
  const { draft, errors } = state;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        dispatch({ type: "NEXT_STEP" });
      }}
      className="flex flex-col gap-6"
    >
      <div className="grid gap-8 md:grid-cols-2">
        {/* Kolom kiri: KTP + Foto Diri dengan Identitas Asli */}
        <div className="flex flex-col gap-6">
          <WalkinField
            id="walkin-upload-ktp"
            label="UNGGAH IDENTITAS ASLI (KTP)"
            required
            error={errors.dokumenKtp}
            action={
              <button
                type="button"
                onClick={onOpenSelfieGuide}
                className={greenButtonClass}
              >
                Panduan Swafoto
              </button>
            }
          >
            <FilePicker
              id="walkin-upload-ktp"
              onSelect={(file) =>
                dispatch({ type: "SET_DOCUMENT", field: "dokumenKtp", file })
              }
            />
            <WalkinFilePreview
              file={draft.dokumenKtp}
              alt="Pratinjau KTP"
              className="mt-1 max-w-xs"
            />
          </WalkinField>

          <WalkinField
            id="walkin-upload-selfie-ktp"
            label="UNGGAH FOTO DIRI DENGAN IDENTITAS ASLI"
            required
            error={errors.dokumenSelfieKtp}
          >
            <div className="my-2 flex flex-col items-center gap-2">
              <img
                src={holdingId}
                width={110}
                height={145}
                alt="Contoh memegang kartu identitas asli"
              />
              <p className="text-center font-display text-caption font-semibold uppercase text-foreground">
                FOTO DIRI DENGAN IDENTITAS ASLI
              </p>
            </div>
            <FilePicker
              id="walkin-upload-selfie-ktp"
              onSelect={(file) =>
                dispatch({
                  type: "SET_DOCUMENT",
                  field: "dokumenSelfieKtp",
                  file,
                })
              }
            />
            <WalkinFilePreview
              file={draft.dokumenSelfieKtp}
              alt="Pratinjau Foto Diri dengan Identitas Asli"
              className="mt-1 max-w-xs"
            />
          </WalkinField>
        </div>

        {/* Kolom kanan: Foto Diri Mengikuti Gambar */}
        <div className="flex flex-col gap-4">
          <WalkinField
            id="walkin-upload-selfie-pose"
            label="UNGGAH FOTO DIRI MENGIKUTI GAMBAR BERIKUT"
            required
            error={errors.dokumenSelfiePose}
          >
            <div className="my-6 flex flex-col items-center gap-7">
              <img
                src={state.pose.image}
                width={110}
                height={145}
                alt={`Contoh ${state.pose.instruction.toLowerCase()}`}
              />
              <p className="text-center font-display text-caption font-semibold uppercase text-foreground">
                {state.pose.instruction}
              </p>
            </div>
            <FilePicker
              id="walkin-upload-selfie-pose"
              onSelect={(file) =>
                dispatch({
                  type: "SET_DOCUMENT",
                  field: "dokumenSelfiePose",
                  file,
                })
              }
            />
            <WalkinFilePreview
              file={draft.dokumenSelfiePose}
              alt="Pratinjau Foto Diri Mengikuti Gambar"
              className="mt-1 max-w-xs"
            />
          </WalkinField>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => dispatch({ type: "PREV_STEP" })}
          className={plainButtonClass}
        >
          Kembali
        </button>
        <button type="submit" className={walkinBlueButtonClass}>
          Selanjutnya
        </button>
      </div>
    </form>
  );
}
