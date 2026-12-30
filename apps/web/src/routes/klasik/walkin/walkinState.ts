import {
  SELFIE_POSES,
  generateCaptchaCode,
  validateWalkinDocument,
} from "./walkinData";

export const WALKIN_DURATION_SECONDS = 15 * 60;

export type WalkinStatus =
  | "step1"
  | "confirming-pre-register"
  | "step2"
  | "step3"
  | "step4"
  | "saving"
  | "save-failed"
  | "submitted"
  | "expired";

export interface WalkinDraft {
  jenisDebitur: string;
  kewarganegaraan: string;
  jenisIdentitas: string;
  nomorIdentitas: string;
  captchaInput: string;
  namaLengkap: string;
  jenisKelamin: string;
  tempatLahir: string;
  tanggalLahir: string;
  alamat: string;
  provinsi: string;
  kabupatenKota: string;
  alamatLain: string;
  email: string;
  noHandphone: string;
  tujuanPermohonan: string;
  namaIbuKandung: string;
  dokumenKtp: File | null;
  dokumenSelfieKtp: File | null;
  dokumenSelfiePose: File | null;
}

export type WalkinErrorKey = keyof WalkinDraft | "consent";
export type WalkinErrors = Partial<Record<WalkinErrorKey, string>>;

export type WalkinPhotoField =
  "dokumenKtp" | "dokumenSelfieKtp" | "dokumenSelfiePose";

export interface WalkinState {
  /** Tetap selama satu formulir: kirim ulang tidak menyimpan data kedua. */
  id: string;
  status: WalkinStatus;
  pose: (typeof SELFIE_POSES)[number];
  draft: WalkinDraft;
  captchaCode: string;
  deadlineAt: number | null;
  consentAccepted: boolean;
  registrationCode: string | null;
  copyStatus: "idle" | "failed" | "copied";
  saveError: string | null;
  errors: WalkinErrors;
}

export type WalkinAction =
  | { type: "UPDATE_FIELD"; field: keyof WalkinDraft; value: string }
  | {
      type: "SET_DOCUMENT";
      field: WalkinPhotoField;
      file: File | null;
    }
  | { type: "REFRESH_CAPTCHA" }
  | { type: "NEXT_STEP" }
  | { type: "PREV_STEP" }
  | { type: "CONFIRM_PRE_REGISTER"; now: number }
  | { type: "CANCEL_PRE_REGISTER" }
  | { type: "EXPIRE"; deadlineAt: number }
  | { type: "TOGGLE_CONSENT"; accepted: boolean }
  | { type: "SUBMIT_APPLICATION"; now: number }
  | { type: "SAVED"; registrationCode: string }
  | { type: "SAVE_FAILED"; message: string }
  | { type: "PHOTO_UNREADABLE"; field: WalkinPhotoField }
  | { type: "COPY_RESULT"; result: "failed" | "copied" }
  | { type: "RESET" };

const INITIAL_DRAFT: WalkinDraft = {
  jenisDebitur: "",
  kewarganegaraan: "",
  jenisIdentitas: "",
  nomorIdentitas: "",
  captchaInput: "",
  namaLengkap: "",
  jenisKelamin: "",
  tempatLahir: "",
  tanggalLahir: "",
  alamat: "",
  provinsi: "",
  kabupatenKota: "",
  alamatLain: "",
  email: "",
  noHandphone: "",
  tujuanPermohonan: "",
  namaIbuKandung: "",
  dokumenKtp: null,
  dokumenSelfieKtp: null,
  dokumenSelfiePose: null,
};

export function createInitialWalkinState(): WalkinState {
  return {
    id: crypto.randomUUID(),
    status: "step1",
    draft: { ...INITIAL_DRAFT },
    pose: SELFIE_POSES[Math.floor(Math.random() * SELFIE_POSES.length)],
    captchaCode: generateCaptchaCode(),
    deadlineAt: null,
    consentAccepted: false,
    registrationCode: null,
    copyStatus: "idle",
    saveError: null,
    errors: {},
  };
}

function validateStep1(draft: WalkinDraft, captchaCode: string): WalkinErrors {
  const errors: WalkinErrors = {};
  if (!draft.jenisDebitur) errors.jenisDebitur = "Pilih jenis debitur.";
  if (!draft.kewarganegaraan)
    errors.kewarganegaraan = "Pilih kewarganegaraan atau jenis perusahaan.";
  if (!draft.jenisIdentitas) errors.jenisIdentitas = "Pilih jenis identitas.";
  if (!draft.nomorIdentitas.trim()) {
    errors.nomorIdentitas = "Masukkan nomor identitas tanpa tanda baca.";
  } else if (
    draft.jenisIdentitas === "KTP" &&
    !/^\d{16}$/.test(draft.nomorIdentitas.trim())
  ) {
    errors.nomorIdentitas = "Nomor KTP harus 16 digit angka.";
  }
  if (!draft.captchaInput.trim()) {
    errors.captchaInput = "Masukkan kode captcha di atas.";
  } else if (
    draft.captchaInput.trim().toLowerCase() !== captchaCode.toLowerCase()
  ) {
    errors.captchaInput = "Kode captcha tidak sesuai.";
  }
  return errors;
}

function validateStep2(draft: WalkinDraft): WalkinErrors {
  const errors: WalkinErrors = {};
  if (!draft.namaLengkap.trim()) errors.namaLengkap = "Masukkan nama lengkap.";
  if (!draft.jenisKelamin) errors.jenisKelamin = "Pilih jenis kelamin.";
  if (!draft.tempatLahir.trim()) errors.tempatLahir = "Masukkan tempat lahir.";
  if (!draft.tanggalLahir) errors.tanggalLahir = "Pilih tanggal lahir.";
  if (!draft.alamat.trim()) errors.alamat = "Masukkan alamat sesuai identitas.";
  if (!draft.provinsi) errors.provinsi = "Pilih provinsi.";
  if (!draft.kabupatenKota) errors.kabupatenKota = "Pilih kabupaten/kota.";
  if (!draft.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) {
    errors.email = "Masukkan alamat email aktif yang valid.";
  }
  if (
    !draft.noHandphone.trim() ||
    !/^\d{9,15}$/.test(draft.noHandphone.trim())
  ) {
    errors.noHandphone = "Masukkan nomor handphone aktif (9–15 digit).";
  }
  if (!draft.tujuanPermohonan) {
    errors.tujuanPermohonan = "Pilih tujuan permohonan.";
  }
  if (!draft.namaIbuKandung.trim()) {
    errors.namaIbuKandung = "Masukkan nama ibu kandung.";
  }
  return errors;
}

function validateStep3(draft: WalkinDraft): WalkinErrors {
  const errors: WalkinErrors = {};
  if (!draft.dokumenKtp) {
    errors.dokumenKtp = "Unggah foto identitas asli (KTP).";
  }
  if (!draft.dokumenSelfieKtp) {
    errors.dokumenSelfieKtp = "Unggah foto diri bersama identitas asli.";
  }
  if (!draft.dokumenSelfiePose) {
    errors.dokumenSelfiePose = "Unggah foto diri sesuai contoh gerakan.";
  }
  return errors;
}

export function walkinReducer(
  state: WalkinState,
  action: WalkinAction,
): WalkinState {
  switch (action.type) {
    case "UPDATE_FIELD": {
      const nextDraft: WalkinDraft = {
        ...state.draft,
        [action.field]: action.value,
        ...(action.field === "provinsi" ? { kabupatenKota: "" } : {}),
      };
      const nextErrors = { ...state.errors };
      delete nextErrors[action.field];
      return { ...state, draft: nextDraft, errors: nextErrors };
    }

    case "SET_DOCUMENT": {
      const nextErrors = { ...state.errors };
      if (!action.file) {
        return {
          ...state,
          draft: { ...state.draft, [action.field]: null },
          errors: nextErrors,
        };
      }
      const fileError = validateWalkinDocument(action.file);
      if (fileError) {
        nextErrors[action.field] = fileError;
        return { ...state, errors: nextErrors };
      }
      delete nextErrors[action.field];
      return {
        ...state,
        draft: { ...state.draft, [action.field]: action.file },
        errors: nextErrors,
      };
    }

    case "REFRESH_CAPTCHA": {
      const nextErrors = { ...state.errors };
      delete nextErrors.captchaInput;
      return {
        ...state,
        captchaCode: generateCaptchaCode(state.captchaCode),
        draft: { ...state.draft, captchaInput: "" },
        errors: nextErrors,
      };
    }

    case "NEXT_STEP": {
      if (state.status === "step1") {
        const errors = validateStep1(state.draft, state.captchaCode);
        if (Object.keys(errors).length > 0) return { ...state, errors };
        return { ...state, status: "confirming-pre-register", errors: {} };
      }
      if (state.status === "step2") {
        const errors = validateStep2(state.draft);
        if (Object.keys(errors).length > 0) return { ...state, errors };
        return { ...state, status: "step3", errors: {} };
      }
      if (state.status === "step3") {
        const errors = validateStep3(state.draft);
        if (Object.keys(errors).length > 0) return { ...state, errors };
        return { ...state, status: "step4", errors: {} };
      }
      return state;
    }

    case "PREV_STEP": {
      if (state.status === "step2")
        return { ...state, status: "step1", errors: {} };
      if (state.status === "step3")
        return { ...state, status: "step2", errors: {} };
      if (state.status === "step4")
        return { ...state, status: "step3", errors: {} };
      // Isian bisa berubah setelah ini, jadi kiriman berikutnya data baru.
      if (state.status === "save-failed")
        return {
          ...state,
          id: crypto.randomUUID(),
          status: "step3",
          saveError: null,
          errors: {},
        };
      return state;
    }

    case "CONFIRM_PRE_REGISTER": {
      if (state.status !== "confirming-pre-register") return state;
      return {
        ...state,
        status: "step2",
        deadlineAt: action.now + WALKIN_DURATION_SECONDS * 1000,
        errors: {},
      };
    }

    case "CANCEL_PRE_REGISTER": {
      if (state.status !== "confirming-pre-register") return state;
      return { ...state, status: "step1" };
    }

    case "EXPIRE":
      return state.deadlineAt === action.deadlineAt &&
        (state.status === "step2" ||
          state.status === "step3" ||
          state.status === "step4")
        ? { ...state, status: "expired" }
        : state;

    case "TOGGLE_CONSENT": {
      const nextErrors = { ...state.errors };
      delete nextErrors.consent;
      return { ...state, consentAccepted: action.accepted, errors: nextErrors };
    }

    case "SUBMIT_APPLICATION": {
      // Batas waktu sudah dipenuhi saat pertama kali diajukan.
      if (state.status === "save-failed")
        return { ...state, status: "saving", saveError: null };
      if (state.status !== "step4") return state;
      if (state.deadlineAt === null || action.now >= state.deadlineAt)
        return { ...state, status: "expired" };
      if (!state.consentAccepted) {
        return {
          ...state,
          errors: {
            ...state.errors,
            consent: "Centang pernyataan persetujuan terlebih dahulu.",
          },
        };
      }
      return { ...state, status: "saving", errors: {} };
    }

    case "SAVED":
      return state.status === "saving"
        ? {
            ...state,
            status: "submitted",
            registrationCode: action.registrationCode,
            copyStatus: "idle",
          }
        : state;

    case "SAVE_FAILED":
      return state.status === "saving"
        ? { ...state, status: "save-failed", saveError: action.message }
        : state;

    case "PHOTO_UNREADABLE":
      return state.status === "saving"
        ? {
            ...state,
            status: "step3",
            draft: { ...state.draft, [action.field]: null },
            errors: {
              [action.field]: "Foto ini tidak bisa dibaca. Pilih foto lain.",
            },
          }
        : state;

    case "COPY_RESULT":
      return { ...state, copyStatus: action.result };

    case "RESET":
      return createInitialWalkinState();
  }
}
