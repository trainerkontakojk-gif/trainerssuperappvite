import type { ReactNode } from "react";
import { Check, Clock } from "lucide-react";
import {
  greenButtonClass,
  plainButtonClass,
  redButtonClass,
} from "../verification/idebkuStyles";

function ModalFrame({
  titleId,
  children,
}: {
  titleId: string;
  children: ReactNode;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-[512px] rounded-md bg-surface-elevated px-5 pb-5 pt-10 text-center text-foreground max-h-[95dvh] overflow-auto">
        {children}
      </div>
    </div>
  );
}

export function PreRegisterConfirmModal({
  nomorIdentitas,
  onConfirm,
  onCancel,
}: {
  nomorIdentitas: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ModalFrame titleId="walkin-preregister-title">
      <div className="mx-auto mb-7 flex size-[86px] items-center justify-center rounded-full border-4 border-[#facea8] text-[#f8bb86]">
        <span aria-hidden="true" className="text-[60px] font-light">
          !
        </span>
      </div>
      <h2
        id="walkin-preregister-title"
        className="font-display text-[24px] sm:text-[30px] leading-[1.45] font-medium text-[#545454]"
      >
        Apakah anda yakin <br />
        melakukan Pre-Registrasi :
      </h2>
      <p className="mt-2 text-[18px] text-fg2">
        No Identitas : {nomorIdentitas}
      </p>
      <div className="mt-10 flex items-center justify-center gap-3">
        <button type="button" onClick={onConfirm} className={redButtonClass}>
          Ya
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="cursor-pointer rounded bg-[#757575] px-6 py-3 text-white"
        >
          Batal
        </button>
      </div>
    </ModalFrame>
  );
}

export function RegistrationSuccessModal({
  registrationCode,
  copyStatus,
  onContinue,
  onCopy,
  onClose,
}: {
  registrationCode: string;
  copyStatus: "idle" | "failed" | "copied";
  /** Kosong pada Walk-in saja. */
  onContinue?: () => void;
  onCopy: () => void;
  onClose: () => void;
}) {
  return (
    <ModalFrame titleId="walkin-success-title">
      <div className="mx-auto mb-7 flex size-[86px] items-center justify-center rounded-full border-4 border-[#dff0d8] text-[#a5dc86]">
        <Check aria-hidden="true" className="size-14" strokeWidth={1.5} />
      </div>
      <h2
        id="walkin-success-title"
        className="font-display text-[24px] sm:text-[30px] leading-[1.45] font-medium text-[#545454]"
      >
        Pendaftaran Berhasil
      </h2>
      <p className="mt-3 text-[17px] text-fg2">
        Nomor Pendaftaran Online Anda :
      </p>
      <p className="text-[17px] break-all text-fg2">
        &ldquo;{registrationCode}&rdquo;
      </p>
      <p className="sr-only">
        Kode simulasi untuk latihan KLASIK. Tidak dikirim ke OJK.
      </p>
      {copyStatus === "failed" && (
        <p role="alert">Salin kode secara manual dari nomor di atas.</p>
      )}
      {copyStatus === "copied" && (
        <p
          role="status"
          className="mt-2 text-caption font-medium text-(--idebku-green)"
        >
          Kode disalin ke papan klip.
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onContinue && (
          <button
            type="button"
            onClick={onContinue}
            className={greenButtonClass}
          >
            Lanjut ke verifikasi
          </button>
        )}
        <button type="button" onClick={onCopy} className={greenButtonClass}>
          Salin Kode Pendaftaran
        </button>
        <button type="button" onClick={onClose} className={redButtonClass}>
          Tutup
        </button>
      </div>
    </ModalFrame>
  );
}

export function SelfieGuideModal({
  instruction,
  onClose,
}: {
  instruction: string;
  onClose: () => void;
}) {
  return (
    <ModalFrame titleId="walkin-selfie-guide-title">
      <h2
        id="walkin-selfie-guide-title"
        className="font-display text-h3 font-semibold text-foreground"
      >
        Panduan Swafoto
      </h2>
      <ul className="mt-3 list-disc space-y-2 pl-5 text-left text-caption text-fg2">
        <li>
          Pastikan pencahayaan cukup dan wajah terlihat jelas tanpa masker.
        </li>
        <li>
          Foto kartu identitas asli harus terbaca utuh tanpa pantulan cahaya.
        </li>
        <li>
          Pada foto kedua, pegang kartu identitas asli di samping atau di bawah
          wajah.
        </li>
        <li>Foto ketiga — {instruction}.</li>
      </ul>
      <div className="mt-6 flex justify-center">
        <button type="button" onClick={onClose} className={plainButtonClass}>
          Tutup
        </button>
      </div>
    </ModalFrame>
  );
}

export function SessionExpiredModal({ onReset }: { onReset: () => void }) {
  return (
    <ModalFrame titleId="walkin-expired-title">
      <div className="mx-auto mb-7 flex size-[86px] items-center justify-center rounded-full border-2 border-(--idebku-red) text-(--idebku-red)">
        <Clock aria-hidden="true" className="size-9" />
      </div>
      <h2
        id="walkin-expired-title"
        className="font-display text-h2 font-semibold text-foreground"
      >
        Batas Waktu Pendaftaran Habis
      </h2>
      <p className="mt-2 text-caption text-fg2">
        Waktu pengisian formulir simulasi telah berakhir. Silakan ulangi dari
        Langkah 1.
      </p>
      <div className="mt-6 flex justify-center">
        <button type="button" onClick={onReset} className={redButtonClass}>
          Ulangi Simulasi
        </button>
      </div>
    </ModalFrame>
  );
}

export function PortalInfoModal({
  mode,
  onClose,
}: {
  mode: "informasi" | "faq";
  onClose: () => void;
}) {
  return (
    <ModalFrame titleId="walkin-portal-info-title">
      <h2
        id="walkin-portal-info-title"
        className="font-display text-h3 font-semibold text-foreground"
      >
        {mode === "informasi"
          ? "Informasi Layanan Walk-in (Simulasi)"
          : "FAQ Layanan SLIK (Simulasi)"}
      </h2>
      <p className="mt-3 text-left text-caption text-fg2">
        {mode === "informasi"
          ? "Halaman ini mensimulasikan alur pra-registrasi dan pengisian formulir iDebKu OJK untuk keperluan pelatihan petugas SLIK di KLASIK. Isian dan foto disimpan di aplikasi pelatihan untuk dibahas bersama trainer, dan tidak dikirim ke OJK."
          : "Pemohon menyiapkan identitas asli (KTP/Paspor/NPWP), mengisi data registrasi dalam batas waktu yang ditentukan, serta mengunggah tiga foto pendukung sebelum mengajukan permohonan."}
      </p>
      <div className="mt-6 flex justify-center">
        <button type="button" onClick={onClose} className={plainButtonClass}>
          Tutup
        </button>
      </div>
    </ModalFrame>
  );
}
