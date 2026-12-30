import { useEffect, useReducer, useState } from "react";
import {
  can,
  normalizeRole,
  type KlasikWalkin,
  type KlasikWalkinItem,
  type KlasikWalkinPage,
} from "@trainers/types";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Button } from "@/components/ui/button";
import { apiErrorMessage } from "@/lib/api";
import { klasikApi } from "@/lib/klasik";
import { useAuthStore } from "../../../store/authStore";

const MODE_LABELS = {
  alur: "Walk-in lalu verifikasi",
  "walk-in": "Walk-in saja",
} as const;

const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
const practisedBy = (item: KlasikWalkinItem) =>
  item.participantName ??
  (item.isOwner ? "Anda" : (item.ownerName ?? "Akun yang sudah dihapus"));
const progress = (item: KlasikWalkinItem) =>
  item.mode === "walk-in"
    ? MODE_LABELS["walk-in"]
    : item.status === "verified"
      ? "Sudah diverifikasi"
      : "Belum diverifikasi";

/** `next` kosong: semuanya sudah tampil. */
type ListState = { items: KlasikWalkinItem[]; next: string | null } & (
  | { status: "loading" }
  | { status: "ready" }
  | { status: "failed"; message: string }
);
type ListEvent =
  | { type: "load" }
  | { type: "loaded"; page: KlasikWalkinPage }
  | { type: "failed"; message: string };

function listReducer({ items, next }: ListState, event: ListEvent): ListState {
  switch (event.type) {
    case "load":
      return { items, next, status: "loading" };
    case "loaded":
      return {
        items: [...items, ...event.page.items],
        next: event.page.next,
        status: "ready",
      };
    case "failed":
      return { items, next, status: "failed", message: event.message };
  }
}

export function WalkinList({ onOpen }: { onOpen: (id: string) => void }) {
  const [state, dispatch] = useReducer(listReducer, {
    items: [],
    next: null,
    status: "loading",
  });
  const { items, next, status } = state;
  useEffect(() => {
    if (status !== "loading") return;
    let current = true;
    klasikApi.walkins(next ?? undefined).then(
      (page) => current && dispatch({ type: "loaded", page }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "failed",
          message: apiErrorMessage(error, "Data Walk-in belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [status, next]);

  return (
    <section aria-label="Walk-in" className="grid gap-2">
      <h3 className="font-semibold">Walk-in</h3>
      {status === "ready" && items.length === 0 && (
        <p>Belum ada data Walk-in.</p>
      )}
      {items.length > 0 && (
        <ul className="divide-y">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0 basis-full wrap-anywhere text-body sm:flex-1">
                <h4 className="font-semibold">{item.debtorName}</h4>
                <p>
                  {practisedBy(item)} · {progress(item)}
                </p>
                <time className="text-fg2" dateTime={item.createdAt}>
                  {formatTime(item.createdAt)}
                </time>
              </div>
              <Button
                variant="outline"
                className="min-h-[44px]"
                aria-label={`Lihat data ${item.debtorName}`}
                onClick={() => onOpen(item.id)}
              >
                Lihat data
              </Button>
            </li>
          ))}
        </ul>
      )}
      {status === "loading" && <p role="status">Memuat data Walk-in…</p>}
      {status === "failed" && <p role="alert">{state.message}</p>}
      {(status === "failed" || (status === "ready" && next)) && (
        <Button
          variant="outline"
          className="min-h-[44px] justify-self-start"
          onClick={() => dispatch({ type: "load" })}
        >
          {status === "failed" ? "Coba lagi" : "Tampilkan yang lebih lama"}
        </Button>
      )}
    </section>
  );
}

type RecordState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "ready"; walkin: KlasikWalkin; error?: string }
  | { status: "confirming"; walkin: KlasikWalkin }
  | { status: "deleting"; walkin: KlasikWalkin };
type RecordEvent =
  | { type: "loaded"; walkin: KlasikWalkin }
  | { type: "load-failed"; message: string }
  | { type: "ask-delete" }
  | { type: "cancel-delete" }
  | { type: "delete" }
  | { type: "delete-failed"; message: string };

function recordReducer(state: RecordState, event: RecordEvent): RecordState {
  switch (event.type) {
    case "loaded":
      return { status: "ready", walkin: event.walkin };
    case "load-failed":
      return { status: "failed", message: event.message };
    case "ask-delete":
      return state.status === "ready"
        ? { status: "confirming", walkin: state.walkin }
        : state;
    case "cancel-delete":
      return state.status === "confirming"
        ? { status: "ready", walkin: state.walkin }
        : state;
    case "delete":
      return state.status === "confirming"
        ? { status: "deleting", walkin: state.walkin }
        : state;
    case "delete-failed":
      return state.status === "deleting"
        ? { status: "ready", walkin: state.walkin, error: event.message }
        : state;
  }
}

/** Isian, foto, dan hasil verifikasi satu Walk-in, untuk dibahas bersama. */
export function WalkinRecord({
  id,
  back,
  onVerify,
}: {
  id: string;
  back: () => void;
  onVerify: () => void;
}) {
  const [state, dispatch] = useReducer(recordReducer, { status: "loading" });
  useEffect(() => {
    let current = true;
    klasikApi.walkin(id).then(
      (walkin) => current && dispatch({ type: "loaded", walkin }),
      (error: unknown) =>
        current &&
        dispatch({
          type: "load-failed",
          message: apiErrorMessage(error, "Data Walk-in belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [id]);
  const remove = async () => {
    dispatch({ type: "delete" });
    try {
      await klasikApi.deleteWalkin(id);
      back();
    } catch (error) {
      dispatch({
        type: "delete-failed",
        message: apiErrorMessage(error, "Data belum terhapus. Coba lagi."),
      });
    }
  };
  const canDelete = can(
    normalizeRole(useAuthStore((s) => s.profile?.role)),
    "klasik.settings.manage",
  );

  return (
    <section aria-label="Data Walk-in" className="grid gap-3 text-body">
      <Button className="justify-self-start" variant="outline" onClick={back}>
        Kembali ke riwayat
      </Button>
      {state.status === "loading" && <p role="status">Memuat data…</p>}
      {state.status === "failed" && <p role="alert">{state.message}</p>}
      {"walkin" in state && (
        <>
          <WalkinDetails walkin={state.walkin} />
          {state.status === "ready" && state.error && (
            <p role="alert" className="text-destructive">
              {state.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {state.walkin.isOwner &&
              state.walkin.mode === "alur" &&
              state.walkin.status === "registered" && (
                <Button className="min-h-[44px]" onClick={onVerify}>
                  Lanjutkan ke verifikasi
                </Button>
              )}
            {canDelete && (
              <Button
                variant="outline"
                className="min-h-[44px] text-destructive"
                onClick={() => dispatch({ type: "ask-delete" })}
              >
                Hapus data dan foto
              </Button>
            )}
          </div>
          <ConfirmDialog
            open={state.status === "confirming" || state.status === "deleting"}
            busy={state.status === "deleting"}
            title="Hapus data walk-in ini?"
            description={`Isian formulir, tiga foto, dan hasil verifikasi atas nama ${state.walkin.debtorName} dihapus permanen dan tidak bisa dikembalikan.`}
            confirmLabel="Hapus"
            onConfirm={() => void remove()}
            onCancel={() => dispatch({ type: "cancel-delete" })}
          />
        </>
      )}
    </section>
  );
}

function WalkinDetails({ walkin }: { walkin: KlasikWalkin }) {
  const { application, verification } = walkin;
  return (
    <>
      <div className="wrap-anywhere">
        <h3 className="font-semibold">
          {MODE_LABELS[walkin.mode]} · {practisedBy(walkin)}
        </h3>
        <p>{walkin.registration}</p>
        <time className="text-fg2" dateTime={walkin.createdAt}>
          {formatTime(walkin.createdAt)}
        </time>
      </div>
      <h4 className="font-semibold">Data yang diinput</h4>
      <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 border-y py-3">
        {application.fields
          .filter(({ label }) => label !== "No. Pendaftaran")
          .map(({ label, value }) => (
            <div key={label} className="contents">
              <dt className="text-fg2">{label.replace(/ Debitur$/, "")}</dt>
              <dd className="wrap-anywhere">{value}</dd>
            </div>
          ))}
      </dl>
      <h4 className="font-semibold">Foto</h4>
      <ul className="grid grid-cols-3 gap-2">
        {application.photos.map((photo) => (
          <li key={photo.label}>
            <WalkinPhoto
              label={photo.label}
              url={photo.kind === "upload" ? photo.url : null}
            />
          </li>
        ))}
      </ul>
      {walkin.mode === "alur" && (
        <>
          <h4 className="font-semibold">Hasil verifikasi</h4>
          {verification ? (
            <div className="grid gap-1 wrap-anywhere">
              <p>
                Keputusan peserta:{" "}
                {verification.decision === "approved" ? "Setuju" : "Tolak"}
              </p>
              {verification.rejections.map(({ reason, note }) => (
                <p key={reason}>
                  {reason}: {note}
                </p>
              ))}
              <p className="text-fg2">
                Dibahas bersama trainer, tanpa nilai otomatis.
              </p>
            </div>
          ) : (
            <p>Belum diverifikasi.</p>
          )}
        </>
      )}
    </>
  );
}

/** Tautan fotonya sementara; bila sudah kedaluwarsa, data perlu dibuka ulang. */
function WalkinPhoto({ label, url }: { label: string; url: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!url || broken)
    return (
      <p className="text-caption text-fg2">
        {label}: foto tidak bisa ditampilkan. Buka ulang data ini.
      </p>
    );
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="grid gap-1 text-caption wrap-anywhere"
    >
      <img
        src={url}
        alt={label}
        onError={() => setBroken(true)}
        className="aspect-[3/2] w-full rounded-md border bg-muted object-contain"
      />
      <span aria-hidden="true">{label}</span>
    </a>
  );
}
