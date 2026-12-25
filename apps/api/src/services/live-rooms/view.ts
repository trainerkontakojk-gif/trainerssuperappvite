import { createHash } from "node:crypto";
import {
  normalizeMessagesForDisplay,
  type LiveRoomParticipant,
  type LiveRoomPdkt,
  type LiveRoomUpdate,
  type LiveRoomView,
} from "@trainers/types";
import { sentAttachments } from "../ketik/history-attachments";
import { readPdktActivity } from "./pdkt-activity";
import { viewerCount } from "./presence";
import type { LiveRoomSnapshot } from "./snapshot";

export type Audience = "pengendali" | "akun" | "tamu";

type Row = LiveRoomSnapshot["participants"][number];

/** Where this participant is in the simulation, for either module. */
export function participantState({
  session,
  mail,
}: Row): LiveRoomParticipant["state"] {
  if (mail) return mail.reply === null ? "berlangsung" : "selesai";
  if (!session) return "menunggu";
  return session.state === "active" ? "berlangsung" : "selesai";
}

function toPdkt(room: LiveRoomSnapshot, row: Row): LiveRoomPdkt | null {
  if (!row.mail) return null;
  const { id, email, reply } = row.mail;
  if (reply !== null)
    return { email, step: "terkirim", since: null, section: null, text: reply };
  return { email, ...readPdktActivity(room.id, row.peserta_id, id) };
}

function toParticipant(
  room: LiveRoomSnapshot,
  row: Row,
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
    state: participantState(row),
    expiresAt: running ? session.expires_at : null,
    turn:
      !running || session.consumer_closed
        ? null
        : !last || last.sender === "agent"
          ? "konsumen"
          : "peserta",
    messages,
    attachments: sentAttachments(stored, session),
    pdkt: toPdkt(room, row),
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
    module: room.module,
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
