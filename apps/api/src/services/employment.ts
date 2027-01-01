import {
  getSidakPeriodStartDate,
  wibToday,
  type Employment,
  type EmploymentChange,
} from "@trainers/types";
import { supabaseAdmin } from "../lib/supabase";
import { UserFacingError } from "../lib/user-facing-error";

export const historyFields =
  "exits:profiler_resignations(status,last_working_date,resumed_on,version)" as const;
export type History = {
  exits?: {
    status: "open" | "resumed" | "cancelled";
    last_working_date: string;
    resumed_on: string | null;
    version: number;
  }[];
};

export function employment({ exits = [] }: History): Employment {
  const current = exits.find((x) => x.status === "open");
  return {
    status: !current
      ? "active"
      : current.last_working_date < wibToday()
        ? "resigned"
        : "scheduled",
    lastWorkingDate: current?.last_working_date ?? null,
    version: exits.reduce((v, x) => Math.max(v, x.version), 0),
  };
}
/** Status on `date`, for an archived KTP year: later exits do not count yet. */
export function employmentOn({ exits = [] }: History, date: string): Employment {
  const gap = exits.find(
    (x) =>
      x.status !== "cancelled" &&
      x.last_working_date <= date &&
      (!x.resumed_on || x.resumed_on > date),
  );
  return {
    ...employment({ exits }),
    status: !gap
      ? "active"
      : gap.last_working_date < date
        ? "resigned"
        : "scheduled",
    lastWorkingDate: gap?.last_working_date ?? null,
  };
}
export function withEmployment<T extends History>({ exits, ...person }: T) {
  return { ...person, employment: employment({ exits }) };
}

export function periodDuty(
  { exits = [] }: History,
  year: number,
  month: number,
) {
  if (exits.length === 0) return "full";
  const start = getSidakPeriodStartDate({ year, month });
  const next = getSidakPeriodStartDate(
    month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 },
  );
  const end = new Date(Date.parse(next) - 86400000).toISOString().slice(0, 10);
  let partial = false;
  for (const gap of exits) {
    if (
      gap.status === "cancelled" ||
      gap.last_working_date >= end ||
      (gap.resumed_on && gap.resumed_on <= start)
    )
      continue;
    if (
      gap.last_working_date < start &&
      (!gap.resumed_on || gap.resumed_on > end)
    )
      return "none";
    if (
      !gap.resumed_on ||
      Date.parse(gap.resumed_on) - Date.parse(gap.last_working_date) > 86400000
    )
      partial = true;
  }
  return partial ? "partial" : "full";
}

export async function validateWorkDates(
  id: string,
  periodId: string,
  dates: (string | null | undefined)[],
) {
  const { data, error } = await supabaseAdmin
    .from("profiler_resignations")
    .select("status,last_working_date,resumed_on,version")
    .eq("peserta_id", id)
    .neq("status", "cancelled");
  if (error) throw new UserFacingError("Riwayat kerja tidak dapat diperiksa.");
  if (!data.length) return;
  const period = await supabaseAdmin
    .from("qa_periods")
    .select("year,month")
    .eq("id", periodId)
    .single();
  if (!period.data) throw new UserFacingError("Periode QA tidak ditemukan.");
  const duty = periodDuty({ exits: data }, period.data.year, period.data.month);
  for (const [index, date] of dates.entries()) {
    if (
      duty === "none" ||
      (date &&
        data.some(
          (x) =>
            date > x.last_working_date &&
            (!x.resumed_on || date < x.resumed_on),
        ))
    )
      throw new UserFacingError(
        `Baris ${index + 1} berada di luar masa kerja peserta.`,
      );
    if (!date && duty === "partial")
      throw new UserFacingError(
        `Isi tanggal layanan pada baris ${index + 1} karena peserta hanya bekerja sebagian periode.`,
      );
  }
}

export async function changeEmployment(
  id: string,
  input: EmploymentChange,
  actor: string,
) {
  const { error } = await supabaseAdmin
    .from("profiler_employment_events")
    .insert({
      peserta_id: id,
      actor_id: actor,
      effective_date: input.date ?? null,
      note: input.note || null,
      action: input.action,
      expected_version: input.version,
    });
  if (!error) return "ok";
  if (error.message === "conflict") return "conflict";
  if (error.message === "existing_audits")
    throw new UserFacingError(
      "Ada layanan setelah hari terakhir bekerja. Periksa temuan SIDAK sebelum melanjutkan.",
    );
  throw new UserFacingError(
    "Perubahan tidak dapat disimpan. Periksa tanggal dan status peserta.",
  );
}
