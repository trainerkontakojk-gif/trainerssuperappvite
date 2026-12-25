import {
  ketikTrainingConfigurationSchema,
  type KetikTrainingConfiguration,
} from "@trainers/types";
import { supabaseAdmin } from "../../lib/supabase";

/**
 * The open room still waiting for this participant's KETIK simulation. Their
 * first start takes the place (`start_ketik_session`), later ones are normal.
 * `create_live_room` allows one open room per participant.
 */
export async function findOpenLiveRoom(
  participantId: string,
): Promise<{ id: string; configuration: KetikTrainingConfiguration } | null> {
  const { data, error } = await supabaseAdmin
    .from("live_room_participants")
    .select(
      "configuration,session:ketik_sessions(state),room:live_rooms!inner(id)",
    )
    .eq("peserta_id", participantId)
    .eq("room.module", "ketik")
    .neq("room.status", "ditutup")
    .gt("room.closes_at", new Date().toISOString())
    .limit(1)
    .maybeSingle<{
      session: { state: string } | null;
      configuration: unknown;
      room: { id: string };
    }>();
  if (error) throw error;
  if (!data || (data.session && data.session.state !== "discarded"))
    return null;
  return {
    id: data.room.id,
    configuration: ketikTrainingConfigurationSchema.parse(data.configuration),
  };
}
