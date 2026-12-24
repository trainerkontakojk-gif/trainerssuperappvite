import { KETIK_PDKT_MODELS, type KetikAppSettings } from "@trainers/types";

/** Current choices as shown in Pengaturan: "Acak, 5 menit, GPT …". */
export function describeKetikTraining(settings: KetikAppSettings): string {
  const consumer =
    settings.consumerTypes.find(
      ({ id }) => id === settings.activeConsumerTypeId,
    )?.name ?? "Acak";
  const model =
    KETIK_PDKT_MODELS.find(({ id }) => id === settings.selectedModel)?.name ??
    settings.selectedModel;
  return `${consumer}, ${settings.simulationDuration} menit, ${model}`;
}
