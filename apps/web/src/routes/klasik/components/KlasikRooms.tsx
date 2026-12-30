import { useEffect, useReducer, useState } from "react";
import type {
  KlasikRoom,
  KlasikSession,
  KlasikPackageOption,
} from "@trainers/types";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { klasikApi } from "@/lib/klasik";
import { apiErrorMessage } from "@/lib/api";

type State =
  | { status: "loading" | "working" }
  | { status: "choose"; packs: KlasikPackageOption[] }
  | { status: "monitor" | "confirm"; room: KlasikRoom }
  | { status: "failed"; message: string };
const field =
  "block mt-2 min-h-[44px] w-full rounded-lg border border-border bg-background px-3 text-body";
export function KlasikRooms({
  onClose,
  onJoin,
}: {
  onClose: () => void;
  onJoin: (session: KlasikSession) => void;
}) {
  const [state, dispatch] = useReducer((_: State, next: State) => next, {
    status: "loading",
  });
  const [code, setCode] = useState("");
  const fail = (error: unknown) =>
    dispatch({
      status: "failed",
      message: apiErrorMessage(error, "Ruang belum bisa dimuat. Coba lagi."),
    });
  useEffect(() => {
    let current = true;
    let timer: number | undefined;
    async function load() {
      try {
        if (state.status === "loading") {
          const room = await klasikApi.currentRoom();
          if (!current) return;
          if (room) dispatch({ status: "monitor", room });
          else {
            const packs = await klasikApi.packages();
            if (current)
              dispatch({
                status: "choose",
                packs: packs.filter((p) => p.caseCount > 0),
              });
          }
        } else if (
          state.status === "monitor" &&
          state.room.status === "active"
        ) {
          const room = await klasikApi.room(state.room.id);
          if (current) dispatch({ status: "monitor", room });
        }
      } catch (error) {
        if (current) fail(error);
      }
    }
    if (state.status === "loading") void load();
    if (state.status === "monitor" && state.room.status === "active")
      timer = window.setTimeout(() => void load(), 5000);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [state]);
  async function change(request: () => Promise<KlasikRoom | KlasikSession>) {
    dispatch({ status: "working" });
    try {
      const result = await request();
      if ("members" in result) dispatch({ status: "monitor", room: result });
      else onJoin(result);
    } catch (error) {
      fail(error);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && state.status !== "working") onClose();
      }}
    >
      <DialogContent className="max-h-[88dvh] overflow-y-auto">
        <DialogTitle>Latihan bersama</DialogTitle>
        <DialogDescription>
          Selama uji coba, gunakan akun Admin berbeda untuk pemandu dan peserta.
        </DialogDescription>
        {state.status === "loading" && <p role="status">Memuat ruang…</p>}
        {state.status === "working" && <p role="status">Memproses…</p>}
        {state.status === "failed" && (
          <>
            <p role="alert">{state.message}</p>
            <Button onClick={() => dispatch({ status: "loading" })}>
              Muat ulang
            </Button>
          </>
        )}
        {state.status === "choose" && (
          <>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const packageId = String(
                  new FormData(e.currentTarget).get("pack"),
                );
                void change(() => klasikApi.createRoom(packageId));
              }}
            >
              <label className="font-semibold">
                Paket kasus
                <select className={field} name="pack" required>
                  {state.packs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} ({p.caseCount} kasus)
                    </option>
                  ))}
                </select>
              </label>
              {!state.packs.length && (
                <p>Belum ada paket dengan kasus online aktif.</p>
              )}
              <Button type="submit" disabled={!state.packs.length}>
                Buat ruang
              </Button>
            </form>
            <form
              className="grid gap-3 border-t pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void change(() => klasikApi.joinRoom(code.trim()));
              }}
            >
              <label className="font-semibold">
                Kode dari pemandu
                <input
                  className={field}
                  placeholder="Tempel kode ruang"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  pattern="[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
                  title="Salin seluruh kode ruang dari pemandu."
                />
              </label>
              <Button type="submit" variant="outline">
                Gabung ruang
              </Button>
            </form>
          </>
        )}
        {state.status === "confirm" && (
          <>
            <p>
              Akhiri sesi ini? Peserta tidak bisa mengirim keputusan lagi. Rekap
              mereka akan terbuka.
            </p>
            <Button
              onClick={() =>
                void change(() => klasikApi.endRoom(state.room.id))
              }
            >
              Ya, akhiri
            </Button>
            <Button
              variant="outline"
              onClick={() => dispatch({ status: "monitor", room: state.room })}
            >
              Batal
            </Button>
          </>
        )}
        {state.status === "monitor" && (
          <>
            <h3 className="font-semibold wrap-anywhere">{state.room.title}</h3>
            {state.room.status === "active" ? (
              <>
                <label>
                  Kode ruang
                  <input
                    className={field}
                    value={state.room.id}
                    readOnly
                    onFocus={(e) => e.target.select()}
                  />
                </label>
                <p className="text-label text-fg2">
                  Bagikan kode hanya kepada peserta. Progres diperbarui setiap 5
                  detik.
                </p>
              </>
            ) : (
              <p role="status">Sesi berakhir</p>
            )}
            <p>
              {
                state.room.members.filter(
                  (m) => m.completed === state.room.total,
                ).length
              }{" "}
              dari {state.room.members.length} peserta selesai
            </p>
            <ul className="grid gap-3">
              {state.room.members.map((m, i) => (
                <li key={i} className="grid gap-1">
                  <div className="flex justify-between gap-3">
                    <span className="min-w-0 wrap-anywhere">{m.name}</span>
                    <span className="shrink-0">
                      {m.completed} dari {state.room.total}
                    </span>
                  </div>
                  <progress
                    aria-label={m.name}
                    className="w-full"
                    max={state.room.total}
                    value={m.completed}
                  />
                </li>
              ))}
            </ul>
            {state.room.status === "active" ? (
              <Button
                variant="outline"
                onClick={() =>
                  dispatch({ status: "confirm", room: state.room })
                }
              >
                Akhiri sesi
              </Button>
            ) : (
              <Button onClick={() => dispatch({ status: "loading" })}>
                Kembali
              </Button>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
