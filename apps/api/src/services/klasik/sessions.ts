import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import type {
  KlasikSession,
  KlasikReportRow,
  KlasikHistoryItem,
  KlasikSubmission,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";
import { KlasikError } from "./errors";
import { reviewDecision } from "./review";
import { findPackageRow, getCaseAtVersion } from "./store";

export const linkedRoom = z.object({ status: z.enum(["active", "ended"]) });
const columns =
  "id,packageId:package_id,participantName:participant_name,title,updatedAt:updated_at,completed:revision,queue,room:klasik_rooms(status)";
export async function history(owner: string): Promise<KlasikHistoryItem[]> {
  const { data, error } = await supabaseAdmin
    .from("klasik_sessions")
    .select(columns)
    .eq("owner_id", owner)
    .order("updated_at", { ascending: false })
    .limit(30);
  if (error) throw error;
  return data.map(({ queue, room, ...item }) => ({
    ...item,
    roomStatus: room === null ? undefined : linkedRoom.parse(room).status,
    total: queue.length,
  }));
}
async function find(
  owner: string,
  id: string,
): Promise<(KlasikSession & { reports: KlasikReportRow[] }) | null> {
  const { data, error } = await supabaseAdmin
    .from("klasik_sessions")
    .select(`${columns},entries,reports`)
    .eq("owner_id", owner)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { room, ...item } = data;
  return {
    ...item,
    roomStatus: room === null ? undefined : linkedRoom.parse(room).status,
    total: data.queue.length,
  };
}
export async function session(owner: string, id: string) {
  const result = await find(owner, id);
  if (!result) throw new KlasikError("KLASIK_SESSION_MISSING");
  const { reports: _reports, ...progress } = result;
  return progress;
}
export async function report(owner: string, id: string) {
  const result = await find(owner, id);
  if (!result) throw new KlasikError("KLASIK_SESSION_MISSING");
  if (result.roomStatus === "active")
    throw new KlasikError("KLASIK_ROOM_LOCKED");
  return result.reports;
}
function conflict(): never {
  throw new KlasikError("KLASIK_SESSION_CONFLICT");
}
export async function submit(
  owner: string,
  id: string,
  input: KlasikSubmission,
) {
  const { packageId, participantName, ...answer } = input;
  const previous = await find(owner, id);
  if (
    previous &&
    (previous.packageId !== packageId ||
      previous.participantName !== participantName)
  )
    conflict();
  const existing = previous?.entries.find((e) => e.caseId === answer.caseId);
  if (existing) {
    if (
      !isDeepStrictEqual(existing, {
        ...answer,
        reviewedAt: existing.reviewedAt,
      })
    )
      conflict();
    return existing;
  }
  const { pack, queue } = await packageQueue(packageId);
  if (
    !queue.some(
      (row) => row.id === answer.caseId && row.version === answer.version,
    ) ||
    (previous && !isDeepStrictEqual(previous.queue, queue))
  )
    conflict();
  const entry = { ...answer, reviewedAt: new Date().toISOString() };
  const item = await getCaseAtVersion(answer.caseId, answer.version);
  const review = reviewDecision(item, {
    decision: answer.decision,
    dukcapilChecked: answer.dukcapilChecked,
    reasons: answer.rejections.map((r) => r.reason),
  });
  const reports = [
    ...(previous?.reports ?? []),
    { ...entry, title: item.title, ...review },
  ];
  const table = supabaseAdmin.from("klasik_sessions");
  const write = previous
    ? table
        .update({
          reports,
          entries: [...previous.entries, entry],
          revision: previous.completed + 1,
          updated_at: entry.reviewedAt,
        })
        .eq("id", id)
        .eq("owner_id", owner)
        .eq("revision", previous.completed)
    : table.insert({
        id,
        owner_id: owner,
        package_id: packageId,
        title: pack.title,
        participant_name: participantName,
        queue,
        reports,
        entries: [entry],
      });
  const saved = await write.select("id").maybeSingle();
  if (saved.error?.code === "P0001")
    throw new KlasikError("KLASIK_ROOM_CLOSED");
  if (saved.error && saved.error.code !== "23505") throw saved.error;
  if (!saved.data) conflict();
  return entry;
}

export async function packageQueue(packageId: string) {
  const pack = await findPackageRow(packageId);
  const { data, error } = await supabaseAdmin
    .from("klasik_cases")
    .select("id,version")
    .in("id", pack.case_ids)
    .eq("is_active", true)
    .eq("channel", "OL");
  if (error) throw error;
  const queue = pack.case_ids.flatMap((key) =>
    data.filter((row) => row.id === key),
  );
  return { pack, queue };
}
