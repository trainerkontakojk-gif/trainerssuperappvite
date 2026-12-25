import { useCallback, useEffect, useState } from "react";
import { liveRoomsApi } from "../../lib/live-rooms";
import { Button } from "../../components/ui/button";
import {
  LiveRoomAudience,
  LiveRoomGate,
} from "../../components/live-room/LiveRoomAudience";
import { useLiveRoomFeed } from "../../components/live-room/liveRoomFeed";

const GUEST_KEY = "ruang-tamu-id";

/** One id per tab, only to count viewers and limit each guest on their own. */
function guestId(): string {
  const saved = sessionStorage.getItem(GUEST_KEY);
  if (saved) return saved;
  const created = crypto.randomUUID();
  sessionStorage.setItem(GUEST_KEY, created);
  return created;
}

// The key sits after "#", so browsers never send it to a web server log.
const readToken = () => window.location.hash.slice(1);

export default function GuestLiveRoomPage() {
  const [token, setToken] = useState(readToken);
  useEffect(() => {
    const onHashChange = () => setToken(readToken());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  useEffect(() => {
    document.title = "Ruang nonton | Trainers SuperApp";
  }, []);
  if (!/^[\w-]{32}$/.test(token))
    return (
      <LiveRoomGate title="Tautan tidak lengkap">
        <p role="alert" className="text-body text-fg2">
          Buka lagi tautan lengkap yang dikirim trainer.
        </p>
      </LiveRoomGate>
    );
  return <GuestLiveRoom key={token} token={token} />;
}

function GuestLiveRoom({ token }: { token: string }) {
  const [viewer] = useState(guestId);
  const load = useCallback(
    (version?: string) => liveRoomsApi.watchAsGuest(token, viewer, version),
    [token, viewer],
  );
  const { state, retry } = useLiveRoomFeed(load);

  if (state.status === "memuat") return <LiveRoomGate title="Memuat ruang…" />;
  if (state.status === "gagal" || state.status === "ditolak")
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
      </LiveRoomGate>
    );
  return (
    <LiveRoomAudience
      view={state.view}
      viewerCount={state.data.viewerCount}
      clockOffset={state.clockOffset}
      disconnected={state.status === "terputus"}
      subtitle="Menonton sebagai tamu"
    />
  );
}
