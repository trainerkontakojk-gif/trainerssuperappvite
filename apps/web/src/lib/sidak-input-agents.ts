export interface SidakInputAgent {
  excludedMonths?: number[];
  excludedPeriods?: string[];
  partialPeriods?: string[];
  /** Tim lama per id periode; tanpa entri = tim sekarang. */
  teamByPeriod?: Record<string, { batch_name: string; tim: string }>;
  lastWorkingDate?: string | null;
  id: string;
  nama: string;
  batch_name?: string | null;
  tim?: string | null;
  jabatan?: string | null;
}

/** Terima bentuk `{ agents: [...] }` (direktori) maupun array langsung (legacy). */
export function normalizeAgentsResponse(raw: unknown): SidakInputAgent[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.agents)) return obj.agents as SidakInputAgent[];
  if (Array.isArray(raw)) return raw as SidakInputAgent[];
  return [];
}

/** Folder dan tim agen pada satu periode QA; tim sekarang bila tanpa periode. */
export function agentTeam(agent: SidakInputAgent, periodId?: string) {
  return (
    (periodId ? agent.teamByPeriod?.[periodId] : undefined) ?? {
      batch_name: agent.batch_name ?? "",
      tim: agent.tim ?? "",
    }
  );
}

/** Tanpa periode: pernah atau sedang di folder itu. */
export function isAgentInFolder(
  agent: SidakInputAgent,
  folder: string,
  periodId?: string,
): boolean {
  const teams = periodId
    ? [agentTeam(agent, periodId)]
    : [agentTeam(agent), ...Object.values(agent.teamByPeriod ?? {})];
  return teams.some(
    (team) => team.batch_name.toLowerCase() === folder.toLowerCase(),
  );
}
