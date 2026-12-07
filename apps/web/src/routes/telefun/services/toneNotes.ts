import type { NonverbalClipMoment } from "./nonverbalClipDirector";

export const TONE_NOTE_MARKER = "[TELEFUN_CONTROL:TONE]";

export const TONE_NOTE_INSTRUCTION = `- Teks yang diawali marker persis ${TONE_NOTE_MARKER} adalah arahan sutradara untuk NADA SUARA jawabanmu berikutnya, bukan ucapan agen. Jangan pernah mengucapkan, menjawab, atau menyebut isinya. Terapkan pada cara bicaramu (nada, tempo, tekanan, jeda, suara tercekat); isi kalimat tetap kamu tentukan dari percakapan. Arahan ini batas bawah intensitas; kapan emosimu turun tetap mengikuti tangga kesabaranmu.`;

export function usesToneNotes(consumerTypeId: string): boolean {
  return consumerTypeId === "marah" || consumerTypeId === "pasrah";
}

/**
 * Per-moment vocal direction for angry and sad consumers. Notes describe how the
 * voice sounds, never an action to perform (no sighs, sobs, or breaths), so the
 * model has nothing to narrate aloud.
 */
export function pickToneNote(
  consumerTypeId: string,
  moment: NonverbalClipMoment,
): string | null {
  if (!usesToneNotes(consumerTypeId)) return null;
  const isAngry = consumerTypeId === "marah";
  let note: string;

  switch (moment.kind) {
    case "opening":
      note = isAngry
        ? "Ketus, tidak sabar, nada tinggi dan tempo cepat; tekan inti keluhan."
        : "Menahan tangis: suara bergetar dan basah, awal kalimat tertahan, tempo pelan, jeda panjang.";
      break;
    case "after_consumer_turn":
      if (isAngry) {
        note =
          moment.consumerTurnsCompleted >= 3
            ? "Intensitas mengikuti tangga kesabaranmu; tetap kesal kecuali agen sudah mengakui masalah secara spesifik dan memberi langkah plus kepastian waktu."
            : "Tetap kesal dan menekan; nada naik bila jawaban agen mengambang atau template. Jangan melunak hanya karena agen sopan.";
      } else {
        note =
          moment.consumerTurnsCompleted >= 3
            ? "Suara tetap serak dan sengau; boleh sedikit lebih tenang hanya bila agen berempati tulus dan memberi langkah konkret."
            : "Masih menahan tangis: suara tercekat, kalimat patah-patah.";
      }
      break;
    case "hold_end": {
      const escalated = moment.sequence >= 2 || moment.exceeded;
      note = isAngry
        ? escalated
          ? "Lebih kesal dari sebelumnya; nada tinggi dan tidak sabar."
          : "Kesal karena ditahan; suara berat, nada naik."
        : escalated
          ? "Hampir pecah; suara tercekat."
          : "Lelah menunggu; suara makin lirih dan bergetar.";
      break;
    }
    case "agent_silence":
      note = isAngry
        ? "Agen diam; tetap kesal dan tagih dengan nada tajam, singkat."
        : "Agen diam; suara lemah dan berat, seperti kehabisan tenaga.";
      break;
  }

  return `${TONE_NOTE_MARKER} ${note}`;
}
