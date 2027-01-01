import { getAllFolders, type SidakFolderRow } from "./access-scope";
import { getPeriods } from "./period-indicator";
import { loadTeamHistory, withoutLeftFolders, type Month } from "./period-teams";
import { getDashboardPeserta, pesertaScopeFilter } from "./temuan-row-cache";

export interface FolderOptionRange {
  period_ids?: string[];
  year?: number;
  startMonth?: number;
  endMonth?: number;
}

async function monthsOf(range: FolderOptionRange): Promise<Month[] | null> {
  if (range.period_ids?.length) {
    const wanted = new Set(range.period_ids);
    return (await getPeriods()).filter(({ id }) => wanted.has(id));
  }
  const { year, startMonth = 1, endMonth = 12 } = range;
  if (year === undefined) return null;
  return Array.from({ length: Math.max(0, endMonth - startMonth + 1) }, (_, i) => ({
    year,
    month: startMonth + i,
  }));
}

/**
 * Tim menu for the selected months: a folder everyone has moved out of is only
 * offered for the periods in which it still had people. `scope` limits the
 * menu to a leader's folders and people.
 */
export async function getFolderOptions(
  range: FolderOptionRange,
  scope?: { folders: SidakFolderRow[]; agentIds: string[] },
): Promise<SidakFolderRow[]> {
  const [folders, teams, months] = await Promise.all([
    scope ? scope.folders : getAllFolders(),
    loadTeamHistory(),
    monthsOf(range),
  ]);
  if (!months?.length || teams.formerFolders.size === 0) return folders;

  const inScope = pesertaScopeFilter(scope?.agentIds);
  const people = (await getDashboardPeserta()).filter(({ id }) => inScope(id));
  const inUse = new Set(
    people.flatMap((person) =>
      months.map((month) => teams.at(person, month).batch_name ?? ""),
    ),
  );
  const everUsed = new Set([
    ...teams.formerFolders,
    ...people.map((person) => person.batch_name ?? ""),
  ]);
  return withoutLeftFolders(folders, inUse, everUsed);
}
