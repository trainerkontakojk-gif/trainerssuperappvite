import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../lib/env";
import { supabaseAdmin } from "../lib/supabase";
import { UserFacingError } from "../lib/user-facing-error";

export const PROFILER_PHOTO_BUCKET = "profiler-foto";
export const PROFILER_PHOTO_TTL_SECONDS = 300;
const STORAGE_ORIGIN = new URL(env.VITE_SUPABASE_URL).origin;
/**
 * Proyek Supabase lama sebelum pindah ke proyek prod sekarang. Sebagian besar
 * foto_url peserta masih memakai alamat proyek ini, padahal file fotonya sudah
 * ada di bucket proyek sekarang dengan path yang sama. Alamat ini dibaca sebagai
 * referensi bucket kita (lalu diberi signed URL), bukan diteruskan apa adanya.
 */
const LEGACY_STORAGE_ORIGINS = ["https://kkeiiwyyefaofljippnj.supabase.co"];
const KNOWN_STORAGE_ORIGINS = new Set([STORAGE_ORIGIN, ...LEGACY_STORAGE_ORIGINS]);
const STORAGE_PHOTO_PATH =
  /^\/storage\/v1\/object\/(?:public|sign)\/(profiler-foto|foto-avatar)\/(.+)$/;
const SIGN_BATCH_SIZE = 100;
const ATTACHMENT_FRAGMENT = "profiler-attachment";

type PhotoReference =
  | { bucket: string; path: string }
  | { url: string };

function parsePhotoReference(value: string): PhotoReference | null {
  let bucket = PROFILER_PHOTO_BUCKET;
  let path = value.replace(/^\/+/, "");
  if (/^[a-z][a-z\d+.-]*:/i.test(value) || value.startsWith("//")) {
    try {
      const url = new URL(value);
      if (
        !["https:", "http:"].includes(url.protocol) || url.username || url.password
      )
        return null;
      const object =
        KNOWN_STORAGE_ORIGINS.has(url.origin) && url.pathname.match(STORAGE_PHOTO_PATH);
      if (!object) return { url: url.href };
      bucket = object[1];
      path = decodeURIComponent(object[2]);
    } catch {
      return null;
    }
  }

  const segments = path.split("/");
  if (
    /[\\?#\p{Cc}]/u.test(path) ||
    segments.some((part) => !part || part === "." || part === "..")
  )
    return null;
  return { bucket, path };
}

/** Keep a stable reference in the database even when the client submits a signed URL. */
export function canonicalProfilerPhotoUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const photo = parsePhotoReference(value.trim());
  if (!photo) return null;
  if ("url" in photo) return photo.url;
  return supabaseAdmin.storage.from(photo.bucket).getPublicUrl(photo.path).data.publicUrl;
}

function signAttachment(actorId: string, path: string, expires: number): string {
  return createHmac("sha256", env.SUPABASE_SERVICE_ROLE_KEY)
    .update(JSON.stringify([ATTACHMENT_FRAGMENT, actorId, path, expires]))
    .digest("base64url");
}

export function authorizeProfilerPhotoAttachment(
  url: string,
  actorId: string,
  path: string,
): string {
  const expires = Date.now() + PROFILER_PHOTO_TTL_SECONDS * 1000;
  const proof = `${expires}.${signAttachment(actorId, path, expires)}`;
  // The fragment stays with the API client when it saves the photo and is not
  // sent to Storage when the preview is loaded.
  const preview = new URL(url);
  preview.hash = `${ATTACHMENT_FRAGMENT}=${proof}`;
  return preview.href;
}

function isAuthorizedAttachment(value: string, actorId: string, path: string): boolean {
  const proof = value.match(/#profiler-attachment=(\d+)\.([A-Za-z0-9_-]{43})$/);
  if (!proof) return false;
  const [, expiry, signature] = proof;
  const expires = Number(expiry);
  if (!Number.isSafeInteger(expires) || expires <= Date.now()) return false;
  const expected = Buffer.from(signAttachment(actorId, path, expires));
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function validateProfilerPhotoUrl(
  value: unknown,
  context: {
    actorId: string;
    participantId?: string;
    currentPhoto?: () => Promise<string | null | undefined>;
  },
): Promise<string | null> {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new UserFacingError("Referensi foto peserta tidak valid.");
  const photo = parsePhotoReference(value.trim());
  if (!photo) throw new UserFacingError("Referensi foto peserta tidak valid.");
  if ("url" in photo) return photo.url;
  const storage = supabaseAdmin.storage.from(photo.bucket);
  const canonical = storage.getPublicUrl(photo.path).data.publicUrl;
  const authorized =
    photo.bucket === PROFILER_PHOTO_BUCKET &&
    (!context.participantId || photo.path.startsWith(`${context.participantId}/`)) &&
    isAuthorizedAttachment(value, context.actorId, photo.path);
  if (!authorized) {
    const current = await context.currentPhoto?.();
    if (canonicalProfilerPhotoUrl(current) === canonical) return canonical;
    throw new UserFacingError("Unggah foto peserta melalui Profiler sebelum menyimpannya.");
  }

  const exists = await storage.exists(photo.path).catch(() => null);
  if (!exists) throw new UserFacingError("Foto peserta belum dapat diperiksa. Silakan coba lagi.");
  if (!exists.data) throw new UserFacingError("Avatar tidak ditemukan di storage");
  return canonical;
}

/**
 * Hapus file foto yang baru dilepas dari satu peserta. Peserta salinan berbagi
 * file yang sama, jadi file yang masih dirujuk peserta mana pun dipertahankan.
 * `false` berarti file mungkin tertinggal; perubahan data peserta tetap berlaku.
 */
export async function removeUnusedProfilerPhoto(
  value: string | null | undefined,
): Promise<boolean> {
  const photo = value ? parsePhotoReference(value) : null;
  if (!photo || !("path" in photo) || photo.bucket !== PROFILER_PHOTO_BUCKET) return true;
  // Alamat lama, URL ter-encode, dan path polos semuanya harus cocok. Pola yang
  // terlalu longgar hanya membuat file dipertahankan.
  const anyAddress = `%${photo.path.replace(/[^\w.-]+/g, "%")}%`;
  try {
    const { data, error } = await supabaseAdmin
      .from("profiler_peserta")
      .select("id")
      .ilike("foto_url", anyAddress)
      .limit(1);
    if (error) throw error;
    if (data.length > 0) return true;
    const removal = await supabaseAdmin.storage.from(photo.bucket).remove([photo.path]);
    if (removal.error) throw removal.error;
    return true;
  } catch (error) {
    console.error("[profiler] unused photo could not be removed", { path: photo.path, error });
    return false;
  }
}

/** Sign only references already selected by an authorized API route. */
export async function signProfilerPhotoUrls(
  values: readonly (string | null | undefined)[],
): Promise<(string | null)[]> {
  const photos = values.map((value) => value ? parsePhotoReference(value) : null);
  const pathsByBucket = new Map<string, Set<string>>();
  for (const photo of photos) {
    if (!photo || !("path" in photo)) continue;
    const paths = pathsByBucket.get(photo.bucket) ?? new Set<string>();
    paths.add(photo.path);
    pathsByBucket.set(photo.bucket, paths);
  }

  const signedByBucket = new Map<string, Map<string, string>>();
  await Promise.all([...pathsByBucket].map(async ([bucket, paths]) => {
    const urls = new Map<string, string>();
    signedByBucket.set(bucket, urls);
    const unique = [...paths];
    const storage = supabaseAdmin.storage.from(bucket);
    for (let i = 0; i < unique.length; i += SIGN_BATCH_SIZE) {
      const { data, error } = await storage.createSignedUrls(
        unique.slice(i, i + SIGN_BATCH_SIZE), PROFILER_PHOTO_TTL_SECONDS,
      );
      if (error) {
        console.warn("[profiler] photo signing unavailable", { bucket });
        break;
      }
      for (const entry of data ?? []) {
        if (!entry.error && entry.path && entry.signedUrl) urls.set(entry.path, entry.signedUrl);
      }
    }
  }));

  return photos.map((photo) => {
    if (!photo) return null;
    if ("url" in photo) return photo.url;
    return signedByBucket.get(photo.bucket)?.get(photo.path) ?? null;
  });
}

export async function withProfilerPhotoUrls<T extends { foto_url?: string | null }>(
  rows: readonly T[],
): Promise<T[]> {
  const urls = await signProfilerPhotoUrls(rows.map((row) => row.foto_url));
  return rows.map((row, index) => row.foto_url ? { ...row, foto_url: urls[index] ?? null } : row);
}

export async function withProfilerPhotoUrl<T extends { foto_url?: string | null }>(
  row: T,
): Promise<T> {
  const [signed] = await withProfilerPhotoUrls([row]);
  return signed;
}
