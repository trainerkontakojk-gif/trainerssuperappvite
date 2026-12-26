import { useEffect, useMemo, useReducer, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  EFEK_MAX_IMPORT_SESSIONS,
  EFEK_MAX_MATCH_NAMES,
  EFEK_MAX_PARTICIPANTS,
  type EfekNameMatch,
  type EfekProgram,
  type EfekSessionInput,
} from "@trainers/types";
import { useApi } from "../../hooks/useApi";
import { rpcClient } from "../../lib/api/rpc-client";
import { unwrapResponse } from "../../lib/api/unwrap-response";
import {
  parseCsv,
  readWorkbookRaw,
  readWorkbookRawValues,
  toDateOnlyUTC,
  writeFlatExcel,
} from "../../lib/excel-utils";
import StatePanel from "@/components/ui/state-panel";
import { Button } from "../../components/ui/button";
import { SERVICE_LABELS } from "../../lib/scoring";
import {
  DataTable,
  MutationState,
  State,
  StatusDot,
  StickyBar,
  Surface,
} from "./shared";
import { selectClass, sessionDates, useTnaMutation } from "./utils";
import {
  EFEK_TEMPLATE_HEADERS,
  efekSessionKey,
  parseEfekSheets,
  type EfekImportProblem,
  type EfekImportRow,
} from "./efek-import-parse";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

async function readSheets(file: File): Promise<Record<string, string[][]>> {
  if (/\.csv$/i.test(file.name))
    return { [file.name.replace(/\.csv$/i, "")]: parseCsv(await file.text()) };
  const buffer = await file.arrayBuffer();
  const [text, values] = await Promise.all([
    readWorkbookRaw(buffer),
    readWorkbookRawValues(buffer),
  ]);
  // Excel dates use UTC getters so a session never shifts by a day.
  for (const name of text.names)
    text.sheets[name] = text.sheets[name]!.map((row, r) =>
      row.map(
        (cell, c) => toDateOnlyUTC(values.sheets[name]?.[r]?.[c]) ?? cell,
      ),
    );
  return text.sheets;
}

type ImportState = {
  phase: "empty" | "reading" | "matching" | "ready" | "importing" | "failed";
  generation: number;
  fileName: string;
  readError: string | null;
  rows: EfekImportRow[];
  problems: EfekImportProblem[];
  matches: Record<string, EfekNameMatch>;
  chosen: Record<string, string>;
};
type ImportAction = { generation: number } & (
  | { type: "file-start"; fileName: string }
  | { type: "parsed"; rows: EfekImportRow[]; problems: EfekImportProblem[] }
  | {
      type: "matched";
      matches: Record<string, EfekNameMatch>;
      chosen: Record<string, string>;
    }
  | { type: "file-failed"; error: string }
  | { type: "choose"; name: string; id: string }
  | { type: "import-start" }
  | { type: "import-finished" }
);
const emptyImport: ImportState = {
  phase: "empty",
  generation: 0,
  fileName: "",
  readError: null,
  rows: [],
  problems: [],
  matches: {},
  chosen: {},
};

function importReducer(state: ImportState, action: ImportAction): ImportState {
  if (action.type === "file-start") {
    return state.phase === "importing" || action.generation <= state.generation
      ? state
      : {
          ...emptyImport,
          phase: "reading",
          generation: action.generation,
          fileName: action.fileName,
        };
  }
  if (action.generation !== state.generation) return state;
  switch (action.type) {
    case "parsed":
      return {
        ...state,
        phase: action.rows.length ? "matching" : "ready",
        rows: action.rows,
        problems: action.problems,
      };
    case "matched":
      return {
        ...state,
        phase: "ready",
        matches: action.matches,
        chosen: action.chosen,
      };
    case "file-failed":
      return { ...state, phase: "failed", readError: action.error };
    case "choose":
      return state.phase !== "ready"
        ? state
        : { ...state, chosen: { ...state.chosen, [action.name]: action.id } };
    case "import-start":
      return state.phase !== "ready" ? state : { ...state, phase: "importing" };
    case "import-finished":
      return state.phase !== "importing" ? state : { ...state, phase: "ready" };
  }
}

export default function EfekImportPage() {
  const navigate = useNavigate();
  const programs = useApi<EfekProgram[]>("/tna/efek/programs");
  const mutation = useTnaMutation();
  const [state, dispatch] = useReducer(importReducer, emptyImport);
  const { fileName, readError, rows, problems, matches, chosen } = state;
  const reading = state.phase === "reading" || state.phase === "matching";
  const importing = state.phase === "importing";
  const generation = useRef(0);
  const importInFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      generation.current++;
    };
  }, []);

  async function onFile(file: File | undefined) {
    if (!file || !programs.data || importInFlight.current) return;
    const request = ++generation.current;
    const current = () => mounted.current && generation.current === request;
    dispatch({ type: "file-start", generation: request, fileName: file.name });
    if (file.size > MAX_FILE_BYTES) {
      dispatch({
        type: "file-failed",
        generation: request,
        error: "File terlalu besar. Maksimal 5 MB.",
      });
      return;
    }
    try {
      const parsed = parseEfekSheets(await readSheets(file), programs.data);
      if (!current()) return;
      const names = [...new Set(parsed.rows.map((r) => r.name))];
      if (names.length > EFEK_MAX_MATCH_NAMES)
        throw new Error(
          `Maksimal ${EFEK_MAX_MATCH_NAMES} nama per impor. Pecah file menjadi beberapa bagian.`,
        );
      dispatch({
        type: "parsed",
        generation: request,
        rows: parsed.rows,
        problems: parsed.problems,
      });
      if (names.length === 0) return;
      const result = await unwrapResponse(
        await rpcClient.v1.tna.efek.import.match.$post({ json: { names } }),
      );
      if (!current()) return;
      const byName: Record<string, EfekNameMatch> = {};
      const picks: Record<string, string> = {};
      for (const item of result.items) {
        byName[item.name] = item;
        if (item.status === "cocok") picks[item.name] = item.candidates[0]!.id;
      }
      dispatch({
        type: "matched",
        generation: request,
        matches: byName,
        chosen: picks,
      });
    } catch (e) {
      if (current())
        dispatch({
          type: "file-failed",
          generation: request,
          error:
            e instanceof Error && e.message
              ? e.message
              : "File tidak bisa dibaca. Pastikan formatnya .xlsx atau .csv.",
        });
    }
  }

  const sessions = useMemo(() => {
    const grouped = new Map<string, EfekSessionInput>();
    for (const row of rows) {
      const id = chosen[row.name];
      if (!id) continue;
      const key = efekSessionKey(row);
      const program = programs.data?.find((p) => p.code === row.program_code);
      const session = grouped.get(key) ?? {
        program_code: row.program_code,
        title: row.title,
        service_type: program?.default_service_type ?? "call",
        start_date: row.start_date,
        end_date: row.end_date,
        peserta_ids: [],
      };
      if (row.end_date > session.end_date) session.end_date = row.end_date;
      if (!session.peserta_ids.includes(id)) session.peserta_ids.push(id);
      grouped.set(key, session);
    }
    return [...grouped.values()];
  }, [rows, chosen, programs.data]);

  const statusCount = (status: EfekNameMatch["status"]) =>
    new Set(
      rows.filter((r) => matches[r.name]?.status === status).map((r) => r.name),
    ).size;
  const unresolved = new Set(
    rows
      .filter((r) => matches[r.name]?.status === "pilih" && !chosen[r.name])
      .map((r) => r.name),
  ).size;
  const participantTotal = sessions.reduce(
    (n, s) => n + s.peserta_ids.length,
    0,
  );
  const tooBig =
    sessions.length > EFEK_MAX_IMPORT_SESSIONS ||
    sessions.some((s) => s.peserta_ids.length > EFEK_MAX_PARTICIPANTS);
  const programName = (code: string) =>
    programs.data?.find((p) => p.code === code)?.name ?? code;

  async function commitImport() {
    if (
      importInFlight.current ||
      state.phase !== "ready" ||
      mutation.busy ||
      mutation.conflict ||
      !sessions.length ||
      tooBig
    )
      return;
    importInFlight.current = true;
    const request = state.generation;
    dispatch({ type: "import-start", generation: request });
    try {
      await mutation.run(async () => {
        await unwrapResponse(
          await rpcClient.v1.tna.efek.import.$post({ json: { sessions } }),
        );
        if (mounted.current && generation.current === request)
          await navigate({ to: "/tna/efek" });
      }, "Peserta diimpor");
    } finally {
      importInFlight.current = false;
      if (mounted.current && generation.current === request)
        dispatch({ type: "import-finished", generation: request });
    }
  }

  return (
    <Surface
      title="Impor peserta pelatihan"
      location={[
        { label: "TNA", link: { to: "/tna" } },
        { label: "EFEK", link: { to: "/tna/efek" } },
        { label: "Impor peserta" },
      ]}
      meta={
        importing
          ? "Langkah 3 dari 3: Simpan"
          : rows.length > 0 && Object.keys(matches).length > 0
            ? "Langkah 2 dari 3: Periksa"
            : "Langkah 1 dari 3: Pilih file"
      }
      description="Unggah daftar peserta dari Excel atau CSV. Nama dicocokkan ke Profiler; nama yang tidak ditemukan dilewati dan tidak dibuat otomatis."
    >
      <State
        loading={programs.loading}
        error={programs.error}
        retry={programs.refetch}
      />
      {programs.data && (
        <section className="space-y-3" aria-label="Pilih file">
          <p className="max-w-[70ch] text-label text-muted-foreground">
            Kolom yang dibaca: {EFEK_TEMPLATE_HEADERS.join(", ")}. Kolom Program
            boleh kosong bila setiap tab diberi nama program (KETIK, PDKT,
            TELEFUN, CERIWIS). Tanggal boleh berupa bulan saja, misalnya "Mei
            2026". Tanpa Nama Sesi, sesi dinamai menurut bulannya.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-md border border-foreground bg-foreground px-4 text-label font-medium text-background focus-within:outline-2 focus-within:outline-foreground">
              Pilih file
              <input
                type="file"
                accept=".xlsx,.csv"
                aria-label="File daftar peserta"
                disabled={importing}
                className="sr-only"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() =>
                void writeFlatExcel(
                  "Peserta",
                  [
                    {
                      Program: "KETIK",
                      "Nama Sesi": "Level Up Week Mei",
                      "Tanggal Mulai": "2026-05-12",
                      "Tanggal Selesai": "2026-05-16",
                      "Nama Peserta": "Nama sesuai Profiler",
                    },
                  ],
                  "template-peserta-efek.xlsx",
                )
              }
            >
              Unduh template
            </Button>
            {fileName && (
              <span className="text-label text-muted-foreground">
                {fileName}
              </span>
            )}
          </div>
        </section>
      )}
      {reading && <StatePanel type="loading" title="Membaca file…" />}
      {readError && <StatePanel type="error" title={readError} />}
      {problems.length > 0 && (
        <StatePanel
          type="warning"
          className="text-foreground!"
          title={`${problems.length} baris tidak bisa dibaca dan dilewati`}
          description={problems
            .slice(0, 5)
            .map((p) => `${p.sheet} baris ${p.line}: ${p.message}`)
            .join(" ")}
        />
      )}
      {rows.length > 0 && Object.keys(matches).length > 0 && (
        <section className="space-y-4" aria-label="Hasil pencocokan">
          <ul
            aria-label="Ringkasan pemeriksaan"
            className="flex flex-wrap gap-x-6 gap-y-1 tabular-nums"
          >
            <li>
              <StatusDot tone="good">
                <strong className="font-semibold">
                  {statusCount("cocok")}
                </strong>{" "}
                cocok
              </StatusDot>
            </li>
            <li>
              <StatusDot tone="warn">
                <strong className="font-semibold">
                  {statusCount("pilih")}
                </strong>{" "}
                perlu dipilih
              </StatusDot>
            </li>
            <li>
              <StatusDot tone="hollow">
                <strong className="font-semibold">
                  {statusCount("tidak_ditemukan")}
                </strong>{" "}
                tidak ditemukan, dilewati
              </StatusDot>
            </li>
          </ul>
          <DataTable label="Nama di file dan kecocokannya">
            <thead>
              <tr>
                <th scope="col">Nama di file</th>
                <th scope="col">Program</th>
                <th scope="col">Sesi</th>
                <th scope="col">Cocok di KTP</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const match = matches[row.name];
                return (
                  <tr
                    key={`${row.sheet}-${row.line}`}
                    data-match={match?.status}
                  >
                    <td data-label="" className="font-medium">
                      {row.name}
                    </td>
                    <td data-label="Program">
                      {programName(row.program_code)}
                    </td>
                    <td data-label="Sesi">
                      {row.title}
                      <span className="block text-caption text-muted-foreground">
                        {sessionDates(row)}
                      </span>
                    </td>
                    <td data-label="Cocok di KTP">
                      {match?.status === "cocok" && (
                        <span>
                          {match.candidates[0]!.nama}
                          {match.candidates[0]!.tim &&
                            ` · ${match.candidates[0]!.tim}`}
                        </span>
                      )}
                      {match?.status === "pilih" && (
                        <select
                          aria-label={`Pilih peserta untuk ${row.name}`}
                          disabled={importing}
                          className={selectClass}
                          value={chosen[row.name] ?? ""}
                          onChange={(e) =>
                            dispatch({
                              type: "choose",
                              generation: state.generation,
                              name: row.name,
                              id: e.target.value,
                            })
                          }
                        >
                          <option value="">Lewati nama ini</option>
                          {match.candidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nama}
                              {c.tim ? ` · ${c.tim}` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                      {match?.status === "tidak_ditemukan" && (
                        <span className="text-muted-foreground">
                          Tidak ada di KTP · dilewati
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </DataTable>
          {sessions.length > 0 && (
            <ul className="space-y-1 text-label text-muted-foreground">
              {sessions.map((s) => (
                <li key={efekSessionKey(s)}>
                  {programName(s.program_code)} · {s.title} ·{" "}
                  {SERVICE_LABELS[s.service_type]} · {s.peserta_ids.length}{" "}
                  peserta
                </li>
              ))}
            </ul>
          )}
          {unresolved > 0 && (
            <p className="text-label text-muted-foreground">
              {unresolved} nama belum dipilih dan akan dilewati.
            </p>
          )}
          {tooBig && (
            <p role="alert" className="text-label text-destructive-text">
              Satu impor maksimal {EFEK_MAX_IMPORT_SESSIONS} sesi dan{" "}
              {EFEK_MAX_PARTICIPANTS} peserta per sesi.
            </p>
          )}
          <MutationState mutation={mutation} reload={() => location.reload()} />
          <StickyBar>
            <span className="mr-auto text-label tabular-nums text-muted-foreground">
              {participantTotal} peserta siap diimpor
              {unresolved > 0 ? ` · ${unresolved} belum dipilih` : ""}
            </span>
            <Button
              className="min-h-[44px]"
              disabled={
                state.phase !== "ready" ||
                mutation.busy ||
                mutation.conflict ||
                sessions.length === 0 ||
                tooBig
              }
              onClick={() => void commitImport()}
            >
              {mutation.busy
                ? "Mengimpor…"
                : `Impor ${participantTotal} peserta ke ${sessions.length} sesi`}
            </Button>
          </StickyBar>
        </section>
      )}
      {rows.length === 0 && fileName && !reading && !readError && (
        <StatePanel
          type="empty"
          title="Tidak ada baris peserta yang terbaca"
          description="Periksa nama kolom atau unduh template."
        />
      )}
    </Surface>
  );
}
