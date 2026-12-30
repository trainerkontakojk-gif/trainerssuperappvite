import {
  can,
  type AssignKlasikPackage,
  type KlasikPackageOption,
  type SimulationAssignmentSummary,
} from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { resolveAssignedParticipantId } from "../simulation-assignments";
import { KlasikError } from "./errors";
import { listPackageOptions } from "./store";

/** plans/markdown/klasik-penugasan.md */
const table = () => supabaseAdmin.from("klasik_assignments");

export function listAssignments(): Promise<SimulationAssignmentSummary[]> {
  return fetchAllPages<SimulationAssignmentSummary>({
    pageSize: 500,
    build: async ({ from, to }) => {
      const { data, error } = await table()
        .select(
          "peserta_id,assigned_at,package:klasik_packages!inner(id,title)",
        )
        .order("peserta_id")
        .range(from, to);
      return {
        data: (data ?? []).map((row) => ({
          participantId: row.peserta_id,
          scenarios: [row.package].flat(),
          assignedAt: row.assigned_at,
        })),
        error,
      };
    },
  });
}

/** One statement for all participants, so a failure assigns nobody. */
export async function assignPackage(
  actorId: string,
  { participantIds, packageId }: AssignKlasikPackage,
): Promise<void> {
  const assignedAt = new Date().toISOString();
  const { error } = await table().upsert(
    [...new Set(participantIds)].map((peserta_id) => ({
      peserta_id,
      package_id: packageId,
      assigned_by: actorId,
      assigned_at: assignedAt,
    })),
    { onConflict: "peserta_id" },
  );
  if (error?.code === "23503")
    throw new KlasikError(
      error.message.includes("klasik_assignments_package_id_fkey")
        ? "KLASIK_PACKAGE_NOT_FOUND"
        : "KLASIK_ASSIGNMENT_PARTICIPANT",
    );
  if (error) throw error;
}

export async function removeAssignments(
  participantIds: string[],
): Promise<void> {
  const { error } = await table().delete().in("peserta_id", participantIds);
  if (error) throw error;
}

/**
 * The package someone verifies: the one assigned to the participant. An
 * admin/trainer practising as themselves tries the first with active cases.
 */
export async function practicePackage(
  actor: Actor,
  pickedParticipantId: string | null,
): Promise<KlasikPackageOption | null> {
  const participantId = await resolveAssignedParticipantId(
    actor,
    pickedParticipantId,
  );
  if (!participantId) {
    if (!can(actor.role, "simulation.subject.select")) return null;
    const options = await listPackageOptions();
    return options.find(({ caseCount }) => caseCount > 0) ?? null;
  }
  const { data, error } = await table()
    .select("package_id")
    .eq("peserta_id", participantId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const options = await listPackageOptions();
  return options.find(({ id }) => id === data.package_id) ?? null;
}
