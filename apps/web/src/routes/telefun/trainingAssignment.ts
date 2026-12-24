import {
  TELEFUN_LIVE_MODELS,
  type TelefunTrainingConfiguration,
} from "@trainers/types";
import type { TelefunAppSettings } from "./telefunSettings";

/** Current choices as shown in Pengaturan: "Acak, 5 menit, Gemini …". */
export function describeTelefunTraining(settings: TelefunAppSettings): string {
  const consumer =
    settings.consumerTypes.find(
      ({ id }) => id === settings.preferredConsumerTypeId,
    )?.name ?? "Acak";
  const model =
    TELEFUN_LIVE_MODELS.find(({ id }) => id === settings.telefunModelId)
      ?.name ?? settings.telefunModelId;
  return `${consumer}, ${settings.maxCallDuration || 5} menit, ${model}`;
}

/** The training part of the settings; consumer identity is never copied. */
export function buildTelefunTraining(
  settings: TelefunAppSettings,
  scenarioIds: readonly string[],
): TelefunTrainingConfiguration {
  const chosen = new Set(scenarioIds);
  return {
    scenarios: settings.scenarios
      .filter((scenario) => chosen.has(scenario.id))
      .map((scenario) => ({ ...scenario, isActive: true })),
    consumerTypes: settings.consumerTypes,
    preferredConsumerTypeId: settings.preferredConsumerTypeId,
    maxCallDuration: settings.maxCallDuration,
    responsePacingMode: settings.responsePacingMode,
    telefunModelId: settings.telefunModelId,
    telefunTransport: settings.telefunTransport,
  };
}
