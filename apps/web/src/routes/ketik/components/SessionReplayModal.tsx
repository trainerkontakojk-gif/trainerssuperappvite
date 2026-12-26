import { useReducer, useEffect, useRef } from "react";
import { playbackReducer, type PlaybackState } from "../hooks/replayLifecycle";
import { motion, AnimatePresence } from "framer-motion";
import {
  X,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  MessageSquare,
  Clock,
} from "lucide-react";
import type { ChatMessage, KetikTypoFinding } from "@trainers/types";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "../../../components/ui/dialog";
import { formatMessageClock, messageDate } from "../utils/messageTiming";

interface SessionReplayModalProps {
  isOpen: boolean;
  onClose: () => void;
  messages: ChatMessage[];
  typos?: KetikTypoFinding[];
  scenarioTitle?: string;
  consumerName?: string;
  /** Wajib diisi bila dibuka dari lapisan `fixed z-[100]` (tahap Telaah). */
  container?: HTMLElement | null;
}

export function SessionReplayModal({
  isOpen,
  onClose,
  messages,
  typos = [],
  scenarioTitle = "Session Replay",
  consumerName = "Consumer",
  container,
}: SessionReplayModalProps) {
  const [playback, dispatch] = useReducer(playbackReducer, {
    status: "closed",
    index: 0,
    count: messages.length,
  } satisfies PlaybackState);
  const currentIndex = playback.index;
  const isPlaying = playback.status === "playing";
  const scrollRef = useRef<HTMLDivElement>(null);

  const renderTextWithHighlights = (text: string, messageId?: string) => {
    if (!messageId || !typos || typos.length === 0) return text;
    const messageTypos = typos.filter((t) => t.messageId === messageId);
    if (messageTypos.length === 0) return text;
    let parts: (string | React.ReactNode)[] = [text];
    messageTypos.forEach((typo) => {
      const newParts: (string | React.ReactNode)[] = [];
      parts.forEach((part) => {
        if (typeof part === "string") {
          const escapedWord = typo.originalWord.replace(
            /[.*+?^${}()|[\]\\]/g,
            "\\$&",
          );
          const regex = new RegExp(`(${escapedWord})`, "gi");
          const split = part.split(regex);
          for (let i = 0; i < split.length; i++) {
            if (i % 2 === 1) {
              newParts.push(
                <span
                  key={`${typo.id}-${i}`}
                  className="relative group/typo cursor-help inline-block"
                >
                  <span className="underline decoration-destructive-text decoration-wavy underline-offset-4 bg-destructive/5 px-0.5 rounded transition-colors group-hover/typo:bg-destructive/10">
                    {split[i]}
                  </span>
                  <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 bg-slate-900 text-white text-caption font-bold rounded-lg opacity-0 group-hover/typo:opacity-100 transition-opacity whitespace-nowrap z-[210] shadow-xl pointer-events-none border border-white/10">
                    <span className="text-white/50 mr-1 italic">Saran:</span>
                    <span className="text-success">{typo.correctedWord}</span>
                    <div className="absolute top-full left-1/2 -translate-x-1/2 border-[6px] border-transparent border-t-slate-900" />
                  </span>
                </span>,
              );
            } else if (split[i]) {
              newParts.push(split[i]);
            }
          }
        } else {
          newParts.push(part);
        }
      });
      parts = newParts;
    });
    return parts;
  };

  // Satu modal dipakai untuk banyak sesi: setiap kali dibuka, mulai dari awal.
  useEffect(() => {
    dispatch(
      isOpen ? { type: "open", count: messages.length } : { type: "close" },
    );
  }, [isOpen, messages]);

  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const timer = setTimeout(() => dispatch({ type: "tick" }), 1500);
    return () => clearTimeout(timer);
  }, [isOpen, isPlaying, currentIndex]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTo({
        top: scrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [currentIndex]);

  const currentMessages = messages.slice(0, currentIndex + 1);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          dispatch({ type: "close" });
          onClose();
        }
      }}
    >
      <DialogContent
        showCloseButton={false}
        container={container}
        aria-modal="true"
        className="z-[200] w-[calc(100%-1.5rem)] max-w-2xl gap-0 p-0 rounded-[2rem] overflow-hidden flex flex-col h-[86vh] max-h-[86vh] shadow-2xl shadow-black/10 bg-card text-body text-foreground ring-0 border border-border/50 sm:max-w-2xl"
      >
        <header className="px-5 py-4 sm:px-6 sm:py-5 border-b flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="size-[44px] rounded-xl bg-primary/10 flex items-center justify-center">
              <Play className="w-5 h-5 text-primary fill-current" />
            </div>
            <div>
              <DialogTitle className="font-sans text-h3 sm:text-xl font-black text-foreground tracking-tight leading-normal line-clamp-1">
                {scenarioTitle}
              </DialogTitle>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-caption font-black uppercase tracking-widest text-primary">
                  Replay
                </span>
                <span className="w-1 h-1 bg-foreground/20 rounded-full" />
                <span className="text-caption font-black uppercase tracking-widest text-muted-foreground">
                  {consumerName}
                </span>
              </div>
            </div>
          </div>
          <DialogClose
            aria-label="Tutup replay"
            className="w-10 h-10 flex items-center justify-center hover:bg-foreground/5 rounded-xl transition-all"
          >
            <X className="w-5 h-5 text-muted-foreground" />
          </DialogClose>
        </header>

        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-3 bg-background/50"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center opacity-20">
              <MessageSquare className="w-12 h-12 mb-4" />
              <p className="font-black uppercase tracking-widest text-caption">
                Tidak ada pesan
              </p>
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {currentMessages.map((msg, idx) => {
                if (msg.sender === "system") {
                  return (
                    <motion.div
                      key={msg.id || idx}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex justify-center py-2"
                    >
                      <span className="text-caption font-black uppercase tracking-widest text-muted-foreground/60 bg-foreground/5 px-3 py-1 rounded-full">
                        {msg.text}
                      </span>
                    </motion.div>
                  );
                }
                const isAgent = msg.sender === "agent";
                return (
                  <motion.div
                    key={msg.id || idx}
                    initial={{ opacity: 0, scale: 0.95, y: 10 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    className={`flex w-full ${isAgent ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] px-5 py-3.5 relative text-body leading-relaxed shadow-sm ${isAgent ? "bg-emerald-600 text-white rounded-[1.5rem] rounded-tr-none" : "bg-foreground/[0.03] border border-border/50 text-foreground rounded-[1.5rem] rounded-tl-none"}`}
                    >
                      <div className="font-medium whitespace-pre-wrap break-words">
                        {renderTextWithHighlights(msg.text, msg.id)}
                      </div>
                      <div
                        className={`text-caption font-black uppercase tracking-widest mt-2 flex items-center gap-1.5 opacity-60 ${isAgent ? "justify-end" : "justify-start"}`}
                      >
                        <Clock className="w-2.5 h-2.5" />
                        {(() => {
                          const sentAt = messageDate(msg);
                          return sentAt ? (
                            <time dateTime={msg.timestamp}>
                              {formatMessageClock(sentAt)}
                            </time>
                          ) : null;
                        })()}
                      </div>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          )}
        </div>

        <footer className="p-5 sm:p-6 border-t shrink-0">
          <div className="max-w-md mx-auto">
            <div className="mb-6 flex items-center gap-4">
              <div className="flex-1 h-1.5 bg-foreground/5 rounded-full overflow-hidden">
                <motion.div
                  className="h-full bg-primary"
                  initial={{ width: 0 }}
                  animate={{
                    width: `${messages.length ? ((currentIndex + 1) / messages.length) * 100 : 0}%`,
                  }}
                />
              </div>
              <span className="text-caption font-black tabular-nums text-muted-foreground min-w-[40px]">
                {messages.length ? currentIndex + 1 : 0} / {messages.length}
              </span>
            </div>
            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => dispatch({ type: "reset" })}
                disabled={!messages.length}
                className="w-12 h-12 flex items-center justify-center rounded-2xl border border-border/50 hover:bg-foreground/5 transition-all"
                title="Ulang dari awal"
              >
                <RotateCcw className="w-5 h-5" />
              </button>
              <button
                onClick={() => dispatch({ type: "step", direction: -1 })}
                disabled={currentIndex === 0}
                className="w-12 h-12 flex items-center justify-center rounded-2xl border border-border/50 hover:bg-foreground/5 transition-all disabled:opacity-20"
                title="Previous"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                onClick={() => dispatch({ type: "toggle" })}
                disabled={!messages.length || playback.status === "ended"}
                className="w-16 h-16 bg-primary text-white flex items-center justify-center rounded-[2rem] shadow-lg shadow-primary/20 hover:scale-105 active:scale-95 transition-all"
                title={isPlaying ? "Pause" : "Play"}
              >
                {isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current translate-x-0.5" />
                )}
              </button>
              <button
                onClick={() => dispatch({ type: "step", direction: 1 })}
                disabled={
                  !messages.length || currentIndex >= messages.length - 1
                }
                className="w-12 h-12 flex items-center justify-center rounded-2xl border border-border/50 hover:bg-foreground/5 transition-all disabled:opacity-20"
                title="Next"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
              <div className="w-12" />
            </div>
            <p className="text-center mt-6 text-caption font-black uppercase tracking-[0.2em] text-muted-foreground/40">
              Stepping through session replay
            </p>
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
