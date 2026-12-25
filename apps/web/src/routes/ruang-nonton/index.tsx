import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { can, normalizeRole, type LiveRoomSummary } from "@trainers/types";
import { LIVE_ROOM_MODULE_LABELS } from "../../lib/live-rooms";
import { useApi } from "../../hooks/useApi";
import { useAuthStore } from "../../store/authStore";
import { Button, buttonVariants } from "../../components/ui/button";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import StatePanel from "../../components/ui/state-panel";
import { LiveMark } from "../../components/live-room/LiveRoomAudience";
import { CreateLiveRoomDialog } from "../../components/live-room/CreateLiveRoomDialog";
import { cn } from "../../lib/utils";

const REFRESH_MS = 10_000;

const ENTRY_NOTE = {
  terbuka: "",
  kode: ". Perlu kode",
  proyektor: ". Layar proyektor saja",
} as const;

function RoomRow({ room }: { room: LiveRoomSummary }) {
  const action = (primary: boolean) =>
    cn(
      buttonVariants({ variant: primary ? "default" : "outline" }),
      "min-h-[44px] px-4 max-sm:flex-1",
    );
  return (
    <li className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <LiveMark status={room.status} />
        <h2 className="text-h3 font-semibold text-foreground">{room.name}</h2>
        <p className="text-label text-fg2">
          {LIVE_ROOM_MODULE_LABELS[room.module]}, {room.participantCount}{" "}
          peserta tampil
          {ENTRY_NOTE[room.entry]}
        </p>
      </div>
      <div className="flex gap-2">
        {room.canManage && (
          <Link
            to="/ruang-nonton/$id/kendali"
            params={{ id: room.id }}
            className={action(true)}
          >
            Kendalikan
          </Link>
        )}
        <Link
          to="/ruang-nonton/$id"
          params={{ id: room.id }}
          className={action(!room.canManage)}
        >
          {room.entry === "kode" && !room.canManage
            ? "Masukkan kode"
            : "Tonton"}
        </Link>
      </div>
    </li>
  );
}

export default function LiveRoomsPage() {
  const role = useAuthStore((store) => store.profile?.role);
  const canCreate = can(normalizeRole(role), "live.rooms.manage");
  const { data, error, refetch } = useApi<LiveRoomSummary[]>("/live-rooms");
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();

  // People wait here for the trainer to open a room.
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) void refetch();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [refetch]);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Ruang nonton"
        description="Tonton simulasi peserta secara langsung. Penonton hanya melihat, tidak bisa ikut mengetik."
        actions={
          canCreate && (
            <Button
              type="button"
              className="min-h-[44px] px-4"
              onClick={() => setCreating(true)}
            >
              Buat ruang
            </Button>
          )
        }
      />
      {data?.length ? (
        <ul
          aria-label="Ruang terbuka"
          className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card"
        >
          {data.map((room) => (
            <RoomRow key={room.id} room={room} />
          ))}
        </ul>
      ) : data ? (
        <StatePanel
          type="empty"
          title="Belum ada ruang yang terbuka"
          description={
            canCreate
              ? "Buat ruang, pilih peserta, lalu bagikan ke penonton."
              : "Ruang muncul di sini begitu trainer membukanya."
          }
        />
      ) : error ? (
        <StatePanel
          type="error"
          title="Daftar ruang belum bisa dimuat"
          description={error}
          action={
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px] px-4"
              onClick={() => void refetch()}
            >
              Coba lagi
            </Button>
          }
        />
      ) : (
        <Skeleton aria-label="Memuat ruang" className="h-24 rounded-xl" />
      )}
      {creating && (
        <CreateLiveRoomDialog
          onClose={() => setCreating(false)}
          onCreated={(id) =>
            void navigate({ to: "/ruang-nonton/$id/kendali", params: { id } })
          }
        />
      )}
    </div>
  );
}
