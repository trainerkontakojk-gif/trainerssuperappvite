import type { PdktIdentity, PdktScenario } from "@trainers/types";
import { pdktClient, unwrapResponse } from "../../../lib/api";
import {
  generatePdktSessionConfig,
  type PdktAppSettings,
} from "../pdktSettings";

export interface CreatedPdktEmail {
  id: string;
  /** Only when several participants each got a copy. */
  createdCount?: number;
  failedNames?: string[];
}

/**
 * One consumer email from a scenario and the account's settings. No recipient:
 * for the account itself; several: one AI email, copied to each of them.
 */
export async function createPdktEmail(
  settings: PdktAppSettings,
  scenario: PdktScenario,
  recipientIds: readonly string[],
): Promise<CreatedPdktEmail> {
  const fallbackIdentity = (await unwrapResponse(
    await pdktClient["generate-identity"].$post({ json: {} }),
  )) as PdktIdentity;
  const config = generatePdktSessionConfig(
    settings,
    scenario,
    fallbackIdentity,
  );
  const [onlyRecipient] = recipientIds;
  return (await unwrapResponse(
    await pdktClient.session.create.$post({
      json: {
        scenarioId: scenario.id,
        scenarioDraft: scenario,
        consumerTypeId: config.consumerType.id,
        consumerTypeDraft: config.consumerType,
        identity: config.identity,
        enableImageGeneration: config.enableImageGeneration,
        selectedModel: config.selectedModel,
        resolvedConsumerNameMentionPattern:
          config.resolvedConsumerNameMentionPattern,
        writingStyleMode: config.writingStyleMode,
        client_request_id: crypto.randomUUID(),
        ...(recipientIds.length > 1
          ? { participantIds: [...recipientIds] }
          : {
              simulationSubject: onlyRecipient
                ? {
                    type: "participant" as const,
                    participantId: onlyRecipient,
                  }
                : { type: "self" as const },
            }),
      },
    }),
  )) as CreatedPdktEmail;
}

/** Files an email that was written but not saved; returns its mailbox id. */
export async function savePdktEmailDraft(token: string): Promise<string> {
  return (await unwrapResponse(
    await pdktClient.mailbox.batch.$post({
      json: { mailboxDraftToken: token },
    }),
  )) as string;
}
