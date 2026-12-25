import { randomUUID } from "node:crypto";
import {
  can,
  ketikTrainingConfigurationSchema,
  telefunTrainingConfigurationSchema,
  wibToday,
  type AssignableModule,
  type AssignableParticipant,
  type AssignKetikScenarios,
  type AssignTelefunScenarios,
  type KetikTrainingConfiguration,
  type SimulationAssignmentSummary,
  type TelefunTrainingConfiguration,
} from "@trainers/types";
import type { Actor } from "../middleware/role";
import { supabaseAdmin } from "../lib/supabase";
import { fetchAllPages } from "../lib/supabase-pagination";
import { UserFacingError } from "../lib/user-facing-error";
import { getLinkedPesertaId } from "./access/scope";
import { findOpenLiveRoom } from "./live-rooms/open-room";
import { getSettingsSnapshot } from "./ketik/settings-history";

/**
 * Scenarios attached to an official participant
 * (plans/markdown/penugasan-peserta-resmi.md). The table is service-role only,
 * so every caller here must already have passed its capability check.
 */

const errors = {
  ASSIGNMENT_FORBIDDEN: [
    403,
    "Hanya admin/trainer yang dapat memilih peserta.",
  ],
  ASSIGNMENT_PARTICIPANT_MISSING: [
    404,
    "Ada peserta yang sudah tidak terdaftar. Muat ulang daftar peserta.",
  ],
  ASSIGNMENT_SCENARIO_MISSING: [
    409,
    "Skenario di Pengaturan sudah berubah. Tutup lalu buka lagi Penugasan.",
  ],
  ASSIGNMENT_CHARACTER_MISSING: [
    400,
    "Karakter konsumen di Pengaturan sudah tidak ada. Pilih lagi di Pengaturan.",
  ],
} as const;

export class SimulationAssignmentError extends UserFacingError {
  readonly status;
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
    this.status = errors[code][0];
  }
}

const KEYS = "peserta_id,scenarios,assigned_at";

/** Official participants who still work here, without personal data. */
export function listAssignableParticipants(): Promise<AssignableParticipant[]> {
  return fetchAllPages<AssignableParticipant>({
    pageSize: 500,
    build: async ({ from, to }) => {
      const { data, error } = await supabaseAdmin
        .from("profiler_peserta")
        .select("id,nama,tim,batch_name,departed:profiler_resignations()")
        .eq("departed.status", "open")
        .lt("departed.last_working_date", wibToday())
        .is("departed", null)
        .order("nama")
        .order("id")
        .range(from, to);
      return {
        data: (data ?? []).map(({ id, nama, tim, batch_name }) => ({
          id,
          nama,
          tim,
          batch_name,
        })),
        error,
      };
    },
  });
}

export function listSimulationAssignments(
  module: AssignableModule,
): Promise<SimulationAssignmentSummary[]> {
  return fetchAllPages<SimulationAssignmentSummary>({
    pageSize: 500,
    build: async ({ from, to }) => {
      const { data, error } = await supabaseAdmin
        .from("simulation_assignments")
        .select(KEYS)
        .eq("module", module)
        .order("peserta_id")
        .range(from, to);
      return {
        data: (data ?? []).map((row) => ({
          participantId: row.peserta_id,
          scenarios: row.scenarios,
          assignedAt: row.assigned_at,
        })),
        error,
      };
    },
  });
}

/** One statement for all participants, so a failure assigns nobody. */
async function save(
  actor: Actor,
  module: AssignableModule,
  participantIds: string[],
  configuration: KetikTrainingConfiguration | TelefunTrainingConfiguration,
): Promise<void> {
  const assignedAt = new Date().toISOString();
  const scenarios = configuration.scenarios.map(({ id, title }) => ({
    id,
    title,
  }));
  const { error } = await supabaseAdmin.from("simulation_assignments").upsert(
    [...new Set(participantIds)].map((peserta_id) => ({
      peserta_id,
      module,
      scenarios,
      configuration,
      assigned_by: actor.id,
      version: randomUUID(),
      assigned_at: assignedAt,
    })),
    { onConflict: "peserta_id,module" },
  );
  if (error?.code === "23503")
    throw new SimulationAssignmentError("ASSIGNMENT_PARTICIPANT_MISSING");
  if (error) throw error;
}

/** The trainer's saved KETIK settings, limited to the chosen scenarios. */
export async function buildKetikConfiguration(
  actor: Actor,
  scenarioIds: string[],
): Promise<KetikTrainingConfiguration> {
  const { settings } = await getSettingsSnapshot(actor.id);
  const wanted = new Set(scenarioIds);
  const scenarios = settings.scenarios
    .filter((scenario) => wanted.has(scenario.id))
    .map((scenario) => ({ ...scenario, isActive: true }));
  if (scenarios.length !== wanted.size)
    throw new SimulationAssignmentError("ASSIGNMENT_SCENARIO_MISSING");
  if (
    settings.activeConsumerTypeId !== "random" &&
    !settings.consumerTypes.some((c) => c.id === settings.activeConsumerTypeId)
  )
    throw new SimulationAssignmentError("ASSIGNMENT_CHARACTER_MISSING");
  // Parsing drops the trainer's identity and templates.
  return ketikTrainingConfigurationSchema.parse({ ...settings, scenarios });
}

export async function assignKetikScenarios(
  actor: Actor,
  { participantIds, scenarioIds }: AssignKetikScenarios,
): Promise<void> {
  await save(
    actor,
    "ketik",
    participantIds,
    await buildKetikConfiguration(actor, scenarioIds),
  );
}

export async function assignTelefunScenarios(
  actor: Actor,
  { participantIds, configuration }: AssignTelefunScenarios,
): Promise<void> {
  await save(actor, "telefun", participantIds, {
    ...configuration,
    scenarios: configuration.scenarios.map((scenario) => ({
      ...scenario,
      isActive: true,
    })),
  });
}

export async function removeSimulationAssignments(
  module: AssignableModule,
  participantIds: string[],
): Promise<void> {
  const { error } = await supabaseAdmin
    .from("simulation_assignments")
    .delete()
    .eq("module", module)
    .in("peserta_id", participantIds);
  if (error) throw error;
}

/**
 * Whose assignment a session uses: the participant picked on an admin/trainer
 * account, or the participant linked to an agent/leader account. "Diri sendiri"
 * on an admin/trainer account has none.
 */
export async function resolveAssignedParticipantId(
  actor: Actor,
  pickedParticipantId: string | null,
): Promise<string | null> {
  const canPick = can(actor.role, "simulation.subject.select");
  if (pickedParticipantId) {
    if (!canPick) throw new SimulationAssignmentError("ASSIGNMENT_FORBIDDEN");
    return pickedParticipantId;
  }
  return canPick ? null : getLinkedPesertaId(actor.id);
}

export async function hasSimulationAssignment(
  module: AssignableModule,
  participantId: string | null,
): Promise<boolean> {
  if (!participantId) return false;
  // An open live room brings its own scenario.
  if (module === "ketik" && (await findOpenLiveRoom(participantId)))
    return true;
  const { count, error } = await supabaseAdmin
    .from("simulation_assignments")
    .select("peserta_id", { count: "exact", head: true })
    .eq("module", module)
    .eq("peserta_id", participantId);
  if (error) throw error;
  return Boolean(count);
}

async function readConfiguration(
  module: AssignableModule,
  participantId: string | null,
): Promise<{ version: string; configuration: unknown } | null> {
  if (!participantId) return null;
  const { data, error } = await supabaseAdmin
    .from("simulation_assignments")
    .select("version,configuration")
    .eq("module", module)
    .eq("peserta_id", participantId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getAssignedKetikConfiguration(
  participantId: string | null,
): Promise<{
  version: string;
  configuration: KetikTrainingConfiguration;
} | null> {
  const row = await readConfiguration("ketik", participantId);
  return (
    row && {
      version: row.version,
      configuration: ketikTrainingConfigurationSchema.parse(row.configuration),
    }
  );
}

export async function getAssignedTelefunConfiguration(
  participantId: string | null,
): Promise<TelefunTrainingConfiguration | null> {
  const row = await readConfiguration("telefun", participantId);
  return row && telefunTrainingConfigurationSchema.parse(row.configuration);
}
