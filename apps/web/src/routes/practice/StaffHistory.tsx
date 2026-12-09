import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { can, normalizeRole } from "@trainers/types";
import type { InferResponseType } from "hono/client";
import { unwrapResponse } from "../../lib/api";
import { practiceHistoryClient } from "../../lib/api/rpc-client";
import { useAuthStore } from "../../store/authStore";
import {
  SessionReview,
  type SessionReviewData,
} from "../monitoring/components/SessionReview";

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
  if (!can(role, "practice.history.staff.read")) return children;
  const search = new URLSearchParams(searchString);
  const to = `/${module}/history` as const;
  const shared = search.get("cakupan") === "staf";
  return (
    <>
      <nav
        aria-label="Cakupan riwayat"
        className="mx-auto flex max-w-6xl gap-4 px-5 pt-4 text-sm"
      >
        <Link
          to={to}
          search={{}}
          aria-current={!shared ? "page" : undefined}
          className="py-2 aria-[current=page]:font-semibold aria-[current=page]:underline"
        >
          {module === "telefun" ? "Semua panggilan" : "Riwayat saya"}
        </Link>
        <Link
          to={to}
          search={{ cakupan: "staf" }}
          aria-current={shared ? "page" : undefined}
          className="py-2 aria-[current=page]:font-semibold aria-[current=page]:underline"
        >
          Admin &amp; Trainer
        </Link>
      </nav>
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

type Result =
  | { kind: "loading" | "error" }
  | { kind: "detail"; review: SessionReviewData }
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

  useEffect(() => {
    let cancelled = false;
    async function load(): Promise<Result> {
      if (id) {
        return {
          kind: "detail",
          review: await unwrapResponse(
            await list[":id"].$get({ param: { module, id } }),
          ),
        };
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
  }, [id, module, page, q, status]);

  function link(key: string, value?: string) {
    const next = new URLSearchParams(search);
    if (value) next.set(key, value);
    else next.delete(key);
    return Object.fromEntries(next);
  }

  return (
    <section className="mx-auto max-w-6xl space-y-4 px-5 py-6">
      <h1 className="text-page-title font-display">
        {result.kind === "detail"
          ? result.review.header?.scenario_title || "Detail latihan"
          : "Riwayat Admin & Trainer"}
      </h1>
      {id ? (
        <Link className="underline" to={to} search={link("sesi")}>
          Kembali ke riwayat
        </Link>
      ) : (
        <form
          className="flex flex-wrap gap-3"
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
          <input type="hidden" name="cakupan" value="staf" />
          <input
            className="rounded border bg-background px-3"
            aria-label="Cari pelaksana, peserta, atau skenario"
            placeholder="Cari pelaksana, peserta, atau skenario"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={120}
          />
          <select
            className="rounded border bg-background px-3"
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
          <button className="min-h-10 rounded border px-4" type="submit">
            Cari
          </button>
        </form>
      )}
      {result.kind === "loading" && <p role="status">Memuat riwayat…</p>}
      {result.kind === "error" && (
        <p role="alert">Riwayat atau sesi belum bisa dibuka.</p>
      )}
      {result.kind === "detail" && (
        <>
          <p>Hanya baca</p>
          <SessionReview review={result.review} />
        </>
      )}
      {result.kind === "list" && (
        <>
          {result.page.items.length === 0 && <p>Tidak ada sesi yang cocok.</p>}
          <ul className="divide-y rounded border">
            {result.page.items.map((item) => (
              <li key={item.id} className="space-y-1 p-4">
                <Link
                  className="font-semibold underline"
                  to={to}
                  search={link("sesi", item.id)}
                >
                  {item.scenario_title}
                </Link>
                <p>
                  Pelaksana {item.actor_name || item.actor_role} (
                  {item.actor_role})
                </p>
                {item.subject_name && <p>Peserta {item.subject_name}</p>}
                <p>
                  {item.occurred_at &&
                    new Date(item.occurred_at).toLocaleDateString("id-ID", {
                      timeZone: "Asia/Jakarta",
                    })}{" "}
                  · {statuses[item.review_status as keyof typeof statuses]}{" "}
                  {item.score !== null && `· Skor ${item.score}`}
                </p>
              </li>
            ))}
          </ul>
          <nav aria-label="Halaman hasil" className="flex gap-4">
            {result.page.page > 1 && (
              <Link
                to={to}
                search={link("halaman", String(result.page.page - 1))}
              >
                Sebelumnya
              </Link>
            )}
            {result.page.page * result.page.pageSize < result.page.total && (
              <Link
                to={to}
                search={link("halaman", String(result.page.page + 1))}
              >
                Berikutnya
              </Link>
            )}
          </nav>
        </>
      )}
    </section>
  );
}
