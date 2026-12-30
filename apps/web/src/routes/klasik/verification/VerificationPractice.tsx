import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye } from "lucide-react";
import type { KlasikApplication, KlasikSession } from "@trainers/types";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "../../../lib/api";
import { klasikApi } from "../../../lib/klasik";
import { useAuthStore } from "../../../store/authStore";
import { cardClass, plainButtonClass, titleActionClass } from "./idebkuStyles";
import { IdebkuShell } from "./IdebkuShell";
import { VerificationQueue, type CaseResults } from "./VerificationQueue";
import { VerificationWorkspace } from "./VerificationWorkspace";

const CRUMBS = ["Verifikasi Dokumen", "Layanan Online"];

type QueueState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ended" }
  | {
      status: "ready";
      shared: boolean;
      applications: readonly KlasikApplication[];
    };
type QueueEvent =
  | { type: "load" }
  | { type: "ended" }
  | {
      type: "loaded";
      shared: boolean;
      applications: readonly KlasikApplication[];
    }
  | { type: "failed"; message: string };

function queueReducer(_state: QueueState, event: QueueEvent): QueueState {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "ended":
      return { status: "ended" };
    case "loaded":
      return {
        status: "ready",
        shared: event.shared,
        applications: event.applications,
      };
    case "failed":
      return { status: "failed", message: event.message };
  }
}

/**
 * Server baru menyimpan sesi saat keputusan pertama. Tanpa waktu mulai dari tab
 * ini, keputusan pertama (atau waktu bergabung di latihan bersama) dipakai.
 */
function sessionStart(session: KlasikSession, startedAt: string | null) {
  const saved = session.entries[0]?.reviewedAt ?? session.updatedAt;
  return new Date(Math.min(Date.parse(saved), Date.parse(startedAt ?? saved)));
}

/** Antrean satu paket dan detail permohonannya, dengan tampilan iDebKu. */
export function VerificationPractice({
  packageId,
  sessionId,
  applicationId,
  walkinId,
  participantName,
  startedAt,
}: {
  packageId: string;
  sessionId: string | undefined;
  applicationId: string | undefined;
  /** Permohonan Walk-in dari latihan yang sama, bila ada. */
  walkinId: string | undefined;
  participantName: string | null;
  /** Kosong untuk latihan yang dibuka lagi. */
  startedAt: string | null;
}) {
  const navigate = useNavigate();
  const [queue, dispatch] = useReducer(queueReducer, { status: "loading" });
  const [attemptNumber, setAttemptNumber] = useState(0);
  const [initialSession] = useState(sessionId);
  const [id] = useState(() => sessionId ?? crypto.randomUUID());
  const accountName = useAuthStore((state) => state.profile?.full_name);
  const [name, setName] = useState(participantName);
  const [started, setStarted] = useState(() =>
    startedAt ? new Date(startedAt) : new Date(),
  );
  const [results, setResults] = useState<CaseResults>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const applications = queue.status === "ready" ? queue.applications : [];
  const active = applications.find(({ id }) => id === applicationId);

  useEffect(() => {
    let current = true;
    async function load() {
      try {
        const [loaded, session] = await Promise.all([
          klasikApi.applications(packageId),
          initialSession ? klasikApi.session(initialSession) : null,
        ]);
        if (!current) return;
        if (session?.roomStatus === "ended") {
          dispatch({ type: "ended" });
          return;
        }
        if (session) {
          if (
            session.packageId !== packageId ||
            loaded.length !== session.queue.length ||
            loaded.some(
              (item, index) =>
                item.id !== session.queue[index]?.id ||
                item.version !== session.queue[index]?.version,
            )
          ) {
            dispatch({
              type: "failed",
              message:
                "Isi paket sudah berubah. Mulai latihan baru dari halaman KLASIK.",
            });
            return;
          }
          setName(session.participantName);
          setStarted(sessionStart(session, startedAt));
          setResults(
            Object.fromEntries(
              session.entries.map(
                ({ caseId, reviewedAt: _reviewedAt, ...entry }) => [
                  caseId,
                  {
                    attempt: { ...entry, status: "submitted" as const },
                  },
                ],
              ),
            ),
          );
        }
        dispatch({
          type: "loaded",
          shared: session?.roomStatus === "active",
          applications: loaded,
        });
      } catch (error) {
        if (current)
          dispatch({
            type: "failed",
            message: apiErrorMessage(error, "Antrean belum bisa dimuat."),
          });
      }
    }
    void load();
    return () => {
      current = false;
    };
  }, [packageId, attemptNumber, initialSession, startedAt]);

  const shared = queue.status === "ready" && queue.shared;
  useEffect(() => {
    if (!shared || !initialSession) return;
    const key = initialSession;
    let current = true;
    let timer = window.setTimeout(check, 5000);
    async function check() {
      try {
        const status = await klasikApi.roomStatus(key);
        if (!current) return;
        if (status === "ended") dispatch({ type: "ended" });
        else timer = window.setTimeout(check, 5000);
      } catch (error) {
        if (current)
          dispatch({
            type: "failed",
            message: apiErrorMessage(
              error,
              "Status sesi belum bisa diperiksa. Muat ulang sebelum melanjutkan.",
            ),
          });
      }
    }
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [shared, initialSession]);

  // Pindah antara daftar dan detail: mulai dari judulnya, bukan dari posisi
  // gulir layar sebelumnya.
  useEffect(() => headingRef.current?.focus(), [active?.id, queue.status]);

  const here = {
    tahap: "verifikasi",
    paket: packageId,
    ...(walkinId ? { walkin: walkinId, layanan: "online" as const } : {}),
  } as const;
  const session = sessionId ? { sesi: sessionId } : {};
  const open = (permohonan?: string) =>
    void navigate({
      to: "/klasik",
      search: { ...here, ...session, ...(permohonan ? { permohonan } : {}) },
    });
  const onExit = () => void navigate({ to: "/klasik", search: {} });
  const shell = {
    headingRef,
    participantName: name,
    services: {
      active: "online" as const,
      onOnline: () => open(),
      onWalkin: walkinId
        ? () =>
            void navigate({
              to: "/klasik",
              search: {
                tahap: "verifikasi",
                paket: packageId,
                ...session,
                walkin: walkinId,
              },
            })
        : undefined,
    },
    onExit,
  };

  if (active)
    return (
      <IdebkuShell
        {...shell}
        title="Verifikasi Layanan Online"
        crumbs={[...CRUMBS, "Verifikasi Layanan Online"]}
        action={
          <button
            type="button"
            onClick={() => open()}
            className={cn(
              titleActionClass,
              "bg-(--idebku-back-bg) text-(--idebku-back)",
            )}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Kembali Ke Daftar
          </button>
        }
      >
        <VerificationWorkspace
          key={active.id}
          canDiscuss={!shared}
          item={active}
          onBack={() => open()}
          submitted={results[active.id]?.attempt}
          onSubmitted={async (attempt) => {
            await klasikApi.submit(id, {
              packageId,
              participantName: name,
              caseId: active.id,
              version: active.version,
              decision: attempt.decision,
              dukcapilChecked: attempt.dukcapilChecked,
              rejections:
                attempt.decision === "approved" ? [] : [...attempt.rejections],
            });
            if (!sessionId)
              void navigate({
                to: "/klasik",
                replace: true,
                search: { ...here, sesi: id, permohonan: active.id },
              });

            setResults((current) => ({
              ...current,
              [active.id]: { attempt },
            }));
            setSelectedId(null);
          }}
        />
      </IdebkuShell>
    );

  let content: ReactNode;
  if (queue.status === "ended")
    content = (
      <div className={cn(cardClass, "grid gap-3")}>
        <p role="status">
          Sesi sudah berakhir. Lihat keputusan yang tersimpan di Riwayat
          latihan.
        </p>
        <button className={plainButtonClass} onClick={onExit}>
          Kembali ke KLASIK
        </button>
      </div>
    );
  else if (queue.status === "loading")
    content = (
      <p role="status" className={cn(cardClass, "text-body")}>
        Memuat antrean…
      </p>
    );
  else if (queue.status === "failed")
    content = (
      <div role="alert" className={cn(cardClass, "flex flex-col gap-4")}>
        <p className="text-body">{queue.message}</p>
        <button
          type="button"
          onClick={() => {
            dispatch({ type: "load" });
            setAttemptNumber((count) => count + 1);
          }}
          className={cn(plainButtonClass, "self-start")}
        >
          Coba lagi
        </button>
      </div>
    );
  else
    content = (
      <VerificationQueue
        applications={applications}
        officer={name ?? (accountName || "Anda")}
        startedAt={started}
        results={results}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
    );

  return (
    <IdebkuShell
      {...shell}
      title="Layanan Online"
      crumbs={CRUMBS}
      action={
        <button
          type="button"
          disabled={queue.status !== "ready" || !selectedId}
          onClick={() => selectedId && open(selectedId)}
          className={cn(
            titleActionClass,
            "bg-(--idebku-process-bg) text-(--idebku-process)",
          )}
        >
          <Eye aria-hidden="true" className="size-4" />
          Proses
        </button>
      }
    >
      {content}
    </IdebkuShell>
  );
}
