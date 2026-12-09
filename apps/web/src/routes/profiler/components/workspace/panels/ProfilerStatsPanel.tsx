import { useId, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import type { ProfilerPeserta } from "@trainers/types";
import { labelJabatan } from "@trainers/types";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

const jabatanOf = (p: ProfilerPeserta) =>
  labelJabatan[p.jabatan || ""] || p.jabatan || "Belum diisi";

type Row = { name: string; value: number };

type Dimension = {
  key: "jabatan" | "tim" | "gender" | "pendidikan" | "masa";
  title: string;
  valueOf: (p: ProfilerPeserta) => string;
  /** Urutan tetap (mis. jenjang pendidikan); lainnya diurutkan menurut jumlah. */
  order?: string[];
};

const NOT_FILLED = "Belum diisi";

/** Masa kerja di 157 dari `bergabung_date`, dalam tiga kelompok. */
function masaKerja(p: ProfilerPeserta, now: number): string {
  const joined = p.bergabung_date ? Date.parse(p.bergabung_date) : NaN;
  if (Number.isNaN(joined)) return NOT_FILLED;
  const years = (now - joined) / (365.25 * 24 * 60 * 60 * 1000);
  if (years < 1) return "< 1 tahun";
  if (years <= 3) return "1–3 tahun";
  return "> 3 tahun";
}

function dimensions(now: number): Dimension[] {
  return [
    { key: "jabatan", title: "Jabatan", valueOf: jabatanOf },
    {
      key: "gender",
      title: "Jenis kelamin",
      valueOf: (p) => p.jenis_kelamin || NOT_FILLED,
    },
    {
      key: "pendidikan",
      title: "Pendidikan",
      valueOf: (p) => p.pendidikan || NOT_FILLED,
      order: ["SMA", "SMA/SMK", "D3", "S1", "S2", "S3", NOT_FILLED],
    },
    {
      key: "masa",
      title: "Masa kerja di 157",
      valueOf: (p) => masaKerja(p, now),
      order: ["< 1 tahun", "1–3 tahun", "> 3 tahun", NOT_FILLED],
    },
    { key: "tim", title: "Tim", valueOf: (p) => p.tim || NOT_FILLED },
  ];
}

/** Data yang perlu dilengkapi sebelum membuat Slide atau Ekspor. */
const GAPS: {
  title: string;
  label: (count: number) => string;
  /** Teks saat tidak ada yang kurang. */
  complete: string;
  missing: (p: ProfilerPeserta) => boolean;
}[] = [
  {
    title: "Belum punya foto",
    complete: "Semua punya foto",
    label: (n) => `${n} peserta belum punya foto`,
    missing: (p) => !p.foto_url,
  },
  {
    title: "Belum ada NIK OJK",
    complete: "Semua punya NIK OJK",
    label: (n) => `${n} peserta belum ada NIK OJK`,
    missing: (p) => !p.nik_ojk?.trim(),
  },
  {
    title: "Belum ada tanggal bergabung",
    complete: "Semua punya tanggal bergabung",
    label: (n) => `${n} peserta belum ada tanggal bergabung`,
    missing: (p) => !p.bergabung_date,
  },
];

function countRows(peserta: ProfilerPeserta[], dimension: Dimension): Row[] {
  const counts = new Map<string, number>();
  for (const p of peserta) {
    const name = dimension.valueOf(p);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const rows = [...counts].map(([name, value]) => ({ name, value }));
  const { order } = dimension;
  if (!order) return rows.sort((a, b) => b.value - a.value);
  const rank = (name: string) => {
    const index = order.indexOf(name);
    return index === -1 ? order.length : index;
  };
  return rows.sort((a, b) => rank(a.name) - rank(b.name));
}

/** Batang mendatar berlabel angka; setiap batang membuka daftar pesertanya. */
function BarList({
  title,
  rows,
  total,
  onSelect,
}: {
  title: string;
  rows: Row[];
  total: number;
  onSelect: (name: string) => void;
}) {
  const max = Math.max(...rows.map((row) => row.value));
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5"
    >
      <h2 id={id} className="text-sm font-semibold text-foreground">
        {title}
      </h2>
      <ul className="flex flex-col">
        {rows.map((row) => {
          const percent = Math.round((row.value / total) * 100);
          return (
            <li key={row.name}>
              <button
                type="button"
                onClick={() => onSelect(row.name)}
                aria-label={`${row.name}: ${row.value} peserta (${percent}%). Lihat pesertanya`}
                className="grid min-h-11 w-full grid-cols-[minmax(0,8rem)_minmax(0,1fr)_5.5rem] items-center gap-3 rounded-md px-1 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="truncate text-foreground">{row.name}</span>
                <span className="h-2.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className="block h-full rounded-full bg-foreground/80"
                    style={{ width: `${(row.value / max) * 100}%` }}
                  />
                </span>
                <span className="text-right tabular-nums">
                  <span className="font-medium text-foreground">
                    {row.value}
                  </span>
                  <span className="text-muted-foreground"> · {percent}%</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

interface ProfilerStatsPanelProps {
  peserta: ProfilerPeserta[];
}

/** Distribusi jabatan, jenis kelamin, pendidikan, masa kerja, tim, dan kelengkapan data satu folder. */
export default function ProfilerStatsPanel({
  peserta,
}: ProfilerStatsPanelProps) {
  const [modalData, setModalData] = useState<{
    title: string;
    participants: ProfilerPeserta[];
  } | null>(null);

  // Waktu sekali per buka tab: masa kerja tidak bergeser selama dilihat.
  const [now] = useState(() => Date.now());
  const stats = useMemo(
    () =>
      peserta.length
        ? dimensions(now).map((dimension) => ({
            dimension,
            rows: countRows(peserta, dimension),
          }))
        : null,
    [peserta, now],
  );

  const showParticipants = (
    title: string,
    filter: (participant: ProfilerPeserta) => boolean,
  ) => {
    setModalData({
      title,
      participants: peserta.filter(filter),
    });
  };

  if (!stats) {
    return (
      <Empty className="min-h-56 border border-dashed border-border p-8">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <BarChart3 aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>Belum ada data peserta</EmptyTitle>
          <EmptyDescription>
            Statistik muncul setelah folder ini memiliki peserta.
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground tabular-nums">
        Dihitung dari {peserta.length} peserta di folder ini. Klik satu baris
        untuk melihat siapa saja pesertanya.
      </p>

      <div className="grid gap-4 lg:grid-cols-2">
        {stats.map(({ dimension, rows }) => (
          <BarList
            key={dimension.key}
            title={dimension.title}
            rows={rows}
            total={peserta.length}
            onSelect={(name) =>
              showParticipants(
                `${dimension.title}: ${name}`,
                (p) => dimension.valueOf(p) === name,
              )
            }
          />
        ))}
        <section
          aria-labelledby="profiler-stats-gaps"
          className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:p-5 lg:col-span-2"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2
              id="profiler-stats-gaps"
              className="text-sm font-semibold text-foreground"
            >
              Kelengkapan data
            </h2>
            <p className="text-sm text-muted-foreground">
              Membantu sebelum membuat Slide atau Ekspor
            </p>
          </div>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            {GAPS.map((gap) => {
              const count = peserta.filter(gap.missing).length;
              return (
                <li key={gap.title}>
                  {count === 0 ? (
                    <span className="inline-flex min-h-[44px] items-center text-muted-foreground">
                      {gap.complete}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => showParticipants(gap.title, gap.missing)}
                      className="min-h-[44px] rounded-sm text-foreground underline underline-offset-4 outline-none hover:text-foreground/80 focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {gap.label(count)}
                    </button>
                  )}
                </li>
              );
            })}
            <li className="inline-flex min-h-[44px] items-center text-muted-foreground tabular-nums">
              Akun tertaut: {peserta.filter((p) => p.akun_id).length} dari{" "}
              {peserta.length}
            </li>
          </ul>
        </section>
      </div>

      <Dialog
        open={Boolean(modalData)}
        onOpenChange={(open) => !open && setModalData(null)}
      >
        <DialogContent className="max-h-[80vh] max-w-lg overflow-hidden p-0">
          {modalData ? (
            <>
              <DialogHeader className="border-b border-border px-5 py-5 pr-12 sm:px-6">
                <DialogTitle>{modalData.title}</DialogTitle>
                <DialogDescription>
                  {modalData.participants.length} peserta
                </DialogDescription>
              </DialogHeader>
              <ul className="grid min-h-0 gap-2 overflow-y-auto p-4 sm:p-5">
                {modalData.participants.map((participant, index) => (
                  <li
                    key={participant.id || index}
                    className="flex min-w-0 items-center gap-3 rounded-lg border border-border p-3"
                  >
                    <Avatar>
                      <AvatarImage
                        src={participant.foto_url || undefined}
                        alt=""
                        referrerPolicy="no-referrer"
                      />
                      <AvatarFallback>
                        {participant.nama?.charAt(0)?.toUpperCase() || "?"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        {participant.nama || "Tanpa nama"}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        {[participant.tim, jabatanOf(participant)]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
