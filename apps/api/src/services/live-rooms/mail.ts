import type { LiveRoomPdkt } from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";

export type MailboxRef = { id: string; status: "open" | "replied" | "deleted" };
export type LiveMail = {
  id: string;
  email: LiveRoomPdkt["email"];
  /** null until the participant sent their answer. */
  reply: string | null;
};

const MAX_CACHED = 100;

/**
 * An email never changes and its answer is written once, while a room is read
 * every second: so the text is read once per status and kept.
 */
const cache = new Map<string, LiveMail>();

export async function loadLiveMail({
  id,
  status,
}: MailboxRef): Promise<LiveMail | null> {
  if (status === "deleted") return null;
  const key = `${id}:${status}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { data, error } = await supabaseAdmin
    .from("pdkt_mailbox_items")
    .select(
      "subject,sender_name,body:inbound_email->>body,attachments:inbound_email->attachments,emails_thread",
    )
    .eq("id", id)
    .single<{
      subject: string | null;
      sender_name: string;
      body: string | null;
      attachments: unknown;
      emails_thread: { isAgent?: boolean; body?: unknown }[] | null;
    }>();
  if (error) throw error;
  const answer = data.emails_thread?.find((email) => email?.isAgent)?.body;
  const mail: LiveMail = {
    id,
    email: {
      subject: data.subject ?? "",
      senderName: data.sender_name,
      body: data.body ?? "",
      attachments: Array.isArray(data.attachments)
        ? data.attachments.filter((item) => typeof item === "string")
        : [],
    },
    reply:
      status === "replied" ? (typeof answer === "string" ? answer : "") : null,
  };
  const oldest = cache.keys().next().value;
  if (cache.size >= MAX_CACHED && oldest) cache.delete(oldest);
  cache.set(key, mail);
  return mail;
}
