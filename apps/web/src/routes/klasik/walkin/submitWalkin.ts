import {
  klasikWalkinDataSchema,
  type CreateKlasikWalkin,
  type KlasikWalkinMode,
} from "@trainers/types";
import { apiErrorMessage } from "../../../lib/api";
import { klasikApi } from "../../../lib/klasik";
import type {
  WalkinAction,
  WalkinPhotoField,
  WalkinState,
} from "./walkinState";

/** Sama dengan ukuran yang disimpan server; foto HP jauh lebih besar. */
const MAX_SIDE = 2000;

class UnreadablePhoto extends Error {
  constructor(readonly field: WalkinPhotoField) {
    super(`unreadable photo: ${field}`);
  }
}

async function toDataUrl(field: WalkinPhotoField, file: File | null) {
  try {
    if (!file) throw new Error("no photo");
    const image = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("no canvas");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    return canvas.toDataURL("image/jpeg", 0.85);
  } catch {
    throw new UnreadablePhoto(field);
  }
}

/** Kirim formulir yang sudah berstatus `saving`; hasilnya satu aksi reducer. */
export async function submitWalkin(
  { id, draft, pose }: WalkinState,
  mode: KlasikWalkinMode,
  participantName: string | null,
): Promise<WalkinAction> {
  const {
    captchaInput: _captcha,
    dokumenKtp,
    dokumenSelfieKtp,
    dokumenSelfiePose,
    ...typed
  } = draft;
  const data = klasikWalkinDataSchema.safeParse({
    ...typed,
    noHandphone: typed.noHandphone.trim(),
    peragaan: pose.instruction,
  });
  if (!data.success)
    return {
      type: "SAVE_FAILED",
      message: data.error.issues[0]?.message ?? "Isian belum lengkap.",
    };
  try {
    const photos: CreateKlasikWalkin["photos"] = {
      ktp: await toDataUrl("dokumenKtp", dokumenKtp),
      "foto-ktp": await toDataUrl("dokumenSelfieKtp", dokumenSelfieKtp),
      "foto-diri": await toDataUrl("dokumenSelfiePose", dokumenSelfiePose),
    };
    const { registration } = await klasikApi.saveWalkin(id, {
      mode,
      participantName,
      data: data.data,
      photos,
    });
    return { type: "SAVED", registrationCode: registration };
  } catch (error) {
    if (error instanceof UnreadablePhoto)
      return { type: "PHOTO_UNREADABLE", field: error.field };
    return {
      type: "SAVE_FAILED",
      message: apiErrorMessage(error, "Permohonan belum tersimpan. Coba lagi."),
    };
  }
}
