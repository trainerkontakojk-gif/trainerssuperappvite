import { useReducer } from "react";
import {
  formatWibDay,
  wibToday,
  type EmploymentChange,
  type ProfilerPeserta,
} from "@trainers/types";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { profilerClient, unwrapResponse } from "@/lib/api";
import { getErrorMessage } from "@/lib/api/unwrap-response";
import { notify } from "@/lib/toast";

const labels = {
  schedule: "Tandai Resign",
  change: "Ubah tanggal",
  cancel: "Batalkan Resign",
  resume: "Aktifkan Kembali",
  correct: "Koreksi salah catat",
};
type Action = EmploymentChange["action"];
type State =
  | { status: "closed" }
  | {
      status: "editing" | "saving";
      action: Action;
      date: string;
      note: string;
      error?: string;
    };
type Event =
  | { type: "open"; action: Action; date: string }
  | { type: "date" | "note" | "error"; value: string }
  | { type: "save" | "saved" | "close" };
function reduce(state: State, event: Event): State {
  switch (event.type) {
    case "open":
      return {
        status: "editing",
        action: event.action,
        date: event.date,
        note: "",
      };
    case "close":
      return state.status === "saving" ? state : { status: "closed" };
    case "saved":
      return { status: "closed" };
    case "save":
      return state.status === "editing"
        ? { ...state, status: "saving", error: undefined }
        : state;
    default:
      return state.status === "closed"
        ? state
        : { ...state, status: "editing", [event.type]: event.value };
  }
}
export function EmploymentActions({
  person,
  readOnly,
  onSaved,
}: {
  person: ProfilerPeserta;
  readOnly: boolean;
  /** Reloads this person; the dialog stays busy until it is done. */
  onSaved: () => Promise<void>;
}) {
  const [state, dispatch] = useReducer(reduce, { status: "closed" });
  const current = person.employment;
  const last = current?.lastWorkingDate;
  const actions: Action[] =
    current?.status === "resigned"
      ? ["resume", "correct"]
      : current?.status === "scheduled"
        ? ["change", "cancel"]
        : ["schedule"];
  if (!person.id) return null;
  const id = person.id;
  const needsDate =
    state.status !== "closed" &&
    ["change", "schedule", "resume"].includes(state.action);
  const saving = state.status === "saving";
  const close = () => dispatch({ type: "close" });
  return (
    <>
      {last && (
        <span className="text-label font-medium">
          {current?.status === "scheduled" ? "Akan Resign" : "Resign"} · Hari
          terakhir {formatWibDay(last)}
        </span>
      )}
      {!readOnly &&
        actions.map((action) => (
          <Button
            key={action}
            variant="outline"
            className="min-h-[44px]"
            onClick={() =>
              dispatch({
                type: "open",
                action,
                date: action === "change" ? (last ?? "") : "",
              })
            }
          >
            {labels[action]}
          </Button>
        ))}
      {state.status !== "closed" && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{labels[state.action]}</DialogTitle>
              <DialogDescription>
                {person.nama} · {person.batch_name}
              </DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-4"
              onSubmit={async (e) => {
                e.preventDefault();
                if (saving) return;
                dispatch({ type: "save" });
                try {
                  const json: EmploymentChange = {
                    action: state.action,
                    version: current?.version ?? 0,
                    note: state.note,
                    date: needsDate ? state.date : undefined,
                  };
                  await unwrapResponse(
                    profilerClient.peserta[":id"].employment.$post({
                      param: { id },
                      json,
                    }),
                  );
                  await onSaved();
                  dispatch({ type: "saved" });
                  notify.success("Status kepegawaian tersimpan");
                } catch (err) {
                  dispatch({
                    type: "error",
                    value: getErrorMessage(err, "Status gagal disimpan."),
                  });
                }
              }}
            >
              <fieldset
                disabled={saving}
                className="grid min-w-0 gap-4 text-label"
              >
                {needsDate && (
                  <label className="grid gap-2">
                    {state.action === "resume"
                      ? "Tanggal masuk kembali"
                      : "Hari terakhir bekerja"}
                    <input
                      className="min-h-[44px] w-full rounded-md border bg-background px-3 any-pointer-coarse:text-[16px]"
                      type="date"
                      required
                      max={
                        state.action === "resume" ? wibToday() : "9999-12-30"
                      }
                      value={state.date}
                      onChange={(e) =>
                        dispatch({ type: "date", value: e.target.value })
                      }
                    />
                  </label>
                )}
                {needsDate && state.date && state.action !== "resume" && (
                  <p>
                    Keluar dari daftar aktif mulai{" "}
                    {new Date(
                      Date.parse(state.date) + 86400000,
                    ).toLocaleDateString("id-ID", {
                      dateStyle: "long",
                      timeZone: "Asia/Jakarta",
                    })}
                    .
                  </p>
                )}
                <label className="grid gap-2">
                  {state.action === "correct"
                    ? "Alasan koreksi"
                    : "Catatan (opsional)"}
                  <textarea
                    className="rounded-md border bg-background p-3 any-pointer-coarse:text-[16px]"
                    required={state.action === "correct"}
                    value={state.note}
                    maxLength={500}
                    onChange={(e) =>
                      dispatch({ type: "note", value: e.target.value })
                    }
                  />
                </label>
                <p className="text-muted-foreground">
                  {state.action === "correct"
                    ? "Koreksi membatalkan catatan resign dan menghitung ulang cakupan audit."
                    : "Folder, riwayat SIDAK, dan akses login tetap tersimpan. Target audit mengikuti masa kerja."}
                </p>
                {needsDate &&
                  state.action !== "resume" &&
                  state.date &&
                  state.date < wibToday() && (
                    <label className="flex items-start gap-2">
                      <input
                        key={state.date}
                        type="checkbox"
                        required
                        className="mt-1 size-4 shrink-0"
                      />
                      Saya sudah memeriksa tanggal lampau ini. Peserta langsung
                      keluar dari daftar aktif dan target audit akan dihitung
                      ulang.
                    </label>
                  )}
                {state.error && (
                  <p role="alert" className="text-destructive-text">
                    {state.error}
                  </p>
                )}
                <DialogFooter>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] px-4"
                    onClick={close}
                  >
                    Batal
                  </Button>
                  <Button type="submit" className="min-h-[44px] px-4">
                    {saving
                      ? "Menyimpan…"
                      : state.action === "schedule"
                        ? "Jadwalkan Resign"
                        : "Simpan perubahan"}
                  </Button>
                </DialogFooter>
              </fieldset>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
