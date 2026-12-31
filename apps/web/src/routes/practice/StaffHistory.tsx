import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { pageTitleClass } from "@/components/ui/page-header";
import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ArrowLeft, Search } from "lucide-react";
import {
  can,
  normalizeRole,
  type KetikHistoryDetail,
  type KetikReviewStatus,
  type KetikSessionHistoryItem,
} from "@trainers/types";
import type { InferResponseType } from "hono/client";
import { unwrapResponse } from "../../lib/api";
import { practiceHistoryClient } from "../../lib/api/rpc-client";
import { Pagination } from "../../components/ui/Pagination";
import { Button } from "../../components/ui/button";
import { Skeleton } from "../../components/ui/skeleton";
import { useAuthStore } from "../../store/authStore";
import { ReadOnlyBadge } from "../../components/ReadOnlyBadge";
import { rowMotion } from "@/components/motion/rowMotion";
import { getTelefunSession, mapTelefunSessionRow } from "../telefun/telefunApi";
import type { CallRecord } from "../telefun/types";
import type { PdktMailboxItem } from "@trainers/types";
import { buildReplayMailboxItem } from "../pdkt/utils/replaySession";
import { mapHistoryRow } from "../pdkt/utils/sessionHistory";
import type { PdktEvaluationEntry } from "../pdkt/utils/usePdktEvaluations";

// Layar Telaah Telefun hanya dimuat saat sesi Telefun dibuka.
const TelefunReviewStage = lazy(() =>
  import("../telefun/components/TelefunReviewStage").then((m) => ({
    default: m.TelefunReviewStage,
  })),
);

async function fetchTelefunRecord(id: string): Promise<CallRecord> {
  return mapTelefunSessionRow(await getTelefunSession(id));
}

// Layar Telaah KETIK hanya dimuat saat sesi KETIK dibuka.
const KetikReviewStage = lazy(() =>
  import("../ketik/components/KetikReviewStage").then((m) => ({
    default: m.KetikReviewStage,
  })),
);

const staffKetik = practiceHistoryClient.history.ketik[":id"];

async function fetchKetikSession(id: string): Promise<KetikHistoryDetail> {
  return (await unwrapResponse(
    await staffKetik.sesi.$get({ param: { id } }),
  )) as KetikHistoryDetail;
}

async function fetchKetikReviewStatus(id: string): Promise<KetikReviewStatus> {
  return (await unwrapResponse(
    await staffKetik.telaah.$get({ param: { id } }),
  )) as KetikReviewStatus;
}

/** Status dan hasil telaah KETIK lewat jalur staf (hanya baca). */
const staffKetikReviewReads = {
  getReviewStatus: fetchKetikReviewStatus,
  getReviewDetail: async (id: string) => {
    const status = await fetchKetikReviewStatus(id);
    if (!status.detail) throw new Error("KETIK review result not ready");
    return status.detail;
  },
};

// Layar Telaah PDKT hanya dimuat saat sesi PDKT dibuka.
const PdktReviewStage = lazy(() =>
  import("../pdkt/components/PdktReviewStage").then((m) => ({
    default: m.PdktReviewStage,
  })),
);
const PdktWorkspaceHeader = lazy(() =>
  import("../pdkt/components/PdktWorkspaceHeader").then((m) => ({
    default: m.PdktWorkspaceHeader,
  })),
);

type PdktReplay = { item: PdktMailboxItem; evaluation: PdktEvaluationEntry };

/** Sesi PDKT staf dalam bentuk replay yang sama dengan Riwayat saya. */
async function fetchPdktReplay(id: string): Promise<PdktReplay> {
  const row = await unwrapResponse(
    await practiceHistoryClient.history.pdkt[":id"].sesi.$get({
      param: { id },
    }),
  );
  const replay = buildReplayMailboxItem(mapHistoryRow(row));
  if (!replay) throw new Error("PDKT session has no emails");
  return replay;
}

const list = practiceHistoryClient.history[":module"];
type Page = InferResponseType<typeof list.$get, 200>["data"];
type Module = "ketik" | "pdkt" | "telefun";
const statuses = {
  not_started: "Belum ditelaah",
  pending: "Menunggu",
  processing: "Diproses",
  failed: "Gagal",
  completed: "Selesai",
} as const;

export function PracticeHistoryScope({
  module,
  children,
}: {
  module: Module;
  children: ReactNode;
}) {
  const profile = useAuthStore((state) => state.profile);
  const role = normalizeRole(profile?.role);
  const searchString = useLocation({
    select: (location) => location.searchStr,
  });
  const allowed = can(role, "practice.history.staff.read");
  const search = new URLSearchParams(searchString);
  const shared = search.get("cakupan") === "staf";
  const navRef = useScopePill(allowed, shared);
  if (!allowed) return children;
  const to = `/${module}/history` as const;
  return (
    <>
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6">
        <nav
          ref={navRef}
          aria-label="Cakupan riwayat"
          className="relative inline-flex gap-1 rounded-xl border border-border bg-muted/50 p-1 text-label"
        >
          <span
            aria-hidden="true"
            className="scope-pill rounded-lg bg-background shadow-sm"
          />
          <Link
            to={to}
            search={{}}
            activeOptions={{ exact: true }}
            data-selected={!shared}
            className={scopeTabClass}
          >
            {module === "telefun" ? "Semua panggilan" : "Riwayat saya"}
          </Link>
          <Link
            to={to}
            search={{ cakupan: "staf" }}
            data-selected={shared}
            className={scopeTabClass}
          >
            Admin &amp; Trainer
          </Link>
        </nav>
      </div>
      {shared ? (
        <StaffHistory
          key={`${profile?.id ?? ""}:${searchString}`}
          module={module}
          search={search}
        />
      ) : (
        children
      )}
    </>
  );
}

function stageFallback(label: string) {
  return (
    <p
      role="status"
      className="mx-auto max-w-6xl px-6 py-10 text-label text-muted-foreground"
    >
      {label}
    </p>
  );
}

const scopeTabClass =
  "relative inline-flex min-h-[40px] items-center rounded-lg px-3.5 font-medium text-fg2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[selected=true]:text-foreground";

/**
 * Satu pil di belakang pilihan cakupan yang bergeser ke pilihan aktif
 * (`.scope-pill` di `index.css`). Posisi diukur dari link terpilih; gerak
 * baru dinyalakan setelah ukuran pertama, supaya pil tidak tumbuh dari kiri
 * saat halaman dibuka.
 */
function useScopePill(enabled: boolean, shared: boolean) {
  const navRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!enabled || !nav) return;
    const measure = () => {
      const selected = nav.querySelector<HTMLElement>('[data-selected="true"]');
      const pill = nav.querySelector<HTMLElement>(".scope-pill");
      if (!selected || !pill) return;
      pill.style.setProperty("--pill-left", `${selected.offsetLeft}px`);
      pill.style.setProperty("--pill-width", `${selected.offsetWidth}px`);
    };
    measure();
    const frame = requestAnimationFrame(() => {
      nav.querySelector(".scope-pill")?.setAttribute("data-ready", "true");
    });
    const resize = new ResizeObserver(measure);
    resize.observe(nav);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [enabled, shared]);
  return navRef;
}

const moduleLabels: Record<Module, string> = {
  ketik: "KETIK",
  pdkt: "PDKT",
  telefun: "Telefun",
};

function roleLabel(role: string | null | undefined): string {
  if (role === "admin") return "Admin";
  if (role === "trainer") return "Trainer";
  return role ?? "";
}

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

const inputClass =
  "min-h-[44px] rounded-lg border border-border bg-background text-label text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

type Result =
  | { kind: "loading" }
  | { kind: "error" }
  /** Telefun dibuka di layar Telaah yang sama dengan riwayat sendiri. */
  | { kind: "telefun"; record: CallRecord }
  /** KETIK dibuka di layar Telaah yang sama dengan riwayat sendiri. */
  | { kind: "ketik"; session: KetikHistoryDetail }
  /** PDKT dibuka di layar Telaah yang sama dengan riwayat sendiri. */
  | { kind: "pdkt"; replay: PdktReplay }
  | { kind: "list"; page: Page };

function StaffHistory({
  module,
  search,
}: {
  module: Module;
  search: URLSearchParams;
}) {
  const to = `/${module}/history` as const;
  const navigate = useNavigate();
  const id = search.get("sesi");
  const q = search.get("q") ?? "";
  const rawStatus = search.get("status") ?? "";
  const status = Object.hasOwn(statuses, rawStatus)
    ? (rawStatus as keyof typeof statuses)
    : undefined;
  const page = search.get("halaman") ?? "1";
  const [result, setResult] = useState<Result>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<Result> {
      if (id && module === "telefun") {
        return { kind: "telefun", record: await fetchTelefunRecord(id) };
      }
      if (id && module === "ketik") {
        return { kind: "ketik", session: await fetchKetikSession(id) };
      }
      if (id && module === "pdkt") {
        return { kind: "pdkt", replay: await fetchPdktReplay(id) };
      }
      return {
        kind: "list",
        page: await unwrapResponse(
          await list.$get({ param: { module }, query: { q, status, page } }),
        ),
      };
    }
    void load().then(
      (data) => {
        if (!cancelled) setResult(data);
      },
      () => {
        if (!cancelled) setResult({ kind: "error" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, id, module, page, q, status]);

  function link(key: string, value?: string) {
    const next = new URLSearchParams(search);
    if (value) next.set(key, value);
    else next.delete(key);
    return Object.fromEntries(next);
  }

  const backLink = (
    <Link
      to={id ? to : `/${module}`}
      search={id ? link("sesi") : {}}
      className="inline-flex min-h-[44px] items-center gap-2 self-start rounded-lg text-label font-medium text-fg2 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {id ? "Kembali ke riwayat" : moduleLabels[module]}
    </Link>
  );

  if (result.kind === "ketik") {
    const session = result.session;
    return (
      <Suspense fallback={stageFallback("Memuat sesi latihan…")}>
        <KetikReviewStage
          key={session.id}
          session={session}
          previousScore={session.previousFinalScore}
          canStartReview={false}
          readOnly
          backLabel="Kembali ke riwayat"
          reviewReads={staffKetikReviewReads}
          onBack={() => void navigate({ to, search: link("sesi") })}
          onSessionChange={(updated: KetikSessionHistoryItem) =>
            setResult({
              kind: "ketik",
              session: {
                ...updated,
                previousFinalScore: session.previousFinalScore,
                attachments: session.attachments,
              },
            })
          }
        />
      </Suspense>
    );
  }

  if (result.kind === "pdkt") {
    const { item, evaluation } = result.replay;
    const back = () => void navigate({ to, search: link("sesi") });
    return (
      <Suspense fallback={stageFallback("Memuat sesi latihan…")}>
        <div className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-background text-foreground">
          <PdktWorkspaceHeader
            mode="focus"
            stage="telaah"
            item={item}
            readOnly
            backLabel="Kembali ke riwayat"
            onInbox={back}
          />
          <PdktReviewStage
            key={item.id}
            item={item}
            status={evaluation.status}
            result={evaluation.result}
            error={evaluation.error}
            onInbox={back}
            inboxLabel="Kembali ke riwayat"
          />
        </div>
      </Suspense>
    );
  }

  if (result.kind === "telefun") {
    return (
      <Suspense fallback={stageFallback("Memuat panggilan…")}>
        <TelefunReviewStage
          key={result.record.id}
          record={result.record}
          history={[result.record]}
          readOnly
          backLabel="Kembali ke riwayat"
          onBack={() => void navigate({ to, search: link("sesi") })}
          onRecordChange={(record) => setResult({ kind: "telefun", record })}
          fetchDetail={fetchTelefunRecord}
        />
      </Suspense>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-8">
      <header className="flex flex-col gap-5">
        {backLink}
        <div className="flex max-w-[62ch] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className={`${pageTitleClass}`}>Riwayat Admin &amp; Trainer</h1>
            {id && <ReadOnlyBadge />}
          </div>
          {!id && (
            <p className="text-[15px] leading-6 text-fg2">
              Latihan {moduleLabels[module]} yang dijalankan akun Admin dan
              Trainer. Hanya bisa dilihat, tidak bisa diubah atau dihapus.
            </p>
          )}
        </div>
        {result.kind === "list" && result.page.total > 0 && (
          <p className="text-label font-medium text-fg2">
            {result.page.total} sesi
          </p>
        )}
      </header>

      <section
        aria-label="Sesi Admin & Trainer"
        className="flex flex-col gap-4"
      >
        {!id && (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void navigate({
                to,
                search: {
                  cakupan: "staf",
                  q: String(form.get("q") ?? ""),
                  status: String(form.get("status") ?? ""),
                },
              });
            }}
          >
            <label className="relative flex items-center sm:w-96">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 size-4 text-muted-foreground"
              />
              <input
                className={`${inputClass} w-full pr-3 pl-9`}
                aria-label="Cari pelaksana, peserta, atau skenario"
                placeholder="Cari pelaksana, peserta, atau skenario"
                name="q"
                type="search"
                defaultValue={q}
                maxLength={120}
              />
            </label>
            <div className="flex gap-3">
              <select
                className={`${inputClass} min-w-0 flex-1 px-3 sm:w-48 sm:flex-none`}
                aria-label="Status telaah"
                name="status"
                defaultValue={status ?? ""}
              >
                <option value="">Semua status</option>
                {Object.entries(statuses).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                variant="outline"
                className="min-h-[44px] px-4 text-label"
              >
                Cari
              </Button>
            </div>
          </form>
        )}

        <div className="overflow-hidden rounded-xl border border-border bg-surface-elevated">
          {result.kind === "loading" ? (
            <div className="flex flex-col gap-3 p-5" aria-busy="true">
              <span role="status" className="sr-only">
                Memuat riwayat…
              </span>
              {[0, 1, 2].map((row) => (
                <Skeleton key={row} className="h-12 w-full" />
              ))}
            </div>
          ) : result.kind === "error" ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-label text-foreground"
            >
              Riwayat atau sesi belum bisa dibuka.
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px] px-4 text-label"
                onClick={() => {
                  setResult({ kind: "loading" });
                  setAttempt((value) => value + 1);
                }}
              >
                Coba lagi
              </Button>
            </div>
          ) : result.page.items.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-label text-foreground">
              Tidak ada sesi yang cocok.
              {(q || status) && (
                <Link
                  to={to}
                  search={{ cakupan: "staf" }}
                  className="inline-flex min-h-[44px] items-center rounded-lg border border-border px-4 font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  Atur ulang filter
                </Link>
              )}
            </div>
          ) : (
            <table
              aria-label="Daftar sesi Admin & Trainer"
              className="w-full table-fixed border-collapse text-label"
            >
              <thead>
                <tr className="text-left text-caption text-muted-foreground">
                  <th className="border-b border-border px-4 py-3 font-medium sm:px-5">
                    Skenario
                  </th>
                  <th className="hidden w-[20%] border-b border-border px-4 py-3 font-medium sm:table-cell">
                    Pelaksana
                  </th>
                  <th className="hidden w-[20%] border-b border-border px-4 py-3 font-medium lg:table-cell">
                    Peserta
                  </th>
                  <th className="hidden w-[14%] border-b border-border px-4 py-3 font-medium md:table-cell">
                    Tanggal
                  </th>
                  <th className="w-28 border-b border-border px-4 py-3 text-right font-medium sm:w-36">
                    Skor
                  </th>
                </tr>
              </thead>
              <tbody className="[&>tr:not(:last-child)>td]:border-b [&>tr>td]:border-border">
                {result.page.items.map((item, index) => {
                  const actor = item.actor_name || "Nama tidak tersedia";
                  const date = formatDate(item.occurred_at);
                  return (
                    <tr
                      key={item.id}
                      style={rowMotion(index)}
                      className="motion-row align-top hover:bg-muted/60"
                    >
                      <td className="px-4 py-1.5 sm:px-5">
                        <Link
                          to={to}
                          search={link("sesi", item.id)}
                          className="inline-flex min-h-[44px] max-w-full items-center rounded-sm font-semibold text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          <span className="line-clamp-2 break-words">
                            {item.scenario_title}
                          </span>
                        </Link>
                        {/* Di ponsel kolom lain disembunyikan; isinya pindah ke sini. */}
                        <span className="-mt-1 block pb-1.5 text-caption text-muted-foreground sm:hidden">
                          {actor} · {roleLabel(item.actor_role)}
                          {item.subject_name &&
                            ` · ${item.subject_name}`} · {date}
                        </span>
                        {item.subject_name && (
                          <span className="-mt-1 hidden pb-1.5 text-caption text-muted-foreground sm:block lg:hidden">
                            Peserta {item.subject_name}
                          </span>
                        )}
                      </td>
                      <td className="hidden px-4 py-3 sm:table-cell">
                        <span className="block truncate text-foreground">
                          {actor}
                        </span>
                        <span className="block text-caption text-muted-foreground">
                          {roleLabel(item.actor_role)}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 text-fg2 lg:table-cell">
                        <span className="block truncate">
                          {item.subject_name || "—"}
                        </span>
                      </td>
                      <td className="hidden px-4 py-3 whitespace-nowrap text-muted-foreground md:table-cell">
                        {date}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {item.score !== null ? (
                          <span className="font-mono text-[15px] font-bold tabular-nums text-foreground">
                            {item.score}
                          </span>
                        ) : (
                          <span
                            className={
                              item.review_status === "failed"
                                ? "text-caption font-medium text-destructive-text"
                                : "text-caption text-muted-foreground"
                            }
                          >
                            {statuses[
                              item.review_status as keyof typeof statuses
                            ] ?? "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {result.kind === "list" && result.page.total > result.page.pageSize && (
          <Pagination
            page={result.page.page}
            pageSize={result.page.pageSize}
            total={result.page.total}
            onPageChange={(next) =>
              void navigate({ to, search: link("halaman", String(next)) })
            }
          />
        )}
      </section>
    </div>
  );
}
