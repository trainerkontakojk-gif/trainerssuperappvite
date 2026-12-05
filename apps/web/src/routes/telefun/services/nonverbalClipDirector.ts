export type NonverbalClipKind =
  "sigh" | "groan" | "tsk" | "pff" | "exhale" | "sniffle" | "sob" | "whimper";

export type NonverbalClipMoment =
  | { kind: "opening" }
  | { kind: "after_consumer_turn"; consumerTurnsCompleted: number }
  | { kind: "hold_end"; sequence: number; exceeded: boolean }
  | { kind: "agent_silence" };

const AFTER_TURN_CLIPS: Record<"marah" | "pasrah", NonverbalClipKind[]> = {
  marah: ["tsk", "pff", "exhale"],
  pasrah: ["sniffle", "whimper", "sniffle"],
};

export function pickNonverbalClip(
  consumerTypeId: string,
  moment: NonverbalClipMoment,
  turnsSinceLastClip: number,
): NonverbalClipKind | null {
  if (consumerTypeId !== "marah" && consumerTypeId !== "pasrah") return null;

  const isAngry = consumerTypeId === "marah";
  switch (moment.kind) {
    case "opening":
      return isAngry ? "exhale" : "sniffle";
    case "after_consumer_turn":
      return turnsSinceLastClip >= 2
        ? getAfterTurnClip(consumerTypeId, moment.consumerTurnsCompleted)
        : null;
    case "hold_end": {
      const escalated = moment.sequence >= 2 || moment.exceeded;
      if (isAngry) return escalated ? "groan" : "sigh";
      return escalated ? "sob" : "sniffle";
    }
    case "agent_silence":
      return isAngry ? "tsk" : null;
  }
}

function getAfterTurnClip(
  consumerTypeId: "marah" | "pasrah",
  consumerTurnsCompleted: number,
): NonverbalClipKind {
  const clips = AFTER_TURN_CLIPS[consumerTypeId];
  const sequence = Math.max(0, Math.floor((consumerTurnsCompleted - 1) / 2));
  return clips[sequence % clips.length]!;
}
