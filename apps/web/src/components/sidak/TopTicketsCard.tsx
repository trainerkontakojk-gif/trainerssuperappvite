import { cn } from "@/lib/utils";
import { topTicketLabel } from "./rootCauseTicketUtils";
import { formatSidakScore } from "../../utils/sidakScoreStatus";

interface TicketItem {
  no_tiket: string;
  scoreDeduction: number;
  findingCount: number;
  heaviestParam: string;
  isSamplingQa?: boolean;
}

interface Props {
  tickets: TicketItem[];
  /** Bila diisi, setiap baris menjadi tombol yang membuka tiket di tab Temuan. */
  onTicketSelect?: (ticketKey: string) => void;
}

const rowClass =
  "grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5 py-2.5 text-left";

/**
 * Tiket dengan pengurang skor terbesar di bulan terpilih, tanpa kartu:
 * nomor tiket, poin yang hilang, lalu parameter terberat dan jumlah temuan.
 */
export default function TopTicketsCard({ tickets, onTicketSelect }: Props) {
  return (
    <section
      aria-label="Tiket pengurang skor terbesar"
      className="flex min-w-0 flex-col"
    >
      <h3 className="flex items-baseline gap-2 pb-1 font-display text-h3 font-bold tracking-tight text-foreground">
        Tiket pengurang terbesar
        <span className="font-sans text-caption font-normal tracking-normal text-muted-foreground tabular-nums">
          {tickets.length} tiket
        </span>
      </h3>

      {tickets.length === 0 ? (
        <p className="py-2.5 text-label text-fg2">
          Tidak ada tiket yang mengurangi skor di bulan ini.
        </p>
      ) : (
        <ul className="flex flex-col">
          {tickets.map((ticket) => {
            const content = (
              <>
                <span className="min-w-0 break-words font-mono text-label font-medium text-foreground">
                  <span className="sr-only">No. tiket </span>
                  {topTicketLabel(ticket)}
                </span>
                <span className="whitespace-nowrap font-semibold tabular-nums text-destructive-text">
                  −{formatSidakScore(ticket.scoreDeduction)} poin
                </span>
                <span className="col-span-2 break-words text-caption text-muted-foreground">
                  {ticket.heaviestParam} · {ticket.findingCount} temuan
                </span>
              </>
            );
            return (
              <li
                key={ticket.no_tiket}
                className="border-b border-border"
              >
                {onTicketSelect ? (
                  <button
                    type="button"
                    onClick={() => onTicketSelect(ticket.no_tiket)}
                    title="Buka di tab Temuan"
                    className={cn(
                      rowClass,
                      "-mx-2 w-[calc(100%+1rem)] min-h-[44px] rounded-lg px-2 transition-[background-color,scale] duration-150 ease-out hover:bg-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring active:scale-[0.97] motion-reduce:transition-none motion-reduce:active:scale-100",
                    )}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={rowClass}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
