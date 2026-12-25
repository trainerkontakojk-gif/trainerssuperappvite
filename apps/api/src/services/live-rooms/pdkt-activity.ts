import {
  can,
  LIVE_PDKT_HEARTBEAT_MS,
  type LivePdktActivity,
  type LiveRoomPdkt,
  type ReportLivePdkt,
} from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { supabaseAdmin } from "../../lib/supabase";
import { getLinkedPesertaId } from "../access/scope";
import { forgetLiveRoom } from "./snapshot";

/** Their screen is closed or asleep after missing three reports. */
const GONE_MS = LIVE_PDKT_HEARTBEAT_MS * 3;
/** Longer than a room can stay open. */
const FORGET_MS = 4 * 60 * 60 * 1_000;

/**
 * Drafts live only in the memory of the single API process, so nothing is
 * recorded; after a deploy the participant's next report fills it again. Move
 * it to shared storage before running a second API instance (see presence.ts).
 */
const activities = new Map<
  string,
  { mailboxId: string; since: number; at: number; activity: LivePdktActivity }
>();
const keyOf = (roomId: string, participantId: string) =>
  `${roomId}:${participantId}`;

export function readPdktActivity(
  roomId: string,
  participantId: string,
  mailboxId: string,
): Pick<LiveRoomPdkt, "step" | "since" | "section" | "text"> {
  const entry = activities.get(keyOf(roomId, participantId));
  if (!entry || entry.mailboxId !== mailboxId)
    return { step: "pergi", since: null, section: null, text: "" };
  if (Date.now() - entry.at > GONE_MS)
    return {
      step: "pergi",
      since: new Date(entry.at).toISOString(),
      section: null,
      text: entry.activity.text,
    };
  return { ...entry.activity, since: new Date(entry.since).toISOString() };
}

type Place = {
  room_id: string;
  mailbox_item_id: string | null;
  mailbox: { status: string } | null;
};

/** This participant's place in an open PDKT room, unless already answered. */
async function findPlace(participantId: string): Promise<Place | null> {
  const { data, error } = await supabaseAdmin
    .from("live_room_participants")
    .select(
      "room_id,mailbox_item_id,mailbox:pdkt_mailbox_items(status),room:live_rooms!inner(id)",
    )
    .eq("peserta_id", participantId)
    .eq("room.module", "pdkt")
    .neq("room.status", "ditutup")
    .gt("room.closes_at", new Date().toISOString())
    .limit(1)
    .maybeSingle<Place>();
  if (error) throw error;
  return data?.mailbox?.status === "replied" ? null : data;
}

/** Puts this email on the participant's place while neither is answered. */
async function showMail(
  place: Place,
  participantId: string,
  mailboxId: string,
): Promise<boolean> {
  if (place.mailbox_item_id === mailboxId) return true;
  const { data: mail, error: mailError } = await supabaseAdmin
    .from("pdkt_mailbox_items")
    .select("id")
    .eq("id", mailboxId)
    .eq("simulation_subject_peserta_id", participantId)
    .eq("status", "open")
    .maybeSingle();
  if (mailError) throw mailError;
  if (!mail) return false;
  let update = supabaseAdmin
    .from("live_room_participants")
    .update({ mailbox_item_id: mailboxId })
    .eq("room_id", place.room_id)
    .eq("peserta_id", participantId);
  update = place.mailbox_item_id
    ? update.eq("mailbox_item_id", place.mailbox_item_id)
    : update.is("mailbox_item_id", null);
  const { data, error } = await update.select("room_id");
  if (error) throw error;
  forgetLiveRoom(place.room_id);
  return data.length > 0;
}

/** Returns whether a live room shows this email. */
export async function reportPdktActivity(
  actor: Actor,
  { mailboxId, participantId: chosen, activity }: ReportLivePdkt,
): Promise<boolean> {
  const participantId = can(actor.role, "simulation.subject.select")
    ? chosen
    : await getLinkedPesertaId(actor.id);
  if (!participantId) return false;
  const place = await findPlace(participantId);
  if (!place || !(await showMail(place, participantId, mailboxId)))
    return false;
  if (activity) {
    const now = Date.now();
    for (const [key, entry] of activities)
      if (now - entry.at > FORGET_MS) activities.delete(key);
    const key = keyOf(place.room_id, participantId);
    const before = activities.get(key);
    const same =
      before?.mailboxId === mailboxId &&
      before.activity.step === activity.step &&
      now - before.at <= GONE_MS;
    activities.set(key, {
      mailboxId,
      activity,
      at: now,
      since: same ? before.since : now,
    });
  }
  return true;
}
