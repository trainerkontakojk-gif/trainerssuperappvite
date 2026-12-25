import { randomBytes, randomInt } from "node:crypto";
import {
  can,
  LIVE_ROOM_CODE_LENGTH,
  nextLiveRoomStatus,
  type CreateLiveRoom,
  type LiveRoomAction,
  type LiveRoomControl,
  type LiveRoomSummary,
} from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { externalizeScenarioAttachments } from "../../lib/scenario-attachments";
import { supabaseAdmin } from "../../lib/supabase";
import { buildKetikConfiguration } from "../simulation-assignments";
import { LiveRoomError } from "./errors";
import { viewerGroups } from "./presence";
import {
  forgetLiveRoom,
  loadLiveRoom,
  type LiveRoomSnapshot,
} from "./snapshot";
import { toUpdate } from "./view";

// Without 0/O, 1/I/L: the code is read aloud in class.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () =>
  Array.from(
    { length: LIVE_ROOM_CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  ).join("");
const newGuestToken = () => randomBytes(24).toString("base64url");

/** The trainer who made the room, or any admin. */
export function canManageLiveRoom(
  actor: Actor,
  room: Pick<LiveRoomSnapshot, "created_by">,
): boolean {
  return (
    can(actor.role, "live.rooms.manage") &&
    (actor.role === "admin" || room.created_by === actor.id)
  );
}

async function requireManagedRoom(actor: Actor, id: string) {
  const room = await loadLiveRoom(id);
  if (!canManageLiveRoom(actor, room))
    throw new LiveRoomError("LIVE_ROOM_FORBIDDEN");
  return room;
}

async function requireOpenRoom(actor: Actor, id: string) {
  const room = await requireManagedRoom(actor, id);
  if (room.status === "ditutup") throw new LiveRoomError("LIVE_ROOM_NOT_FOUND");
  return room;
}

export async function listLiveRooms(actor: Actor): Promise<LiveRoomSummary[]> {
  const { data, error } = await supabaseAdmin
    .from("live_rooms")
    .select(
      "id,name,status,entry,created_by,participants:live_room_participants(position)",
    )
    .neq("status", "ditutup")
    .gt("closes_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []).flatMap((row) => {
    const canManage = canManageLiveRoom(actor, row);
    if (row.entry === "proyektor" && !canManage) return [];
    return [
      {
        id: row.id,
        name: row.name,
        status: row.status,
        entry: row.entry,
        participantCount: row.participants.length,
        canManage,
      },
    ];
  });
}

export async function createLiveRoom(
  actor: Actor,
  input: CreateLiveRoom,
): Promise<{ id: string }> {
  const configuration = await externalizeScenarioAttachments(
    await buildKetikConfiguration(actor, [input.scenarioId]),
  );
  const { data, error } = await supabaseAdmin.rpc("create_live_room", {
    p_created_by: actor.id,
    p_name: input.name,
    p_scenario_title: configuration.scenarios[0].title,
    p_configuration: configuration,
    p_entry: input.entry,
    p_code: input.entry === "kode" ? newCode() : null,
    p_guest_token: input.guestLink ? newGuestToken() : null,
    p_mask_names: input.maskNames,
    p_peserta: input.participantIds,
  });
  if (error?.code === "PT409")
    throw new LiveRoomError("LIVE_ROOM_PARTICIPANT_BUSY");
  if (error?.code === "23503")
    throw new LiveRoomError("LIVE_ROOM_PARTICIPANT_MISSING");
  if (error) throw error;
  return { id: data as string };
}

export async function getLiveRoomControl(
  actor: Actor,
  id: string,
  known: string | undefined,
): Promise<LiveRoomControl> {
  const room = await requireManagedRoom(actor, id);
  return {
    ...toUpdate(room, "pengendali", known),
    entry: room.entry,
    code: room.code,
    guestToken: room.guest_token,
    closesAt: room.closes_at,
    viewers: viewerGroups(room.id),
  };
}

export async function changeLiveRoomStatus(
  actor: Actor,
  id: string,
  action: LiveRoomAction,
): Promise<void> {
  const room = await requireManagedRoom(actor, id);
  const next = nextLiveRoomStatus(room.status, action);
  if (!next) throw new LiveRoomError("LIVE_ROOM_CHANGED");
  const { data, error } = await supabaseAdmin
    .from("live_rooms")
    .update({
      status: next,
      ...(next === "ditutup" ? { code: null, guest_token: null } : {}),
    })
    .eq("id", id)
    .eq("status", room.status)
    .select("id");
  if (error) throw error;
  forgetLiveRoom(id);
  if (!data?.length) throw new LiveRoomError("LIVE_ROOM_CHANGED");
}

export async function setLiveRoomStage(
  actor: Actor,
  id: string,
  participantIds: string[],
): Promise<void> {
  const room = await requireOpenRoom(actor, id);
  const known = new Set(room.participants.map((row) => row.peserta_id));
  if (!participantIds.every((participantId) => known.has(participantId)))
    throw new LiveRoomError("LIVE_ROOM_PARTICIPANT_MISSING");
  // One statement, so the screen never shows a half-changed choice.
  const { error } = await supabaseAdmin.from("live_room_participants").upsert(
    room.participants.map(({ peserta_id, position }) => ({
      room_id: id,
      peserta_id,
      position,
      on_stage: participantIds.includes(peserta_id),
    })),
    { onConflict: "room_id,peserta_id" },
  );
  if (error) throw error;
  forgetLiveRoom(id);
}

/** Makes a guest link, or replaces it so the old one stops working. */
export async function renewLiveRoomGuestLink(
  actor: Actor,
  id: string,
): Promise<void> {
  const room = await requireOpenRoom(actor, id);
  const { data, error } = await supabaseAdmin
    .from("live_rooms")
    .update({ guest_token: newGuestToken() })
    .eq("id", id)
    .eq("status", room.status)
    .select("id");
  if (error) throw error;
  forgetLiveRoom(id);
  if (!data?.length) throw new LiveRoomError("LIVE_ROOM_CHANGED");
}
