import { LIVE_ROOM_MAX_VIEWERS, LIVE_ROOM_POLL_MS } from "@trainers/types";
import { LiveRoomError } from "./errors";

/** Gone after missing five polls. */
const PRESENT_MS = LIVE_ROOM_POLL_MS * 5;

/**
 * Who is watching right now, kept in memory of the single API process: it
 * fills again within one poll after a deploy. Move it to the database before
 * running a second API instance.
 */
const rooms = new Map<string, Map<string, { group: string; at: number }>>();

function present(roomId: string) {
  const now = Date.now();
  for (const [id, viewers] of rooms) {
    for (const [key, viewer] of viewers)
      if (now - viewer.at > PRESENT_MS) viewers.delete(key);
    if (viewers.size === 0) rooms.delete(id);
  }
  return rooms.get(roomId);
}

/** Marks a viewer as present; a new viewer is refused when the room is full. */
export function admitViewer(roomId: string, key: string, group: string): void {
  const viewers = present(roomId) ?? new Map();
  if (!viewers.has(key) && viewers.size >= LIVE_ROOM_MAX_VIEWERS)
    throw new LiveRoomError("LIVE_ROOM_FULL");
  viewers.set(key, { group, at: Date.now() });
  rooms.set(roomId, viewers);
}

export function viewerCount(roomId: string): number {
  return present(roomId)?.size ?? 0;
}

export function viewerGroups(
  roomId: string,
): { group: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const { group } of present(roomId)?.values() ?? [])
    counts.set(group, (counts.get(group) ?? 0) + 1);
  return [...counts]
    .map(([group, count]) => ({ group, count }))
    .sort((a, b) => a.group.localeCompare(b.group, "id", { numeric: true }));
}
