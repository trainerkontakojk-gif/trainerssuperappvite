import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import type { KlasikRoom, KlasikRoomStatus } from "@trainers/types";
import { supabaseAdmin as db } from "../../lib/supabase";
import { KlasikError } from "./errors";
import { linkedRoom, packageQueue, session } from "./sessions";

const columns = "id,host_id,package_id,title,queue,status";
type RoomRow = {
  id: string;
  host_id: string | null;
  package_id: string;
  title: string;
  queue: { id: string; version: number }[];
  status: KlasikRoomStatus;
};

async function readRoom(id: string): Promise<RoomRow> {
  const { data, error } = await db
    .from("klasik_rooms")
    .select(columns)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KlasikError("KLASIK_ROOM_MISSING");
  return data;
}
async function snapshot(room: RoomRow): Promise<KlasikRoom> {
  const { data, error } = await db
    .from("klasik_sessions")
    .select("name:participant_name,completed:revision")
    .eq("room_id", room.id)
    .order("participant_name")
    .order("id");
  if (error) throw error;
  return {
    id: room.id,
    packageId: room.package_id,
    title: room.title,
    total: room.queue.length,
    status: room.status,
    members: data,
  };
}
export async function currentRoom(host: string) {
  const { data, error } = await db
    .from("klasik_rooms")
    .select(columns)
    .eq("host_id", host)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw error;
  return data ? snapshot(data) : null;
}
export async function monitor(host: string, id: string) {
  const room = await readRoom(id);
  if (room.host_id !== host) throw new KlasikError("KLASIK_ROOM_MISSING");
  return snapshot(room);
}
export async function createRoom(host: string, packageId: string) {
  const { pack, queue } = await packageQueue(packageId);
  if (!queue.length) throw new KlasikError("KLASIK_PACKAGE_CHANGED");
  const { data, error } = await db
    .from("klasik_rooms")
    .insert({ host_id: host, package_id: packageId, title: pack.title, queue })
    .select(columns)
    .single();
  if (error?.code === "23505") throw new KlasikError("KLASIK_ROOM_BUSY");
  if (error) throw error;
  return snapshot(data);
}
export async function endRoom(host: string, id: string) {
  const { error } = await db
    .from("klasik_rooms")
    .update({ status: "ended" })
    .eq("host_id", host)
    .eq("id", id)
    .eq("status", "active");
  if (error) throw error;
  return monitor(host, id);
}
export async function joinRoom(owner: string, id: string) {
  const room = await readRoom(id);
  if (room.status !== "active") throw new KlasikError("KLASIK_ROOM_CLOSED");
  if (room.host_id === owner) throw new KlasikError("KLASIK_ROOM_HOST");
  const { queue } = await packageQueue(room.package_id);
  if (!isDeepStrictEqual(queue, room.queue))
    throw new KlasikError("KLASIK_PACKAGE_CHANGED");
  const profile = await db
    .from("profiles")
    .select("full_name")
    .eq("id", owner)
    .single();
  if (profile.error) throw profile.error;
  const { error } = await db.from("klasik_sessions").insert({
    id: randomUUID(),
    owner_id: owner,
    room_id: id,
    participant_name: profile.data.full_name || "Peserta",
    package_id: room.package_id,
    title: room.title,
    queue,
    entries: [],
    reports: [],
    revision: 0,
  });
  if (error?.code === "P0001") throw new KlasikError("KLASIK_ROOM_CLOSED");
  if (error && error.code !== "23505") throw error;
  const member = await db
    .from("klasik_sessions")
    .select("id")
    .eq("room_id", id)
    .eq("owner_id", owner)
    .single();
  if (member.error) throw member.error;
  return session(owner, member.data.id);
}
export async function roomStatus(
  owner: string,
  id: string,
): Promise<KlasikRoomStatus> {
  const { data, error } = await db
    .from("klasik_sessions")
    .select("room:klasik_rooms(status)")
    .eq("owner_id", owner)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data?.room) throw new KlasikError("KLASIK_ROOM_MISSING");
  return linkedRoom.parse(data.room).status;
}

export async function requireDiscussionOpen(owner: string, caseId: string) {
  const { data, error } = await db
    .from("klasik_sessions")
    .select("id,klasik_rooms!inner(status)")
    .eq("owner_id", owner)
    .eq("klasik_rooms.status", "active")
    .contains("queue", JSON.stringify([{ id: caseId }]))
    .limit(1);
  if (error) throw error;
  if (data.length) throw new KlasikError("KLASIK_ROOM_LOCKED");
}
