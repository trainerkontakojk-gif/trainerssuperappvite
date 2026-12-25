import { useCallback, useState, type ReactNode } from "react";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  LIVE_ROOM_MAX_ON_STAGE,
  type LiveRoomControl,
  type LiveRoomEntry,
  type LiveRoomParticipant,
  type LiveRoomView,
} from "@trainers/types";
import { ApiError } from "../../lib/api";
import { liveRoomsApi } from "../../lib/live-rooms";
import { notify } from "../../lib/toast";
import { cn } from "../../lib/utils";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Button, buttonVariants } from "../../components/ui/button";
import { PageHeader } from "../../components/ui/page-header";
import { Skeleton } from "../../components/ui/skeleton";
import StatePanel, { InlineAlert } from "../../components/ui/state-panel";
import { LiveMark } from "../../components/live-room/LiveRoomAudience";
import {
  Countdown,
  LiveRoomTranscript,
} from "../../components/live-room/LiveRoomTranscript";
import { useLiveRoomFeed } from "../../components/live-room/liveRoomFeed";

const route = getRouteApi("/ruang-nonton/$id/kendali");

const ENTRY_LABEL: Record<LiveRoomEntry, string> = {
  terbuka: "Tanpa kode",
  kode: "Pakai kode",
  proyektor: "Layar proyektor saja",
};

async function copyLink(path: string) {
  try {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    notify.success("Tautan disalin");
  } catch {
    notify.error("Tautan belum tersalin. Coba lagi.");
  }
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-label font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

function progress(person: LiveRoomParticipant, clockOffset: number) {
  if (person.state === "menunggu") return "Belum mulai";
  const messages = `${person.messages.length} pesan`;
  if (person.state === "selesai" || !person.expiresAt)
    return `Selesai, ${messages}`;
  return (
    <>
      {messages}.{" "}
      <Countdown expiresAt={person.expiresAt} clockOffset={clockOffset} />
    </>
  );
}

function StagePicker({
  view,
  clockOffset,
  busy,
  onShow,
}: {
  view: LiveRoomView;
  clockOffset: number;
  busy: boolean;
  onShow: (ids: string[]) => void;
}) {
  return (
    <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {view.participants.map((person) => {
        const onStage = view.stage.includes(person.id);
        return (
          <li
            key={person.id}
            className={cn("flex items-center gap-2", onStage && "bg-muted")}
          >
            <button
              type="button"
              aria-pressed={onStage}
              disabled={busy}
              onClick={() => onShow([person.id])}
              className="flex min-h-14 min-w-0 flex-1 flex-col justify-center px-3.5 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
            >
              <span className="truncate text-label font-semibold text-foreground">
                {person.name}
              </span>
              <span className="text-caption text-fg2">
                {progress(person, clockOffset)}
              </span>
            </button>
            {onStage ? (
              <span className="px-3.5 text-caption font-semibold text-foreground">
                Di layar
              </span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                className="mr-1 min-h-[44px] px-2.5"
                aria-label={`Dampingkan ${person.name}`}
                disabled={busy}
                onClick={() =>
                  onShow([
                    ...view.stage.slice(-(LIVE_ROOM_MAX_ON_STAGE - 1)),
                    person.id,
                  ])
                }
              >
                Dampingkan
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default function LiveRoomControlPage() {
  const { id } = route.useParams();
  return <LiveRoomControlRoom key={id} id={id} />;
}

function LiveRoomControlRoom({ id }: { id: string }) {
  const load = useCallback(
    (version?: string) => liveRoomsApi.control(id, version),
    [id],
  );
  const { state, retry, refresh } = useLiveRoomFeed<LiveRoomControl>(load);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"tutup" | "ganti" | null>(null);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notify.error(
        error instanceof ApiError
          ? error.message
          : "Perubahan ruang belum tersimpan. Coba lagi.",
      );
    } finally {
      setBusy(false);
      setConfirm(null);
      refresh();
    }
  };

  const page = "mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6";
  const back = (
    <Link
      to="/ruang-nonton"
      className={cn(
        buttonVariants({ variant: "outline" }),
        "min-h-[44px] px-4",
      )}
    >
      Ke daftar ruang
    </Link>
  );
  if (state.status === "memuat")
    return (
      <div className={page}>
        <Skeleton aria-label="Memuat ruang" className="h-96 rounded-xl" />
      </div>
    );
  if (state.status === "gagal" || state.status === "ditolak")
    return (
      <div className={page}>
        <StatePanel
          type="error"
          title="Ruang belum bisa dibuka"
          description={
            state.status === "ditolak"
              ? state.message
              : "Server tidak menjawab. Halaman ini terus mencoba lagi."
          }
          action={
            state.status === "ditolak" ? (
              back
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4"
                onClick={retry}
              >
                Coba lagi
              </Button>
            )
          }
        />
      </div>
    );

  const { data, view, clockOffset } = state;
  if (view.status === "ditutup")
    return (
      <div className={page}>
        <StatePanel
          type="success"
          title="Ruang sudah ditutup"
          description="Penonton dan tautan tamu tidak bisa masuk lagi. Percakapan peserta tetap ada di riwayat KETIK."
          action={back}
        />
      </div>
    );

  const preparing = view.status === "persiapan";
  const guestPath = `/ruang-tamu#${data.guestToken}`;
  const stage = view.participants.filter(({ id: person }) =>
    view.stage.includes(person),
  );
  return (
    <div className={page}>
      <PageHeader
        title={view.name}
        meta={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <LiveMark status={view.status} />
            <span>{data.viewerCount} penonton</span>
            <span>{ENTRY_LABEL[data.entry]}</span>
            <span>
              Tertutup sendiri pukul{" "}
              {new Date(data.closesAt).toLocaleTimeString("id-ID", {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </span>
        }
        actions={
          <>
            {data.entry !== "proyektor" && (
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4"
                onClick={() => void copyLink(`/ruang-nonton/${id}`)}
              >
                Salin tautan
              </Button>
            )}
            <Link
              to="/ruang-nonton/$id"
              params={{ id }}
              search={{ layar: "proyektor" }}
              target="_blank"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "min-h-[44px] px-4",
              )}
            >
              Buka layar proyektor
            </Link>
            {preparing ? (
              <Button
                type="button"
                className="min-h-[44px] px-4"
                disabled={busy}
                onClick={() =>
                  void run(() => liveRoomsApi.changeStatus(id, "mulai"))
                }
              >
                Mulai siaran
              </Button>
            ) : (
              <Button
                type="button"
                className="min-h-[44px] px-4"
                disabled={busy}
                onClick={() => setConfirm("tutup")}
              >
                Tutup ruang
              </Button>
            )}
          </>
        }
      />
      {state.status === "terputus" && (
        <InlineAlert>Sambungan terputus. Mencoba menyambung lagi…</InlineAlert>
      )}
      <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-6">
          {data.code && (
            <Panel title="Kode masuk">
              <p className="font-display text-h1 font-bold tracking-[0.12em]">
                {data.code}
              </p>
            </Panel>
          )}
          <Panel title="Tampilkan di layar">
            <StagePicker
              view={view}
              clockOffset={clockOffset}
              busy={busy}
              onShow={(ids) => void run(() => liveRoomsApi.setStage(id, ids))}
            />
          </Panel>
          <Panel title={`Penonton (${data.viewerCount})`}>
            {data.viewers.length ? (
              <ul className="flex flex-col gap-1 text-label text-fg2">
                {data.viewers.map(({ group, count }) => (
                  <li key={group}>
                    {group}: {count} orang
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-label text-fg2">Belum ada yang masuk.</p>
            )}
          </Panel>
          <Panel title="Tautan tamu">
            <p className="text-label text-fg2">
              {data.guestToken
                ? "Untuk orang tanpa akun. Berlaku sampai ruang ditutup."
                : "Orang tanpa akun belum bisa menonton ruang ini."}
            </p>
            <div className="flex gap-2">
              {data.guestToken ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] flex-1"
                    onClick={() => void copyLink(guestPath)}
                  >
                    Salin tautan tamu
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-[44px] flex-1"
                    disabled={busy}
                    onClick={() => setConfirm("ganti")}
                  >
                    Ganti tautan
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-[44px] flex-1"
                  disabled={busy}
                  onClick={() =>
                    void run(() => liveRoomsApi.renewGuestLink(id))
                  }
                >
                  Buat tautan tamu
                </Button>
              )}
            </div>
          </Panel>
          {preparing && (
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              disabled={busy}
              onClick={() => setConfirm("tutup")}
            >
              Batalkan ruang
            </Button>
          )}
        </aside>
        <div className="flex min-w-0 flex-col gap-4">
          {preparing && (
            <p role="status" className="text-body text-fg2">
              Penonton melihat layar tunggu sampai Anda menekan Mulai siaran.
            </p>
          )}
          <div
            className={cn("grid gap-4", stage.length > 1 && "xl:grid-cols-2")}
          >
            {stage.map((participant) => (
              <LiveRoomTranscript
                key={participant.id}
                participant={participant}
                clockOffset={clockOffset}
                className="h-[clamp(320px,62dvh,680px)]"
              />
            ))}
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={confirm === "tutup"}
        title="Tutup ruang ini?"
        description="Semua penonton keluar dan tautan tamu mati. Simulasi peserta tetap berjalan sampai mereka selesai."
        confirmLabel="Tutup ruang"
        confirmVariant="default"
        busyLabel="Menutup…"
        busy={busy}
        onConfirm={() => void run(() => liveRoomsApi.changeStatus(id, "tutup"))}
        onCancel={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === "ganti"}
        title="Ganti tautan tamu?"
        description="Tautan lama langsung mati. Tamu yang sedang menonton perlu tautan baru."
        confirmLabel="Ganti tautan"
        confirmVariant="default"
        busyLabel="Mengganti…"
        busy={busy}
        onConfirm={() => void run(() => liveRoomsApi.renewGuestLink(id))}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
