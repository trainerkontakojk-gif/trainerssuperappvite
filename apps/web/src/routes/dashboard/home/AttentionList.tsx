import { Link } from "@tanstack/react-router";
import {
  formatWibDay,
  type HomeAttentionItem,
  type HomeAttentionKind,
} from "@trainers/types";
import { Cake } from "lucide-react";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { homeClient, unwrapResponse } from "../../../lib/api";
import StatePanel from "@/components/ui/state-panel";
import { CountUp } from "@/components/motion/CountUp";
import { Button } from "../../../components/ui/button";
import { Skeleton } from "../../../components/ui/skeleton";

const MONTH = new Intl.DateTimeFormat("id-ID", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Skor agen selalu satu desimal, mis. "81,4" (lihat contoh di rancangan). */
const SCORE = new Intl.NumberFormat("id-ID", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

type Copy = {
  title: string;
  meta: string;
  module: string;
  moduleColor: string;
  cta: string;
  href: string;
  /** Query tambahan pada tautan CTA (mis. filter status daftar agen). */
  search?: Record<string, string | number | boolean>;
};

/** Pengingat, bukan tindakan: tanpa angka dan tidak ikut "hal menunggu". */
const REMINDER_KINDS = new Set<HomeAttentionKind>(["upcoming_birthday"]);

function daysUntilLabel(days: number): string {
  if (days === 0) return "Hari ini";
  if (days === 1) return "Besok";
  return `${days} hari lagi`;
}

/**
 * Baris kedua item "agen di bawah target": tiga agen terjauh beserta sisanya.
 * `count` adalah jumlah seluruh agen berisiko, jadi sisa = count − daftar.
 */
function worstAgentsLine(item: HomeAttentionItem): string | null {
  const agents = item.worstAgents ?? [];
  if (agents.length === 0) return null;
  const names = agents
    .map((agent) => `${agent.nama} (${SCORE.format(agent.score)})`)
    .join(", ");
  const rest = item.count - agents.length;
  return `Terjauh: ${names}${rest > 0 ? ` dan ${rest} lainnya` : ""}`;
}

const nameList = ({ count, names }: { count: number; names: string[] }) =>
  names.join(", ") +
  (count > names.length ? ` dan ${count - names.length} lainnya` : "");

/** Baris nama di bawah item: agen terjauh, atau siapa yang masuk dan keluar. */
function detailLines(item: HomeAttentionItem): string[] {
  const worst = worstAgentsLine(item);
  if (worst) return [worst];
  if (!item.coaching) return [];
  const { entered, left } = item.coaching;
  return [
    ...(entered.count ? [`Masuk: ${nameList(entered)}`] : []),
    ...(left.count ? [`Keluar: ${nameList(left)}`] : []),
  ];
}

function coachingTotal(item: HomeAttentionItem): string {
  if (!item.coaching) return "";
  const { total, previousTotal } = item.coaching;
  const change = total - previousTotal;
  const direction =
    change === 0
      ? "jumlah tetap"
      : `${change > 0 ? "bertambah" : "berkurang"} ${Math.abs(change)}`;
  return `sekarang ${total} agen, ${direction}`;
}

/** Label dan tujuan tiap jenis item; backend hanya mengirim `kind`. */
const COPY: Record<HomeAttentionKind, (item: HomeAttentionItem) => Copy> = {
  leader_access_pending: () => ({
    title: "Permintaan akses leader",
    meta: "Menunggu persetujuan",
    module: "Administrasi",
    moduleColor: "var(--fg3)",
    cta: "Tinjau",
    href: "/dashboard/access-approval",
  }),
  agents_below_target: (item) => ({
    title: "Agen di bawah target skor 95",
    meta: `${item.scope === "team" ? "Tim Anda" : "Semua layanan"} · ${
      item.period
        ? MONTH.format(Date.UTC(item.period.year, item.period.month - 1))
        : "Periode audit terbaru"
    }`,
    module: "SIDAK",
    moduleColor: "var(--module-sidak)",
    cta: "Lihat agen",
    href: "/sidak/agents",
    // Daftar agen membuka filter "Di bawah target 95" yang sama.
    search: {
      status: "below",
      ...(item.period && {
        tahun: item.period.year,
        bulan: item.period.month,
      }),
    },
  }),
  coaching_changes: (item) => ({
    title: `Daftar coaching berubah: ${item.coaching?.entered.count ?? 0} masuk, ${item.coaching?.left.count ?? 0} keluar`,
    meta: [
      item.period &&
        MONTH.format(Date.UTC(item.period.year, item.period.month - 1)),
      coachingTotal(item),
    ]
      .filter(Boolean)
      .join(" · "),
    module: "TNA",
    moduleColor: "var(--module-tna)",
    cta: "Lihat perubahan",
    href: "/tna",
    search: { perubahan: true },
  }),
  qa_period_missing: (item) => ({
    title: item.period
      ? `Periode QA ${MONTH.format(Date.UTC(item.period.year, item.period.month - 1))} belum dibuat`
      : "Periode QA yang berjalan belum dibuat",
    meta: "Input temuan untuk periode ini belum bisa dipakai",
    module: "SIDAK",
    moduleColor: "var(--module-sidak)",
    cta: "Buat periode",
    href: "/sidak/periods",
  }),
  upcoming_birthday: (item) => {
    const b = item.birthday;
    return {
      title: b
        ? `Ulang tahun ${b.nama} ke-${b.age}`
        : "Ulang tahun peserta terdekat",
      meta: b
        ? `${formatWibDay(b.tglLahir.slice(0, 10), false)} · ${daysUntilLabel(b.daysUntil)} · ${b.batchName}`
        : "",
      module: "KTP",
      moduleColor: "var(--module-profiler)",
      cta: "Buka folder",
      href: "/profiler",
      search: b ? { batch: b.batchName } : undefined,
    };
  },
};

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; items: HomeAttentionItem[]; partial: boolean };

/** "Perlu perhatian": item dari `GET /home/attention`, sesuai capability. */
export function AttentionList() {
  const [state, setState] = useState<State>({ status: "loading" });

  const load = useCallback(async () => {
    setState({ status: "loading" });
    try {
      const data = await unwrapResponse(await homeClient.attention.$get());
      setState({ status: "ready", items: data.items, partial: data.partial });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const waiting =
    state.status === "ready"
      ? state.items.filter((item) => !REMINDER_KINDS.has(item.kind)).length
      : 0;

  const retry = (
    <Button
      type="button"
      variant="outline"
      className="min-h-[44px]"
      onClick={() => void load()}
    >
      Coba lagi
    </Button>
  );

  return (
    <section aria-labelledby="home-attention-title" className="home-section">
      <div className="home-section-head">
        <h2 id="home-attention-title" className="home-section-title">
          Perlu perhatian
        </h2>
        {state.status === "loading" && (
          <Skeleton
            aria-hidden="true"
            className="home-section-sub h-[19.5px] w-32 bg-border"
          />
        )}
        {waiting > 0 && (
          <p className="home-section-sub">{waiting} hal menunggu Anda</p>
        )}
      </div>

      {state.status === "loading" && (
        <div className="home-attention" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="home-attention-row">
              <Skeleton className="h-7 w-8" />
              <div className="flex h-[40px] min-w-0 flex-col justify-center gap-2">
                <Skeleton className="h-4 w-56 max-w-full" />
                <Skeleton className="h-3 w-72 max-w-full" />
              </div>
              <div className="home-attention-action flex items-center">
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          ))}
          <span className="sr-only">Memuat daftar tindakan</span>
        </div>
      )}

      {state.status === "error" && (
        <StatePanel
          type="error"
          compact
          title="Daftar tindakan belum dapat dimuat"
          description="Periksa koneksi Anda, lalu coba lagi."
          action={retry}
        />
      )}

      {state.status === "ready" && state.items.length === 0 && (
        <StatePanel
          type={state.partial ? "warning" : "empty"}
          compact
          title={
            state.partial
              ? "Sebagian data tidak termuat"
              : "Tidak ada yang menunggu"
          }
          description={
            state.partial
              ? "Beberapa sumber gagal dimuat, jadi daftar ini mungkin belum lengkap."
              : "Semua permintaan dan periode sudah ditangani."
          }
          action={state.partial ? retry : undefined}
        />
      )}

      {state.status === "ready" && state.items.length > 0 && (
        <>
          <ul className="home-attention">
            {state.items.map((item, index) => {
              const copy = COPY[item.kind](item);
              const lines = detailLines(item);
              return (
                <li key={item.kind} style={{ "--i": index } as CSSProperties}>
                  <Link
                    to={copy.href as any}
                    search={copy.search as any}
                    className="home-attention-row"
                  >
                    <span className="home-attention-count">
                      {REMINDER_KINDS.has(item.kind) ? (
                        <Cake
                          className="h-6 w-6"
                          style={{ color: copy.moduleColor }}
                          aria-hidden="true"
                        />
                      ) : (
                        <CountUp value={item.count} />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-label font-semibold text-fg">
                        {copy.title}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-fg2">
                        <span className="inline-flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: copy.moduleColor }}
                            aria-hidden="true"
                          />
                          {copy.module}
                        </span>
                        <span>{copy.meta}</span>
                      </p>
                      {lines.map((line) => (
                        <p
                          key={line}
                          className="mt-1 text-caption text-fg2 max-[560px]:line-clamp-2"
                        >
                          {line}
                        </p>
                      ))}
                    </div>
                    <span className="home-link home-attention-action whitespace-nowrap">
                      {copy.cta}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          {state.partial && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-caption text-fg2">
              <p>
                Sebagian data tidak termuat, jadi daftar ini mungkin belum
                lengkap.
              </p>
              {retry}
            </div>
          )}
        </>
      )}
    </section>
  );
}
