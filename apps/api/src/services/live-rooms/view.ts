import { createHash } from "node:crypto";
import {
  normalizeMessagesForDisplay,
  type LiveRoomParticipant,
  type LiveRoomUpdate,
  type LiveRoomView,
} from "@trainers/types";
import { sentAttachments } from "../ketik/history-attachments";
import { viewerCount } from "./presence";
import type { LiveRoomSnapshot } from "./snapshot";

export type Audience = "pengendali" | "akun" | "tamu";

function toParticipant(
  room: LiveRoomSnapshot,
  row: LiveRoomSnapshot["participants"][number],
  audience: Audience,
): LiveRoomParticipant {
  const { session } = row;
  const guest = audience === "tamu";
  const stored = session?.messages ?? session?.history?.messages ?? [];
  const messages = normalizeMessagesForDisplay(stored).filter(
    (message) => message.sender !== "system",
  );
  const running = session?.state === "active";
  const last = messages.at(-1);
  return {
    id: guest ? `peserta-${row.position}` : row.peserta_id,
    name:
      guest && room.mask_names ? `Peserta ${row.position}` : row.peserta.nama,
    state: !session ? "menunggu" : running ? "berlangsung" : "selesai",
    expiresAt: running ? session.expires_at : null,
    turn:
      !running || session.consumer_closed
        ? null
        : !last || last.sender === "agent"
          ? "konsumen"
          : "peserta",
    messages,
    attachments: sentAttachments(stored, room),
  };
}

function buildView(room: LiveRoomSnapshot, audience: Audience): LiveRoomView {
  const visible =
    audience === "pengendali"
      ? room.participants
      : room.status !== "siaran"
        ? []
        : audience === "tamu"
          ? room.participants.filter((row) => row.on_stage)
          : room.participants;
  const participants = visible.map((row) => toParticipant(room, row, audience));
  return {
    name: room.name,
    status: room.status,
    stage: visible.flatMap((row, index) =>
      row.on_stage ? [participants[index].id] : [],
    ),
    participants,
  };
}

/** Sends the view only when it differs from the one the caller already has. */
export function toUpdate(
  room: LiveRoomSnapshot,
  audience: Audience,
  known: string | undefined,
): LiveRoomUpdate {
  const view = buildView(room, audience);
  const version = createHash("sha256")
    .update(JSON.stringify(view))
    .digest("base64url")
    .slice(0, 16);
  return {
    version,
    now: new Date().toISOString(),
    viewerCount: viewerCount(room.id),
    view: version === known ? null : view,
  };
}
