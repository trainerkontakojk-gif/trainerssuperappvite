import { useCallback, useEffect, useState } from "react";
import {
  simulationSubjectSelectionSchema,
  type SimulationSubjectSelection,
} from "@trainers/types";

/** Picked subject plus the name shown in the room header. */
interface PdktSubject {
  selection: SimulationSubjectSelection;
  participantName: string | null;
}

const SELF: PdktSubject = {
  selection: { type: "self" },
  participantName: null,
};

/** The id of the picked participant, or null for "Diri sendiri". */
export function pdktParticipantId(
  selection: SimulationSubjectSelection,
): string | null {
  return selection.type === "participant" ? selection.participantId : null;
}

/** The mailbox as this participant sees it; without one, the whole mailbox. */
export function pdktMailboxPath(selection: SimulationSubjectSelection): string {
  const participantId = pdktParticipantId(selection);
  return participantId
    ? `/pdkt/mailbox?peserta=${participantId}`
    : "/pdkt/mailbox";
}

function readSubject(
  accountKey: string | null,
  canPickParticipant: boolean,
): PdktSubject {
  if (!accountKey || !canPickParticipant) return SELF;
  try {
    const saved = sessionStorage.getItem(`pdkt_subject_${accountKey}`);
    const { participantName, ...selection } = saved ? JSON.parse(saved) : {};
    const parsed = simulationSubjectSelectionSchema.safeParse(selection);
    if (parsed.success)
      return {
        selection: parsed.data,
        participantName:
          typeof participantName === "string" ? participantName : null,
      };
  } catch {
    /* Storage dapat diblokir atau berisi data lama. */
  }
  return SELF;
}

/** Pilihan untuk email baru, terpisah dari snapshot peserta email yang dibuka. */
export function usePdktSubject(
  accountKey: string | null,
  canPickParticipant: boolean,
) {
  const [stored, setStored] = useState(() => ({
    accountKey,
    subject: readSubject(accountKey, canPickParticipant),
  }));
  useEffect(() => {
    setStored({
      accountKey,
      subject: readSubject(accountKey, canPickParticipant),
    });
  }, [accountKey, canPickParticipant]);
  const selectSubject = useCallback(
    (selection: SimulationSubjectSelection, participantName: string | null) => {
      const next = canPickParticipant ? { selection, participantName } : SELF;
      setStored({ accountKey, subject: next });
      if (!accountKey) return;
      try {
        sessionStorage.setItem(
          `pdkt_subject_${accountKey}`,
          JSON.stringify({ ...next.selection, participantName }),
        );
      } catch {
        /* Pilihan tetap berlaku selama komponen terpasang. */
      }
    },
    [accountKey, canPickParticipant],
  );
  const subject =
    stored.accountKey === accountKey && canPickParticipant
      ? stored.subject
      : SELF;
  return { ...subject, selectSubject };
}
