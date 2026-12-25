import type { LiveRoomModule, LiveRoomParticipant } from "@trainers/types";
import { cn } from "@/lib/utils";
import { LiveRoomPdktStage } from "./LiveRoomPdktStage";
import { LiveRoomTranscript } from "./LiveRoomTranscript";

/** The participants on screen, one or two, for either module. */
export function LiveRoomStage({
  module,
  className,
  ...stage
}: {
  module: LiveRoomModule;
  participants: LiveRoomParticipant[];
  clockOffset: number;
  large?: boolean;
  className?: string;
}) {
  const { participants } = stage;
  if (module === "pdkt")
    return <LiveRoomPdktStage className={className} {...stage} />;
  return (
    <div
      className={cn(
        "grid min-h-0 min-w-0 flex-1 auto-rows-fr gap-3 sm:gap-4",
        participants.length > 1 && "lg:grid-cols-2",
        className,
      )}
    >
      {participants.map((participant) => (
        <LiveRoomTranscript
          key={participant.id}
          participant={participant}
          clockOffset={stage.clockOffset}
          large={stage.large}
        />
      ))}
    </div>
  );
}
