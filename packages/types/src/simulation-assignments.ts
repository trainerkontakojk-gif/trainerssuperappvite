import { z } from "zod";
import { TELEFUN_TRANSPORTS } from "./ai-models";

/**
 * Scenario assignments attached to an official participant (peserta resmi):
 * whoever picks that name starts with the assigned scenario on any device.
 * PDKT has no row here; the email itself names its participant.
 */
export const ASSIGNABLE_MODULES = ["ketik", "telefun"] as const;
export type AssignableModule = (typeof ASSIGNABLE_MODULES)[number];

export const ASSIGNMENT_MAX_PARTICIPANTS = 200;
export const PDKT_MAX_RECIPIENTS = 50;

const participantIds = z
  .array(z.uuid())
  .min(1)
  .max(ASSIGNMENT_MAX_PARTICIPANTS);

/** KETIK: the server copies the trainer's saved settings itself. */
export const assignKetikScenariosSchema = z.strictObject({
  participantIds,
  scenarioIds: z.array(z.string().min(1).max(200)).min(1).max(100),
});
export type AssignKetikScenarios = z.infer<typeof assignKetikScenariosSchema>;

const text = z.string().max(20_000);
/**
 * Training part of the Telefun settings. Sent by the trainer's browser because
 * the built-in scenarios exist only there; consumer identity is never copied.
 */
export const telefunTrainingConfigurationSchema = z.object({
  scenarios: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        title: z.string().min(1).max(500),
        instruction: text,
        isActive: z.boolean(),
        category: z.string().max(200).optional(),
        script: text.optional(),
      }),
    )
    .min(1)
    .max(100),
  consumerTypes: z
    .array(
      z.object({
        id: z.string().min(1).max(200),
        name: z.string().max(500),
        gender: z.string().max(50),
        description: text,
        difficulty: z.string().max(50).optional(),
      }),
    )
    .min(1)
    .max(100),
  preferredConsumerTypeId: z.string().max(200),
  maxCallDuration: z.number().finite().min(0).max(60),
  responsePacingMode: z.enum(["realistic", "training_fast"]),
  telefunModelId: z.string().min(1).max(200),
  telefunTransport: z.enum(TELEFUN_TRANSPORTS).optional(),
});
export type TelefunTrainingConfiguration = z.infer<
  typeof telefunTrainingConfigurationSchema
>;

export const assignTelefunScenariosSchema = z.strictObject({
  participantIds,
  configuration: telefunTrainingConfigurationSchema,
});
export type AssignTelefunScenarios = z.infer<
  typeof assignTelefunScenariosSchema
>;

/** KLASIK: one case package, by reference (plans/markdown/klasik-penugasan.md). */
export const assignKlasikPackageSchema = z.strictObject({
  participantIds,
  packageId: z.uuid(),
});
export type AssignKlasikPackage = z.infer<typeof assignKlasikPackageSchema>;

export const removeAssignmentsSchema = z.strictObject({ participantIds });

export interface AssignableParticipant {
  id: string;
  nama: string;
  tim: string;
  batch_name: string;
}

export interface SimulationAssignmentSummary {
  participantId: string;
  scenarios: { id: string; title: string }[];
  assignedAt: string;
}

/** What the picker may know: that a scenario is ready, never which one. */
export interface SimulationAssignmentStatus {
  assigned: boolean;
}
