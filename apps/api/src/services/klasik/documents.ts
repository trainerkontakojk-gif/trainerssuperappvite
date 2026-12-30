import { randomUUID } from "node:crypto";
import sharp from "sharp";
import {
  KLASIK_DOCUMENT_MAX_BYTES,
  type KlasikDocuments,
  type KlasikUploadedDocument,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { KlasikError } from "./errors";

/** Private; see migration 20261229200000_klasik_cases.sql. */
const bucket = () => supabaseAdmin.storage.from("klasik-documents");
/** One practice session; the URLs are not refreshed while it is open. */
const URL_TTL_SECONDS = 60 * 60;
const UNSAVED_UPLOAD_MS = 24 * 60 * 60 * 1000;
const LIST_PAGE = 1000;
const DATA_URL = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,/;

/** URL per path. A file that no longer exists is left out. */
export async function signDocuments(
  paths: string[],
  from = bucket(),
): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data, error } = await from.createSignedUrls(paths, URL_TTL_SECONDS);
  if (error) throw error;
  return new Map(
    data.flatMap(({ path, signedUrl }) =>
      path && signedUrl ? [[path, signedUrl]] : [],
    ),
  );
}

/** A case may only point at files that were really uploaded. */
export async function requireDocuments(paths: string[]): Promise<void> {
  const found = await signDocuments(paths);
  if (paths.some((path) => !found.has(path)))
    throw new KlasikError("KLASIK_DOCUMENT_MISSING");
}

/** A new JPEG, without EXIF data (the place and phone it was taken with). */
const toPhoto = (bytes: Buffer): Promise<Buffer> =>
  sharp(bytes, { limitInputPixels: 64_000_000 })
    .rotate()
    .resize(2000, 2000, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "white" })
    .jpeg({ quality: 85 })
    .toBuffer()
    .catch(() => {
      throw new KlasikError("KLASIK_DOCUMENT_INVALID");
    });

export async function readPhoto(dataUrl: string): Promise<Buffer> {
  const { bytes, type } = await readDataUrl(dataUrl);
  if (type !== "image/jpeg") throw new KlasikError("KLASIK_DOCUMENT_INVALID");
  return bytes;
}

/** A photo becomes a new JPEG; a PDF is stored unchanged. */
async function readDataUrl(dataUrl: string) {
  const match = DATA_URL.exec(dataUrl);
  const bytes = Buffer.from(dataUrl.slice(match?.[0].length ?? 0), "base64");
  if (!match || bytes.length === 0 || bytes.length > KLASIK_DOCUMENT_MAX_BYTES)
    throw new KlasikError("KLASIK_DOCUMENT_INVALID");
  if (match[1] === "application/pdf") {
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
      throw new KlasikError("KLASIK_DOCUMENT_INVALID");
    return { bytes, type: "application/pdf", extension: "pdf" };
  }
  return {
    bytes: await toPhoto(bytes),
    type: "image/jpeg",
    extension: "jpg",
  };
}

export async function uploadDocument(
  dataUrl: string,
): Promise<KlasikUploadedDocument> {
  const { bytes, type, extension } = await readDataUrl(dataUrl);
  const path = `${randomUUID()}.${extension}`;
  const { error } = await bucket().upload(path, bytes, { contentType: type });
  if (error) throw error;
  await removeAbandonedUploads();
  const url = (await signDocuments([path])).get(path);
  if (!url) throw new Error("uploaded KLASIK document could not be signed");
  return { path, url };
}

async function usedPaths(): Promise<Set<string>> {
  const rows = await fetchAllPages<{ documents: unknown }>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("klasik_cases")
        .select("documents")
        .order("id")
        .range(from, to),
  });
  return new Set(
    rows.flatMap(({ documents }) =>
      Object.values(documents as KlasikDocuments),
    ),
  );
}

/**
 * Delete files no case points at anymore. The save itself already succeeded,
 * so a failure is only logged; `removeAbandonedUploads` picks them up later.
 */
export async function removeUnusedDocuments(paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  try {
    const used = await usedPaths();
    const unused = paths.filter((path) => !used.has(path));
    if (unused.length === 0) return;
    const { error } = await bucket().remove(unused);
    if (error) throw error;
  } catch (error) {
    console.error("[klasik] unused documents could not be removed", error);
  }
}

/** Files that were uploaded in an editor that was closed without saving. */
async function removeAbandonedUploads(): Promise<void> {
  const before = Date.now() - UNSAVED_UPLOAD_MS;
  const abandoned: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const { data, error } = await bucket().list("", {
      limit: LIST_PAGE,
      offset,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) {
      console.error("[klasik] uploads could not be listed", error);
      return;
    }
    for (const { name, created_at: at } of data)
      if (at && Date.parse(at) < before) abandoned.push(name);
    if (data.length < LIST_PAGE) break;
  }
  await removeUnusedDocuments(abandoned);
}
