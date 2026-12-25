import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { LiveRoomParticipant } from "@trainers/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { KetikMessageBubble } from "@/routes/ketik/components/chat/KetikMessageBubble";
import { KetikImageLightbox } from "@/routes/ketik/components/chat/KetikImageLightbox";

const BOTTOM_SLACK_PX = 90;

/** "08:24" left, from the server's clock. */
export function Countdown({
  expiresAt,
  clockOffset,
}: {
  expiresAt: string;
  clockOffset: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(
    0,
    Math.ceil((Date.parse(expiresAt) + clockOffset - now) / 1_000),
  );
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    <span className="tabular-nums">
      Sisa {pad(Math.floor(seconds / 60))}:{pad(seconds % 60)}
    </span>
  );
}

function statusText({ state, turn, name }: LiveRoomParticipant): string {
  if (state === "menunggu") return `${name} belum memulai simulasi`;
  if (state === "selesai") return "Simulasi selesai";
  if (turn === "konsumen") return "Konsumen sedang mengetik";
  if (turn === "peserta") return `Menunggu balasan ${name}`;
  return "Konsumen sudah mengakhiri percakapan";
}

/**
 * One participant's chat, read-only. Each viewer scrolls on their own; new
 * messages follow only while they are at the bottom.
 */
export function LiveRoomTranscript({
  participant,
  clockOffset,
  large = false,
  className,
}: {
  participant: LiveRoomParticipant;
  clockOffset: number;
  /** Bigger text for the projector. */
  large?: boolean;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const [image, setImage] = useState<string | null>(null);
  const { messages, attachments } = participant;
  const count = messages.length;

  const toBottom = () => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  };
  useLayoutEffect(() => {
    if (atBottom) toBottom();
  }, [count, atBottom]);
  // A second participant beside this one, a rotated phone or a loaded image
  // changes the height without a new message.
  useLayoutEffect(() => {
    if (!atBottom || !scroller.current || !content.current) return;
    const observer = new ResizeObserver(toBottom);
    observer.observe(scroller.current);
    observer.observe(content.current);
    return () => observer.disconnect();
  }, [atBottom]);

  const images: string[] = [];
  const alts: string[] = [];
  for (const { index, src, alt } of attachments) {
    images[index] = src;
    alts[index] = alt;
  }

  return (
    <section
      aria-label={participant.name}
      className={cn(
        "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-card",
        className,
      )}
    >
      <header className="flex items-center gap-3 border-b border-border px-4 py-3 text-label text-fg2">
        <h2 className="min-w-0 flex-1 truncate font-display text-h3 font-bold text-foreground">
          {participant.name}
        </h2>
        {participant.expiresAt && (
          <Countdown
            expiresAt={participant.expiresAt}
            clockOffset={clockOffset}
          />
        )}
      </header>
      <div
        ref={scroller}
        role="log"
        aria-label={`Percakapan ${participant.name}`}
        tabIndex={0}
        onScroll={(event) => {
          const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
          setAtBottom(
            scrollHeight - scrollTop - clientHeight < BOTTOM_SLACK_PX,
          );
        }}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-background px-4 py-5"
      >
        <div
          ref={content}
          className={cn("flex flex-col gap-3", large && "[zoom:1.25]")}
        >
          {messages.map((message) => (
            <KetikMessageBubble
              key={message.id}
              message={message}
              scenarioImages={images}
              scenarioImageAlts={alts}
              onImageClick={setImage}
            />
          ))}
        </div>
      </div>
      {!atBottom && (
        <div className="flex justify-center border-t border-border bg-background p-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-[44px] px-4"
            onClick={() => {
              toBottom();
              setAtBottom(true);
            }}
          >
            Ke pesan terbaru
          </Button>
        </div>
      )}
      <p
        role="status"
        className={cn(
          "border-t border-border px-4 py-3 text-fg2",
          large ? "text-h3" : "text-body",
        )}
      >
        {statusText(participant)}
      </p>
      <KetikImageLightbox src={image} onClose={() => setImage(null)} />
    </section>
  );
}
