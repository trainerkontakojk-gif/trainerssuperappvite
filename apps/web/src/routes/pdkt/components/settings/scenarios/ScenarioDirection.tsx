import { cn } from "@/lib/utils";
import type { PdktScenario } from "@trainers/types";
import { REPLY_DIRECTIONS, getReplyDirection } from "./replyDirections";

/** Warna penanda arah balasan; "Jebakan" memakai warna modul. */
const DIRECTION_DOT: Record<string, string> = {
  cc_only: "bg-muted-foreground",
  ojk_request_in_body: "bg-module-pdkt",
  ojk: "bg-foreground",
};

/** Arah balasan di baris daftar skenario. */
export function ScenarioDirection({ scenario }: { scenario: PdktScenario }) {
  const direction = REPLY_DIRECTIONS.find(
    (item) => item.id === getReplyDirection(scenario),
  )!;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        direction.id === "ojk_request_in_body"
          ? "text-module-pdkt"
          : "text-fg2",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 shrink-0 rounded-full",
          DIRECTION_DOT[direction.id],
        )}
      />
      {direction.title}
    </span>
  );
}
