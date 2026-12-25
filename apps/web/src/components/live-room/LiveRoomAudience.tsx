import { useState, type ReactNode } from "react";
import type { LiveRoomParticipant, LiveRoomView } from "@trainers/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { LiveRoomTranscript } from "./LiveRoomTranscript";

/** Status is a colored dot plus a word (docs/design.md §2). */
export function LiveMark({ status }: { status: LiveRoomView["status"] }) {
  const live = status === "siaran";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-label font-semibold",
        live ? "text-destructive-text" : "text-fg2",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 rounded-full",
          live ? "bg-destructive-text" : "bg-muted-foreground",
        )}
      />
      {live ? "Live" : status === "persiapan" ? "Belum mulai" : "Selesai"}
    </span>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <p
      role="status"
      className="m-auto max-w-[44ch] px-6 text-center text-h3 leading-relaxed text-fg2"
    >
      {children}
    </p>
  );
}

function shownParticipants(
  view: LiveRoomView,
  picked: string | null,
): LiveRoomParticipant[] {
  const own = view.participants.filter(({ id }) => id === picked);
  return own.length
    ? own
    : view.participants.filter(({ id }) => view.stage.includes(id));
}

/**
 * The whole screen of someone watching. Accounts may look at one participant;
 * guests and the projector follow what the trainer puts on screen.
 */
export function LiveRoomAudience({
  view,
  viewerCount,
  clockOffset,
  disconnected,
  subtitle,
  canPick = false,
  projector = false,
  onLeave,
}: {
  view: LiveRoomView;
  viewerCount: number;
  clockOffset: number;
  disconnected: boolean;
  subtitle: string;
  canPick?: boolean;
  projector?: boolean;
  onLeave?: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const shown = shownParticipants(view, picked);
  const follows = !shown.some(({ id }) => id === picked);
  const tabs =
    canPick && view.participants.length > 1
      ? [{ id: null, name: "Pilihan trainer" }, ...view.participants]
      : [];

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-background pb-[env(safe-area-inset-bottom)] text-foreground">
      <header className="flex min-h-16 items-center gap-4 border-b border-border bg-card px-4 py-2 sm:px-6">
        <div className="flex min-w-0 flex-1 flex-col">
          <h1
            className={cn(
              "truncate font-display text-h3 font-bold tracking-tight",
              projector && "text-h2",
            )}
          >
            {view.name}
          </h1>
          <p className="truncate text-label text-fg2">{subtitle}</p>
        </div>
        <span className="text-label text-fg2 max-sm:hidden">
          {viewerCount} penonton
        </span>
        <LiveMark status={view.status} />
        {onLeave && (
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-4"
            onClick={onLeave}
          >
            Keluar
          </Button>
        )}
      </header>
      {disconnected && (
        <p
          role="alert"
          className="border-b border-border bg-card px-4 py-2 text-label text-foreground sm:px-6"
        >
          Sambungan terputus. Mencoba menyambung lagi…
        </p>
      )}
      {view.status === "persiapan" && (
        <Notice>
          Siaran belum dimulai. Halaman ini terbuka sendiri begitu trainer
          memulainya.
        </Notice>
      )}
      {view.status === "ditutup" && (
        <Notice>Ruang ini sudah ditutup. Terima kasih sudah menonton.</Notice>
      )}
      {view.status === "siaran" && (
        <>
          {tabs.length > 0 && (
            <nav
              aria-label="Pilih peserta"
              className="flex shrink-0 gap-2 overflow-x-auto px-4 pt-3 sm:px-6"
            >
              {tabs.map(({ id, name }) => {
                const active =
                  id === null ? follows : !follows && id === picked;
                return (
                  <Button
                    key={id ?? "trainer"}
                    type="button"
                    variant={active ? "default" : "outline"}
                    aria-pressed={active}
                    className="min-h-[44px] px-4"
                    onClick={() => setPicked(id)}
                  >
                    {name}
                  </Button>
                );
              })}
            </nav>
          )}
          <main
            className={cn(
              "grid min-h-0 flex-1 auto-rows-fr gap-3 p-4 sm:gap-4 sm:px-6",
              shown.length > 1 && "lg:grid-cols-2",
            )}
          >
            {shown.map((participant) => (
              <LiveRoomTranscript
                key={participant.id}
                participant={participant}
                clockOffset={clockOffset}
                large={projector}
              />
            ))}
          </main>
        </>
      )}
    </div>
  );
}

/** Full screen message with at most a few controls: refused, failed, loading. */
export function LiveRoomGate({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[100] flex overflow-y-auto bg-background p-6 text-foreground">
      <div className="m-auto flex w-full max-w-sm flex-col gap-4">
        <h1 className="font-display text-h2 font-bold tracking-tight">
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}
