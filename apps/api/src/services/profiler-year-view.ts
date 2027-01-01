/**
 * KTP per year: one participant row, shown in every year they worked in.
 * A year lists people with their team at the end of that year, so it continues
 * the year before it without copying anybody. Plan:
 * plans/markdown/sidak-riwayat-tim.md (tahap 2).
 */

import {
  getProfilerCurrentYear,
  wibToday,
  type Employment,
  type ProfilerFolder,
  type ProfilerYear,
} from "@trainers/types";
import { supabaseAdmin } from "../lib/supabase";
import { fetchAllPages } from "../lib/supabase-pagination";
import {
  employment,
  employmentOn,
  historyFields,
  type History,
} from "./employment";
import { loadTeamHistory, withoutLeftFolders } from "./sidak/period-teams";

type YearPerson = History & {
  id: string;
  batch_name: string;
  tim: string | null;
  bergabung_date: string | null;
};

export interface YearMember {
  id: string;
  /** Folder and team in the year asked for. */
  batch_name: string;
  tim: string | null;
  /** Folder the row is in today. */
  current_batch_name: string;
  employment: Employment;
}

function loadYears(): PromiseLike<ProfilerYear[]> {
  return supabaseAdmin
    .from("profiler_years")
    .select("*")
    .order("year", { ascending: false })
    .then(({ data, error }) => {
      if (error) throw new Error(error.message);
      return data ?? [];
    });
}

function loadFolders(): Promise<ProfilerFolder[]> {
  return fetchAllPages<ProfilerFolder>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_folders")
        .select("*")
        .order("name")
        .order("id", { ascending: true })
        .range(from, to),
  });
}

function loadPeople(): Promise<YearPerson[]> {
  return fetchAllPages<YearPerson>({
    build: ({ from, to }) =>
      supabaseAdmin
        .from("profiler_peserta")
        .select(`id,batch_name,tim,bergabung_date,${historyFields}`)
        .order("id", { ascending: true })
        .range(from, to),
  });
}

/** Gone before the year started and not back during it. */
function wasAwayAllYear({ exits = [] }: History, year: number): boolean {
  return exits.some(
    (x) =>
      x.status !== "cancelled" &&
      x.last_working_date < `${year}-01-01` &&
      (!x.resumed_on || x.resumed_on > `${year}-12-31`),
  );
}

/** `accessibleIds` (a leader's data scope) limits people, and so folders and years. */
export async function loadYearView(accessibleIds?: string[] | null) {
  const [years, folders, everyone, teams] = await Promise.all([
    loadYears(),
    loadFolders(),
    loadPeople(),
    loadTeamHistory(),
  ]);
  const scope = accessibleIds ? new Set(accessibleIds) : null;
  const people = scope ? everyone.filter(({ id }) => scope.has(id)) : everyone;
  const currentYear = getProfilerCurrentYear(years, wibToday());
  const yearNumber = new Map(years.map(({ id, year }) => [id, year]));
  const folderByName = new Map(folders.map((folder) => [folder.name, folder]));
  const folderById = new Map(folders.map((folder) => [folder.id, folder]));
  /** First year of a folder; its team's year when it has none of its own. */
  const folderYear = (folder: ProfilerFolder): number => {
    const own = yearNumber.get(folder.year_id ?? "");
    if (own !== undefined) return own;
    const parent = folderById.get(folder.parent_id ?? "");
    return parent ? folderYear(parent) : Infinity;
  };

  /** Participants of one year; the running year when `yearId` is left out. */
  const members = (yearId?: string): YearMember[] => {
    const year = yearId
      ? years.find(({ id }) => id === yearId)?.year
      : currentYear?.year;
    if (year === undefined) return [];
    const archived = currentYear !== null && year < currentYear.year;
    return people.flatMap((person) => {
      const team = teams.at(person, { year, month: 12 });
      const folder = folderByName.get(team.batch_name ?? "");
      if (!folder || folderYear(folder) > year) return [];
      if (wasAwayAllYear(person, year)) return [];
      if (archived && (person.bergabung_date ?? "") > `${year}-12-31`) return [];
      return [
        {
          id: person.id,
          batch_name: folder.name,
          tim: team.tim ?? null,
          current_batch_name: person.batch_name,
          employment: archived
            ? employmentOn(person, `${year}-12-31`)
            : employment(person),
        },
      ];
    });
  };

  const visibleFolders = ({ id, year }: ProfilerYear): ProfilerFolder[] => {
    const inUse = new Set(members(id).map((member) => member.batch_name));
    if (scope) {
      const visible = new Set<string>();
      for (const name of inUse) {
        let folder = folderByName.get(name);
        while (folder && !visible.has(folder.id)) {
          visible.add(folder.id);
          folder = folderById.get(folder.parent_id ?? "");
        }
      }
      return folders.filter((folder) => visible.has(folder.id));
    }
    for (const folder of folders)
      if (folder.year_id === id) inUse.add(folder.name);
    return withoutLeftFolders(
      folders.filter((folder) => folderYear(folder) <= year),
      inUse,
      new Set([
        ...teams.formerFolders,
        ...people.map((person) => person.batch_name),
      ]),
    );
  };

  /** Most common `tim` of the people in this folder's root team. */
  const suggestedTeams = () => {
    const rootOf = (folder: ProfilerFolder): string => {
      const parent = folderById.get(folder.parent_id ?? "");
      return parent ? rootOf(parent) : folder.id;
    };
    const tally = new Map<string, Map<string, number>>();
    for (const { batch_name, tim } of people) {
      const folder = folderByName.get(batch_name);
      if (!folder || !tim) continue;
      const counts = tally.get(rootOf(folder)) ?? new Map<string, number>();
      counts.set(tim, (counts.get(tim) ?? 0) + 1);
      tally.set(rootOf(folder), counts);
    }
    return (folder: ProfilerFolder): string | null =>
      [...(tally.get(rootOf(folder)) ?? [])].sort(
        (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
      )[0]?.[0] ?? null;
  };

  return {
    members,
    years: () =>
      scope ? years.filter(({ id }) => members(id).length > 0) : years,
    folders: (): ProfilerFolder[] => {
      const yearIds = new Map<string, string[]>();
      for (const year of years)
        for (const folder of visibleFolders(year))
          yearIds.set(folder.id, [...(yearIds.get(folder.id) ?? []), year.id]);
      const suggestedTeam = suggestedTeams();
      return folders
        .filter((folder) => !scope || yearIds.has(folder.id))
        .map((folder) => ({
          ...folder,
          year_ids: yearIds.get(folder.id) ?? [],
          tim: suggestedTeam(folder),
        }));
    },
    /** Working people per folder name. */
    counts: (yearId?: string): Record<string, number> => {
      const counts: Record<string, number> = {};
      for (const member of members(yearId))
        if (member.employment.status !== "resigned")
          counts[member.batch_name] = (counts[member.batch_name] ?? 0) + 1;
      return counts;
    },
  };
}
