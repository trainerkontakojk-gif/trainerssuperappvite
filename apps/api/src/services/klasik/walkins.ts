import { randomInt } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  KLASIK_WALKIN_DEBTORS,
  formatKlasikRegistration,
  type CreateKlasikWalkin,
  type KlasikWalkin,
  type KlasikWalkinData,
  type KlasikWalkinItem,
  type KlasikWalkinMode,
  type KlasikWalkinPage,
  type KlasikWalkinStatus,
  type KlasikWalkinVerification,
  type VerifyKlasikWalkin,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { readPhoto, signDocuments } from "./documents";
import { KlasikError } from "./errors";
import {
  WALKIN_PHOTO_SLOTS,
  toWalkinApplication,
  walkinPhotoPath,
} from "./walkin-application";

/** Private; see migration 20261230130000_klasik_walkins.sql. */
const bucket = () => supabaseAdmin.storage.from("klasik-walkins");
const table = () => supabaseAdmin.from("klasik_walkins");
const COLUMNS =
  "id,owner_id,participant_name,mode,registration,data,status,verification,created_at";
const PAGE = 30;

/** Who asks: a manager sees and deletes every walk-in, others only their own. */
export interface WalkinViewer {
  id: string;
  manages: boolean;
}
interface WalkinRow {
  id: string;
  owner_id: string | null;
  participant_name: string | null;
  mode: KlasikWalkinMode;
  registration: string;
  data: KlasikWalkinData;
  status: KlasikWalkinStatus;
  verification: KlasikWalkinVerification | null;
  created_at: string;
}

const photoPaths = (id: string) =>
  WALKIN_PHOTO_SLOTS.map((slot) => walkinPhotoPath(id, slot));

async function removePhotos(id: string): Promise<void> {
  const { error } = await bucket().remove(photoPaths(id));
  if (error) throw error;
}

async function findRow(id: string): Promise<WalkinRow | null> {
  const { data, error } = await table()
    .select(COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data as WalkinRow | null;
}

async function ownerNames(rows: WalkinRow[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap((row) => row.owner_id ?? []))];
  if (ids.length === 0) return new Map();
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("id,full_name")
    .in("id", ids);
  if (error) throw error;
  return new Map(
    data.flatMap(({ id, full_name: name }) => (name ? [[id, name]] : [])),
  );
}

const toItem = (
  row: WalkinRow,
  viewer: WalkinViewer,
  names: ReadonlyMap<string, string>,
): KlasikWalkinItem => ({
  id: row.id,
  mode: row.mode,
  status: row.status,
  participantName: row.participant_name,
  ownerName: (row.owner_id && names.get(row.owner_id)) || null,
  isOwner: row.owner_id === viewer.id,
  registration: row.registration,
  debtorName: row.data.namaLengkap,
  createdAt: row.created_at,
});

export async function listWalkins(
  viewer: WalkinViewer,
  before?: string,
): Promise<KlasikWalkinPage> {
  let query = table()
    .select(COLUMNS)
    .order("created_at", { ascending: false })
    .limit(PAGE + 1);
  if (!viewer.manages) query = query.eq("owner_id", viewer.id);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query;
  if (error) throw error;
  const rows = (data as WalkinRow[]).slice(0, PAGE);
  const names = await ownerNames(rows);
  return {
    items: rows.map((row) => toItem(row, viewer, names)),
    next: data.length > PAGE ? rows[PAGE - 1].created_at : null,
  };
}

export async function getWalkin(
  viewer: WalkinViewer,
  id: string,
): Promise<KlasikWalkin> {
  const row = await findRow(id);
  // The same answer as for a deleted one: an id tells nothing about others.
  if (!row || (row.owner_id !== viewer.id && !viewer.manages))
    throw new KlasikError("KLASIK_WALKIN_MISSING");
  const [names, urls] = await Promise.all([
    ownerNames([row]),
    signDocuments(photoPaths(id), bucket()),
  ]);
  return {
    ...toItem(row, viewer, names),
    application: toWalkinApplication(
      {
        id,
        registration: row.registration,
        data: row.data,
        registeredAt: row.created_at,
      },
      urls,
    ),
    verification: row.verification,
  };
}

const newRegistration = (data: KlasikWalkinData) =>
  formatKlasikRegistration(
    "WI",
    KLASIK_WALKIN_DEBTORS[data.jenisDebitur],
    Date.now(),
    Array.from({ length: 14 }, () => randomInt(10)).join(""),
  );

/** Safe to repeat: an id that this account already saved is returned as it is. */
export async function createWalkin(
  ownerId: string,
  id: string,
  input: CreateKlasikWalkin,
): Promise<{ id: string; registration: string }> {
  const saved = (row: WalkinRow) => {
    if (row.owner_id !== ownerId)
      throw new KlasikError("KLASIK_WALKIN_CONFLICT");
    return { id, registration: row.registration };
  };
  const previous = await findRow(id);
  if (previous) return saved(previous);

  const photos = await Promise.all(
    WALKIN_PHOTO_SLOTS.map(async (slot) => ({
      path: walkinPhotoPath(id, slot),
      bytes: await readPhoto(input.photos[slot]),
    })),
  );
  const registration = newRegistration(input.data);
  try {
    // Every upload settles before a failure is cleaned up, so none lands later.
    const uploads = await Promise.allSettled(
      photos.map(async ({ path, bytes }) => {
        const { error } = await bucket().upload(path, bytes, {
          contentType: "image/jpeg",
          cacheControl: "0",
          upsert: true,
        });
        if (error) throw error;
      }),
    );
    for (const upload of uploads)
      if (upload.status === "rejected") throw upload.reason;
    const { error } = await table().insert({
      id,
      owner_id: ownerId,
      participant_name: input.participantName,
      mode: input.mode,
      registration,
      data: input.data,
    });
    if (error) throw error;
  } catch (error) {
    // The same form sent twice at once: the other request saved it.
    const winner = await findRow(id);
    if (winner) return saved(winner);
    await removePhotos(id).catch((cause: unknown) =>
      console.error("[klasik] walk-in photos could not be removed", id, cause),
    );
    throw error;
  }
  return { id, registration };
}

/** registered → verified, once. The same decision sent again is accepted. */
export async function verifyWalkin(
  ownerId: string,
  id: string,
  input: VerifyKlasikWalkin,
): Promise<KlasikWalkinVerification> {
  const verification = { ...input, reviewedAt: new Date().toISOString() };
  const { data, error } = await table()
    .update({ status: "verified", verification })
    .eq("id", id)
    .eq("owner_id", ownerId)
    .eq("mode", "alur")
    .eq("status", "registered")
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (data) return verification;

  const row = await findRow(id);
  if (!row || row.owner_id !== ownerId || !row.verification)
    throw new KlasikError("KLASIK_WALKIN_MISSING");
  const { reviewedAt: _reviewedAt, ...decision } = row.verification;
  if (!isDeepStrictEqual(decision, input))
    throw new KlasikError("KLASIK_WALKIN_CONFLICT");
  return row.verification;
}

/**
 * Photos first: when that fails the row still points at them, so the manager
 * can try again and no photo is left behind unseen.
 */
export async function deleteWalkin(id: string): Promise<void> {
  if (!(await findRow(id))) throw new KlasikError("KLASIK_WALKIN_MISSING");
  try {
    await removePhotos(id);
  } catch (error) {
    console.error("[klasik] walk-in photos could not be deleted", id, error);
    throw new KlasikError("KLASIK_WALKIN_PHOTO_DELETE");
  }
  const { error } = await table().delete().eq("id", id);
  if (error) throw error;
}
