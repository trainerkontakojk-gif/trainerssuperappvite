import { useCallback, useState, type FormEvent } from "react";
import { getRouteApi } from "@tanstack/react-router";
import { LIVE_ROOM_CODE_LENGTH } from "@trainers/types";
import { liveRoomsApi } from "../../lib/live-rooms";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import {
  LiveRoomAudience,
  LiveRoomGate,
} from "../../components/live-room/LiveRoomAudience";
import { useLiveRoomFeed } from "../../components/live-room/liveRoomFeed";

const route = getRouteApi("/ruang-nonton/$id");
const codeKey = (id: string) => `ruang-nonton-kode:${id}`;

function CodeForm({
  rejected,
  onSubmit,
}: {
  rejected: string | null;
  onSubmit: (code: string) => void;
}) {
  const [code, setCode] = useState("");
  const clean = code.replace(/\s/g, "").toUpperCase();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (clean.length === LIVE_ROOM_CODE_LENGTH) onSubmit(clean);
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor="kode-ruang" className="text-body text-fg2">
        Kode dari trainer
      </label>
      <Input
        id="kode-ruang"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={LIVE_ROOM_CODE_LENGTH + 2}
        aria-invalid={rejected ? true : undefined}
        aria-describedby={rejected ? "kode-ruang-galat" : undefined}
        className="h-14 bg-background text-center text-h2! font-semibold tracking-[0.12em] uppercase"
      />
      {rejected && (
        <p
          id="kode-ruang-galat"
          role="alert"
          className="text-label text-destructive-text"
        >
          {rejected}
        </p>
      )}
      <Button
        type="submit"
        className="min-h-[44px]"
        disabled={clean.length !== LIVE_ROOM_CODE_LENGTH}
      >
        Tonton
      </Button>
    </form>
  );
}

export default function LiveRoomWatchPage() {
  const { id } = route.useParams();
  return <LiveRoomWatch key={id} id={id} />;
}

function LiveRoomWatch({ id }: { id: string }) {
  const { layar } = route.useSearch();
  const navigate = route.useNavigate();
  const [code, setCode] = useState(
    () => sessionStorage.getItem(codeKey(id)) ?? "",
  );
  const load = useCallback(
    (version?: string) => liveRoomsApi.watch(id, code, version),
    [id, code],
  );
  const { state, retry } = useLiveRoomFeed(load);
  const leave = () => void navigate({ to: "/ruang-nonton" });
  const back = (
    <Button
      type="button"
      variant="outline"
      className="min-h-[44px]"
      onClick={leave}
    >
      Kembali
    </Button>
  );

  if (state.status === "memuat") return <LiveRoomGate title="Memuat ruang…" />;
  if (state.status === "gagal" || state.status === "ditolak") {
    const needsCode =
      state.status === "ditolak" && state.code === "LIVE_ROOM_CODE_WRONG";
    if (needsCode)
      return (
        <LiveRoomGate title="Ruang ini memakai kode">
          <CodeForm
            key={code}
            rejected={code ? state.message : null}
            onSubmit={(next) => {
              sessionStorage.setItem(codeKey(id), next);
              if (next === code) retry();
              else setCode(next);
            }}
          />
          {back}
        </LiveRoomGate>
      );
    return (
      <LiveRoomGate title="Ruang belum bisa dibuka">
        <p role="alert" className="text-body text-fg2">
          {state.status === "ditolak"
            ? state.message
            : "Server tidak menjawab. Halaman ini terus mencoba lagi."}
        </p>
        <Button type="button" className="min-h-[44px]" onClick={retry}>
          Coba lagi
        </Button>
        {back}
      </LiveRoomGate>
    );
  }
  const projector = layar === "proyektor";
  return (
    <LiveRoomAudience
      view={state.view}
      viewerCount={state.data.viewerCount}
      clockOffset={state.clockOffset}
      disconnected={state.status === "terputus"}
      subtitle="Simulasi KETIK"
      canPick={!projector}
      projector={projector}
      onLeave={projector ? undefined : leave}
    />
  );
}
