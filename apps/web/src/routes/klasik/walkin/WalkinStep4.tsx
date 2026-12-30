import { walkinControlClass } from "./walkinStyles";
import { plainButtonClass, redButtonClass } from "../verification/idebkuStyles";
import { WalkinField, WalkinFilePreview } from "./WalkinField";
import type { WalkinAction, WalkinState } from "./walkinState";

function ReadOnlyField({
  id,
  label,
  value,
  required,
}: {
  id: string;
  label: string;
  value: string;
  required?: boolean;
}) {
  return (
    <WalkinField id={id} label={label} required={required}>
      <input
        id={id}
        type="text"
        value={value}
        readOnly
        disabled
        className={walkinControlClass}
      />
    </WalkinField>
  );
}

export function WalkinStep4({
  state,
  dispatch,
  onSubmit,
}: {
  state: WalkinState;
  dispatch: (action: WalkinAction) => void;
  onSubmit: () => void;
}) {
  const { draft, consentAccepted, errors } = state;
  const saving = state.status === "saving";

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-6"
    >
      <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
        <div className="flex flex-col gap-4">
          <ReadOnlyField
            id="review-jenis-identitas"
            label="JENIS IDENTITAS DEBITUR"
            value={draft.jenisIdentitas}
            required
          />
          <ReadOnlyField
            id="review-nomor-identitas"
            label="NOMOR IDENTITAS DEBITUR"
            value={draft.nomorIdentitas}
            required
          />
          <ReadOnlyField
            id="review-nama-lengkap"
            label="NAMA LENGKAP DEBITUR"
            value={draft.namaLengkap}
            required
          />
          <ReadOnlyField
            id="review-jenis-kelamin"
            label="JENIS KELAMIN DEBITUR"
            value={draft.jenisKelamin}
            required
          />
          <ReadOnlyField
            id="review-tempat-lahir"
            label="TEMPAT LAHIR DEBITUR"
            value={draft.tempatLahir}
            required
          />
          <ReadOnlyField
            id="review-tanggal-lahir"
            label="TANGGAL LAHIR DEBITUR"
            value={draft.tanggalLahir}
            required
          />
          <ReadOnlyField
            id="review-alamat"
            label="ALAMAT DEBITUR"
            value={draft.alamat}
            required
          />
        </div>

        <div className="flex flex-col gap-4">
          <ReadOnlyField
            id="review-provinsi"
            label="PROVINSI DEBITUR"
            value={draft.provinsi}
            required
          />
          <ReadOnlyField
            id="review-kabupaten"
            label="KABUPATEN/KOTA DEBITUR"
            value={draft.kabupatenKota}
            required
          />
          <ReadOnlyField
            id="review-alamat-lain"
            label="ALAMAT LAIN DEBITUR"
            value={draft.alamatLain || "-"}
          />
          <ReadOnlyField
            id="review-email"
            label="ALAMAT EMAIL AKTIF"
            value={draft.email}
            required
          />
          <ReadOnlyField
            id="review-no-hp"
            label="NOMOR HANDPHONE"
            value={draft.noHandphone}
            required
          />
          <ReadOnlyField
            id="review-tujuan"
            label="TUJUAN PERMOHONAN INFORMASI DEBITUR"
            value={draft.tujuanPermohonan}
            required
          />
          <ReadOnlyField
            id="review-ibu-kandung"
            label="NAMA IBU KANDUNG DEBITUR"
            value={draft.namaIbuKandung}
            required
          />
        </div>
      </div>

      {/* Pratinjau 3 dokumen */}
      <div className="walkin-photos grid items-end gap-2 md:grid-cols-3">
        <div className="flex flex-col gap-2">
          <p className="font-display text-caption font-semibold uppercase text-foreground">
            UNGGAH IDENTITAS ASLI (KTP)
          </p>
          <WalkinFilePreview file={draft.dokumenKtp} alt="Pratinjau KTP" />
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-display text-caption font-semibold uppercase text-foreground">
            FOTO DIRI DENGAN IDENTITAS ASLI
          </p>
          <WalkinFilePreview
            file={draft.dokumenSelfieKtp}
            alt="Pratinjau Foto Diri dengan Identitas Asli"
          />
        </div>
        <div className="flex flex-col gap-2">
          <p className="font-display text-caption font-semibold uppercase text-foreground">
            FOTO DIRI MENGIKUTI GAMBAR &ldquo;{state.pose.instruction}&rdquo;
          </p>
          <WalkinFilePreview
            file={draft.dokumenSelfiePose}
            alt="Pratinjau Foto Diri Mengikuti Gambar"
          />
        </div>
      </div>

      <div className="flex flex-col gap-1 text-caption text-(--idebku-red)">
        <p>
          *Pastikan email yang dimasukkan merupakan email aktif dan tidak penuh
          karena hasil informasi debitur SLIK akan disampaikan melalui email
          Anda.
        </p>
        <p>
          *Klik tombol &lsquo;Kembali&rsquo; untuk mengubah data permohonan
          Anda.
        </p>
      </div>

      <div className="py-2">
        <label className="flex cursor-pointer items-start gap-3 text-caption text-foreground">
          <input
            type="checkbox"
            checked={consentAccepted}
            disabled={saving || state.status === "save-failed"}
            onChange={(e) =>
              dispatch({ type: "TOGGLE_CONSENT", accepted: e.target.checked })
            }
            className="mt-0.5 size-4 shrink-0 cursor-pointer"
          />
          <span>
            Saya menyatakan bahwa seluruh data yang disampaikan adalah benar dan
            saya menyatakan tunduk pada syarat dan ketentuan yang berlaku yang
            ditetapkan oleh Otoritas Jasa Keuangan (OJK) terhadap penggunaan
            iDeb.
          </span>
        </label>
        {errors.consent && (
          <p
            role="alert"
            className="mt-1.5 text-caption font-medium text-(--idebku-red)"
          >
            {errors.consent}
          </p>
        )}
      </div>

      {state.saveError && (
        <p role="alert" className="text-body font-medium text-(--idebku-red)">
          {state.saveError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={saving}
          onClick={() => dispatch({ type: "PREV_STEP" })}
          className={plainButtonClass}
        >
          Kembali
        </button>
        <button
          type="submit"
          disabled={!consentAccepted || saving}
          className={redButtonClass}
        >
          {saving
            ? "Mengirim…"
            : state.status === "save-failed"
              ? "Kirim lagi"
              : "Ajukan Permohonan"}
        </button>
      </div>
    </form>
  );
}
