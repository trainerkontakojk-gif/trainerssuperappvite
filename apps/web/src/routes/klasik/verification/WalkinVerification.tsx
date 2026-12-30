import { useEffect, useReducer, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Eye } from "lucide-react";
import type { KlasikWalkin, KlasikWalkinVerification } from "@trainers/types";
import { cn } from "@/lib/utils";
import { apiErrorMessage } from "../../../lib/api";
import { klasikApi } from "../../../lib/klasik";
import { cardClass, plainButtonClass, titleActionClass } from "./idebkuStyles";
import { IdebkuShell } from "./IdebkuShell";
import { VerificationQueue, type CaseResults } from "./VerificationQueue";
import { VerificationWorkspace } from "./VerificationWorkspace";

const CRUMBS = ["Verifikasi Dokumen", "Layanan Walk In"];

type WalkinState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; walkin: KlasikWalkin };
type WalkinEvent =
  | { type: "load" }
  | { type: "loaded"; walkin: KlasikWalkin }
  | { type: "failed"; message: string }
  | { type: "verified"; verification: KlasikWalkinVerification };

function reducer(state: WalkinState, event: WalkinEvent): WalkinState {
  switch (event.type) {
    case "load":
      return { status: "loading" };
    case "loaded":
      return { status: "ready", walkin: event.walkin };
    case "failed":
      return { status: "failed", message: event.message };
    case "verified":
      return state.status === "ready"
        ? {
            status: "ready",
            walkin: {
              ...state.walkin,
              status: "verified",
              verification: event.verification,
            },
          }
        : state;
  }
}

function resultsOf({ id, verification }: KlasikWalkin): CaseResults {
  if (!verification) return {};
  const { reviewedAt: _reviewedAt, ...decision } = verification;
  return {
    [id]: {
      attempt: { ...decision, status: "submitted" },
    },
  };
}

/** Antrean "Layanan Walk In" berisi satu permohonan yang baru didaftarkan. */
export function WalkinVerification({
  walkinId,
  packageId,
  sessionId,
  opened,
}: {
  walkinId: string;
  /** Paket untuk antrean "Layanan Online"; kosong bila belum ada. */
  packageId: string | undefined;
  sessionId: string | undefined;
  /** Permohonannya sedang dibuka, bukan daftarnya. */
  opened: boolean;
}) {
  const navigate = useNavigate();
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const [attemptNumber, setAttemptNumber] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let current = true;
    klasikApi.walkin(walkinId).then(
      (walkin) => current && dispatch({ type: "loaded", walkin }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "failed",
          message: apiErrorMessage(error, "Permohonan belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [walkinId, attemptNumber]);
  useEffect(() => headingRef.current?.focus(), [opened, state.status]);

  const search = {
    tahap: "verifikasi",
    walkin: walkinId,
    ...(packageId ? { paket: packageId } : {}),
    ...(sessionId ? { sesi: sessionId } : {}),
  } as const;
  const open = (permohonan?: string) =>
    void navigate({
      to: "/klasik",
      search: { ...search, ...(permohonan ? { permohonan } : {}) },
    });
  const walkin = state.status === "ready" ? state.walkin : null;
  const shell = {
    headingRef,
    participantName: walkin?.participantName ?? null,
    services: {
      active: "walk-in" as const,
      onOnline: packageId
        ? () =>
            void navigate({
              to: "/klasik",
              search: { ...search, layanan: "online" },
            })
        : undefined,
      onWalkin: () => open(),
    },
    onExit: () => void navigate({ to: "/klasik", search: {} }),
  };

  if (walkin && opened)
    return (
      <IdebkuShell
        {...shell}
        title="Verifikasi Layanan Walk In"
        crumbs={[...CRUMBS, "Verifikasi Layanan Walk In"]}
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
          canDiscuss={false}
          item={walkin.application}
          onBack={() => open()}
          submitted={resultsOf(walkin)[walkin.id]?.attempt}
          onSubmitted={async (attempt) => {
            const verification = await klasikApi.verifyWalkin(walkin.id, {
              decision: attempt.decision,
              dukcapilChecked: attempt.dukcapilChecked,
              rejections:
                attempt.decision === "approved" ? [] : [...attempt.rejections],
            });
            dispatch({ type: "verified", verification });
            setSelectedId(null);
          }}
        />
      </IdebkuShell>
    );

  let content: ReactNode;
  if (walkin)
    content = (
      <VerificationQueue
        applications={[walkin.application]}
        officer={walkin.participantName ?? walkin.ownerName ?? "Anda"}
        startedAt={new Date(walkin.createdAt)}
        results={resultsOf(walkin)}
        selectedId={selectedId}
        onSelect={setSelectedId}
      />
    );
  else if (state.status === "failed")
    content = (
      <div role="alert" className={cn(cardClass, "flex flex-col gap-4")}>
        <p className="text-body">{state.message}</p>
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
      <p role="status" className={cn(cardClass, "text-body")}>
        Memuat antrean…
      </p>
    );

  return (
    <IdebkuShell
      {...shell}
      title="Layanan Walk In"
      crumbs={CRUMBS}
      action={
        <button
          type="button"
          disabled={!selectedId}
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
