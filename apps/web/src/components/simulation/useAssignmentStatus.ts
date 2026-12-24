import { useEffect, useState } from "react";
import type { AssignableModule } from "@trainers/types";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";

export type AssignmentStatus = "loading" | "assigned" | "none" | "error";

/** Is a scenario ready for this participant? `null` module or person: none. */
export function useAssignmentStatus(
  module: AssignableModule | null,
  participantId: string | null,
): AssignmentStatus {
  const [result, setResult] = useState<{
    participantId: string;
    status: AssignmentStatus;
  } | null>(null);

  useEffect(() => {
    if (!module || !participantId) return;
    let cancelled = false;
    const settle = (status: AssignmentStatus) => {
      if (!cancelled) setResult({ participantId, status });
    };
    simulationAssignmentsApi
      .isAssigned(module, participantId)
      .then((assigned) => settle(assigned ? "assigned" : "none"))
      .catch(() => settle("error"));
    return () => {
      cancelled = true;
    };
  }, [module, participantId]);

  if (!module || !participantId) return "none";
  return result?.participantId === participantId ? result.status : "loading";
}
