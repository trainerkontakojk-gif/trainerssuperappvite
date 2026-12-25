import type { LiveRoomUpdate } from "@trainers/types";
import { can } from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { supabaseAdmin } from "../../lib/supabase";
import { LiveRoomError } from "./errors";
import { admitViewer } from "./presence";
import { canManageLiveRoom } from "./rooms";
import {
  loadGuestLiveRoom,
  loadLiveRoom,
  type LiveRoomSnapshot,
} from "./snapshot";
import { participantState, toUpdate } from "./view";

async function linkedParticipant(actor: Actor) {
  const { data, error } = await supabaseAdmin
    .from("profiler_peserta")
    .select("id,batch_name")
    .eq("akun_id", actor.id)
    .maybeSingle<{ id: string; batch_name: string }>();
  if (error) throw error;
  return data;
}

/** An account watches: entry rule first, then their own simulation. */
export async function watchLiveRoom(
  actor: Actor,
  id: string,
  code: string | undefined,
  known: string | undefined,
): Promise<LiveRoomUpdate> {
  const room = await loadLiveRoom(id);
  if (room.status === "ditutup") return toUpdate(room, "akun", known);
  // The room's owner opens this page on the projector and is not audience.
  if (canManageLiveRoom(actor, room)) return toUpdate(room, "akun", known);
  if (room.entry === "proyektor")
    throw new LiveRoomError("LIVE_ROOM_PROJECTOR_ONLY");
  if (room.entry === "kode" && code !== room.code)
    throw new LiveRoomError("LIVE_ROOM_CODE_WRONG");
  const linked = await linkedParticipant(actor);
  const own = room.participants.find((row) => row.peserta_id === linked?.id);
  // Watching the others first would give the answers away.
  if (own && participantState(own) !== "selesai")
    throw new LiveRoomError("LIVE_ROOM_OWN_TURN");
  admitViewer(
    room.id,
    `akun:${actor.id}`,
    can(actor.role, "live.rooms.manage")
      ? "Trainer dan admin"
      : (linked?.batch_name ?? "Akun lain"),
  );
  return toUpdate(room, "akun", known);
}

export async function admitLiveRoomGuest(
  token: string,
  guestId: string,
): Promise<LiveRoomSnapshot> {
  const room = await loadGuestLiveRoom(token);
  admitViewer(room.id, `tamu:${guestId}`, "Tamu");
  return room;
}
