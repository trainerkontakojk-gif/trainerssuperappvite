import type {
  ChatMessage,
  LiveRoomEntry,
  LiveRoomModule,
  LiveRoomStatus,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { LiveRoomError } from "./errors";
import { loadLiveMail, type LiveMail, type MailboxRef } from "./mail";

const SNAPSHOT_MS = 1_000;

type SessionRow = {
  state: "active" | "ended" | "discarded";
  messages: ChatMessage[] | null;
  expires_at: string;
  consumer_closed: boolean;
  images: unknown;
  imageAlts: unknown;
  history: { messages: ChatMessage[] } | null;
};
export type LiveRoomSnapshot = {
  id: string;
  name: string;
  module: LiveRoomModule;
  status: LiveRoomStatus;
  entry: LiveRoomEntry;
  code: string | null;
  guest_token: string | null;
  mask_names: boolean;
  created_by: string | null;
  closes_at: string;
  participants: {
    peserta_id: string;
    position: number;
    on_stage: boolean;
    peserta: { nama: string };
    session: SessionRow | null;
    mail: LiveMail | null;
  }[];
};

type RoomRow = Omit<LiveRoomSnapshot, "participants"> & {
  participants: (Omit<LiveRoomSnapshot["participants"][number], "mail"> & {
    mailbox: MailboxRef | null;
  })[];
};

/**
 * Fifty viewers polling every two seconds must not mean fifty reads: everyone
 * in a room shares one read per second. The cache is per process, like the
 * viewer list in presence.ts.
 */
const cache = new Map<string, { at: number; value: Promise<unknown> }>();

function shared<T>(key: string, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  for (const [other, entry] of cache)
    if (now - entry.at >= SNAPSHOT_MS) cache.delete(other);
  const hit = cache.get(key);
  if (hit) return hit.value as Promise<T>;
  const value = load();
  cache.set(key, { at: now, value });
  // A failed read is retried by the next request, not served for a second.
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key);
  });
  return value;
}

/** After the trainer changes a room, the next poll must see it. */
export function forgetLiveRoom(id: string): void {
  cache.delete(`room:${id}`);
  for (const key of cache.keys())
    if (key.startsWith("guest:")) cache.delete(key);
}

async function read(id: string): Promise<LiveRoomSnapshot> {
  // Held consumer replies live in ketik_session_responses and are never read
  // here: the audience sees a message only once the participant does.
  const { data, error } = await supabaseAdmin
    .from("live_rooms")
    .select(
      `id,name,module,status,entry,code,guest_token,mask_names,created_by,closes_at,
       participants:live_room_participants(
         peserta_id,position,on_stage,
         peserta:profiler_peserta(nama),
         session:ketik_sessions(state,messages,expires_at,consumer_closed,
           images:snapshot->scenario->images,
           imageAlts:snapshot->scenario->imageAlts,
           history:ketik_history(messages)),
         mailbox:pdkt_mailbox_items(id,status)
       )`,
    )
    .eq("id", id)
    .order("position", { referencedTable: "live_room_participants" })
    .maybeSingle<RoomRow>();
  if (error) throw error;
  if (!data) throw new LiveRoomError("LIVE_ROOM_NOT_FOUND");
  return {
    ...data,
    // Left without a single reply: the participant can start again.
    participants: await Promise.all(
      data.participants.map(async ({ mailbox, ...row }) => ({
        ...row,
        session: row.session?.state === "discarded" ? null : row.session,
        mail: mailbox ? await loadLiveMail(mailbox) : null,
      })),
    ),
  };
}

export async function loadLiveRoom(id: string): Promise<LiveRoomSnapshot> {
  const room = await shared(`room:${id}`, () => read(id));
  return Date.parse(room.closes_at) > Date.now()
    ? room
    : { ...room, status: "ditutup" };
}

/** Room behind a guest link; closing the room or changing the link ends it. */
export async function loadGuestLiveRoom(
  token: string,
): Promise<LiveRoomSnapshot> {
  const id = await shared(`guest:${token}`, async () => {
    const { data, error } = await supabaseAdmin
      .from("live_rooms")
      .select("id")
      .eq("guest_token", token)
      .maybeSingle<{ id: string }>();
    if (error) throw error;
    return data?.id ?? null;
  });
  if (!id) throw new LiveRoomError("LIVE_ROOM_LINK_INVALID");
  const room = await loadLiveRoom(id);
  if (room.status === "ditutup" || room.guest_token !== token)
    throw new LiveRoomError("LIVE_ROOM_LINK_INVALID");
  return room;
}
