import {
  klasikAnswerKey,
  type KlasikCaseInput,
  type KlasikDecision,
  type KlasikReview,
} from "@trainers/types";

const LOW_ADDRESS_SCORE =
  "Nilai alamat dari Dukcapil rendah karena alamatnya ditulis lengkap di formulir. Itu bukan alasan menolak.";

/** Compare a decision with the answer that follows from the case. */
export function reviewDecision(
  item: KlasikCaseInput,
  attempt: Omit<KlasikDecision, "version">,
): KlasikReview {
  const key = klasikAnswerKey(item.debtorType, item.irregularities);
  const shouldReject = key.reasons.length > 0;
  const points = [
    {
      ok: (attempt.decision === "rejected") === shouldReject,
      text: shouldReject
        ? "Permohonan ini seharusnya ditolak."
        : "Permohonan ini seharusnya disetujui.",
    },
  ];
  // A company is not in Dukcapil.
  if (item.debtorType !== "BU")
    points.push({
      ok: attempt.dukcapilChecked,
      text: attempt.dukcapilChecked
        ? "Verifikasi Dukcapil sudah dijalankan."
        : "Verifikasi Dukcapil belum dijalankan sebelum memutuskan.",
    });
  if (shouldReject) {
    const accepted = [...key.reasons, ...key.optional];
    points.push({
      ok:
        attempt.decision === "rejected" &&
        key.reasons.every((reason) => attempt.reasons.includes(reason)) &&
        attempt.reasons.every((reason) => accepted.includes(reason)),
      text: `Alasan yang tepat: ${key.reasons.join(", ")}.${
        key.optional.length > 0
          ? ` Boleh ditambah: ${key.optional.join(", ")}.`
          : ""
      }`,
    });
  }
  const addressNote =
    item.debtorType === "PS" && item.data.addressStyle === "lengkap"
      ? ` ${LOW_ADDRESS_SCORE}`
      : "";
  return {
    passed: points.every(({ ok }) => ok),
    points,
    explanation: `${item.explanation ?? key.explanation}${addressNote}`,
  };
}
