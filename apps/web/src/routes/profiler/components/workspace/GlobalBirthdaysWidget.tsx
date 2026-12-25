import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type {
  ProfilerFolder,
  ProfilerUpcomingBirthday,
} from "@trainers/types";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

import { profilerApi } from "../../../../lib/profilerService";
import { formatDate } from "../../utils/birthday";
import { useFolderPath } from "./useProfilerPersonSearch";

type Status = "loading" | "error" | "ready";

/** Jumlah ulang tahun terdekat yang ditampilkan di ringkasan tahun. */
const LIMIT = 5;

interface GlobalBirthdaysWidgetProps {
  /** Untuk menulis folder sebagai "Tim › Folder". */
  folders: ProfilerFolder[];
  /** Membuka folder peserta dan menandai peserta di URL. */
  onOpenPeserta: (batchName: string, pesertaId: string) => void;
  className?: string;
}

function whenLabel(daysUntil: number): string {
  if (daysUntil === 0) return "Hari ini";
  if (daysUntil === 1) return "Besok";
  return `${daysUntil} hari lagi`;
}

/** Strip ulang tahun terdekat dari seluruh data di beranda tahun. */
export default function GlobalBirthdaysWidget({
  folders,
  onOpenPeserta,
  className,
}: GlobalBirthdaysWidgetProps) {
  const pathOf = useFolderPath(folders);
  const [status, setStatus] = useState<Status>("loading");
  const [data, setData] = useState<ProfilerUpcomingBirthday[]>([]);

  const load = () => {
    setStatus("loading");
    profilerApi
      .getUpcomingBirthdays(LIMIT)
      .then((res) => {
        setData(res ?? []);
        setStatus("ready");
      })
      .catch(() => setStatus("error"));
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <section
      aria-labelledby="profiler-birthdays-title"
      className={cn("flex flex-col gap-3", className)}
    >
      <div className="flex items-baseline justify-between gap-3">
        <h2
          id="profiler-birthdays-title"
          className="font-outfit text-body font-semibold text-foreground"
        >
          Ulang tahun terdekat
        </h2>
        <span className="text-caption text-fg3">
          {LIMIT} terdekat · seluruh data
        </span>
      </div>

      {status === "loading" ? (
        <div
          role="status"
          aria-label="Memuat ulang tahun"
          className="grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-2"
        >
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : status === "error" ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface-elevated p-4">
          <p role="alert" className="text-label text-destructive-text">
            Gagal memuat ulang tahun.
          </p>
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={load}
            className="min-h-[44px]"
          >
            <RefreshCw data-icon="inline-start" aria-hidden="true" />
            Coba lagi
          </Button>
        </div>
      ) : data.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-4 text-label text-fg3">
          Belum ada data tanggal lahir.
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(12.5rem,1fr))] gap-2">
          {data.map((birthday) => {
            const isToday = birthday.daysUntil === 0;
            return (
              <li key={birthday.id} className="flex">
                <button
                  type="button"
                  onClick={() =>
                    onOpenPeserta(birthday.batch_name, birthday.id)
                  }
                  className="flex min-h-[44px] w-full min-w-0 flex-col items-start gap-1 rounded-xl border border-border bg-surface-elevated p-3.5 text-left outline-none transition-[background-color,border-color,scale] duration-150 ease-[cubic-bezier(.23,1,.32,1)] hover:border-fg3/40 hover:bg-muted active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                >
                  <span
                    className={cn(
                      "text-caption tabular-nums",
                      isToday
                        ? "font-semibold text-module-profiler"
                        : "text-fg3",
                    )}
                  >
                    {whenLabel(birthday.daysUntil)} ·{" "}
                    {formatDate(birthday.tgl_lahir)}
                  </span>
                  <span className="w-full truncate text-label font-semibold text-foreground">
                    {birthday.nama}
                  </span>
                  <span className="text-caption text-fg2 tabular-nums">
                    Genap {birthday.age} tahun
                  </span>
                  <span className="w-full truncate text-caption text-fg3">
                    {pathOf(birthday.batch_name)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
