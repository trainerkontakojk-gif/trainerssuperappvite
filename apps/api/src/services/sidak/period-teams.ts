import { supabaseAdmin } from "../../lib/supabase";
import { fetchAllPages } from "../../lib/supabase-pagination";
import { createTtlCache } from "../../lib/ttl-cache";
import { getPeriods } from "./period-indicator";

/**
 * The team a participant belonged to in a given QA period.
 * `profiler_peserta` holds the latest team; `profiler_team_history` holds
 * former ones with the last period they applied to. Plan:
 * plans/markdown/sidak-riwayat-tim.md
 */
export type Team = { batch_name?: string | null; tim?: string | null };
type Person = Team & { id: string };
type Month = { year: number; month: number };

type HistoryRow = {
  peserta_id: string;
  tim: string | null;
  last_year: number;
  last_month: number;
  folder: { name: string };
};

const historyCache = createTtlCache<"all", HistoryRow[]>();

export function invalidateTeamHistory(): void {
  historyCache.invalidate();
}

function getTeamHistory(): Promise<HistoryRow[]> {
  return historyCache.get("all", () =>
    fetchAllPages<HistoryRow>({
      build: ({ from, to }) =>
        supabaseAdmin
          .from("profiler_team_history")
          .select(
            "peserta_id, tim, last_year, last_month, folder:profiler_folders!inner(name)",
          )
          .order("last_year")
          .order("last_month")
          .order("id")
          .range(from, to) as unknown as PromiseLike<{
          data: HistoryRow[] | null;
          error: { message: string } | null;
        }>,
    }),
  );
}

/** Folder names these people were in before, for a caller's folder options. */
export async function getFormerFolderNames(
  pesertaIds: string[],
): Promise<string[]> {
  const ids = new Set(pesertaIds);
  return (await getTeamHistory())
    .filter((row) => ids.has(row.peserta_id))
    .map((row) => row.folder.name);
}

export async function loadPeriodTeams() {
  const [history, periods] = await Promise.all([
    getTeamHistory(),
    getPeriods(),
  ]);
  const byPerson = new Map<string, HistoryRow[]>();
  for (const row of history) {
    const rows = byPerson.get(row.peserta_id) ?? [];
    rows.push(row);
    byPerson.set(row.peserta_id, rows);
  }
  const periodById = new Map(periods.map((period) => [period.id, period]));

  /** Oldest former team still valid at `month`, else the latest team. */
  const at = (person: Person, { year, month }: Month): Team => {
    const former = byPerson
      .get(person.id)
      ?.find(
        (row) =>
          row.last_year > year ||
          (row.last_year === year && row.last_month >= month),
      );
    return former
      ? { batch_name: former.folder.name, tim: former.tim ?? person.tim }
      : { batch_name: person.batch_name, tim: person.tim };
  };

  const inPeriod = (person: Person, periodId: string): Team => {
    const period = periodById.get(periodId);
    return period ? at(person, period) : person;
  };

  return {
    at,
    inPeriod,
    hasHistory: (pesertaId: string) => byPerson.has(pesertaId),
    /** Everyone who was ever in one of these folders. */
    formerMembers: (folderNames: string[]) => {
      const names = new Set(folderNames);
      return history
        .filter((row) => names.has(row.folder.name))
        .map((row) => row.peserta_id);
    },
    /**
     * Keeps the rows whose team in their own period passes `matches`, and
     * labels each person with their latest team among the kept rows.
     */
    attach<R extends { peserta_id: string; period_id: string }, P extends Person>(
      rows: R[],
      people: ReadonlyMap<string, P>,
      matches?: (team: Team) => boolean,
    ): Array<R & { profiler_peserta: P }> {
      const kept: R[] = [];
      const latest = new Map<string, { serial: number; person: P }>();
      for (const row of rows) {
        const person = people.get(row.peserta_id);
        if (!person) continue;
        const team = inPeriod(person, row.period_id);
        if (matches && !matches(team)) continue;
        kept.push(row);
        const period = periodById.get(row.period_id);
        const serial = period ? period.year * 12 + period.month : 0;
        const current = latest.get(person.id);
        if (!current || serial > current.serial)
          latest.set(person.id, { serial, person: { ...person, ...team } });
      }
      return kept.map((row) => ({
        ...row,
        profiler_peserta: latest.get(row.peserta_id)!.person,
      }));
    },
  };
}
