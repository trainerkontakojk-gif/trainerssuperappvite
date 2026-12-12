import type { ReactNode } from "react";
import { Info } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

/**
 * Tombol ⓘ yang membuka penjelasan singkat. Popover, bukan tooltip hover, agar
 * bisa dibuka dengan sentuhan dan keyboard. Dipakai untuk catatan yang perlu
 * tersedia tetapi tidak perlu dibaca setiap kali halaman dibuka.
 */
export function InfoTip({
  label,
  className = "",
  children,
}: {
  className?: string;
  /** Nama aksesibel tombol, mis. "Tentang angka heatmap". */
  label: string;
  children: ReactNode;
}) {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        openOnHover
        delay={300}
        className={`relative inline-grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none before:absolute before:-inset-2.5 before:content-[''] ${className}`}
      >
        <Info aria-hidden="true" className="size-4" />
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align="start"
        className="max-w-[min(20rem,calc(100vw-2rem))] p-3 text-label leading-relaxed text-fg2"
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
