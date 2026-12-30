import { Comparison } from "./KlasikComparison";
import { WalkinList, WalkinRecord } from "./WalkinHistory";
import { useEffect, useReducer, useState } from "react";
import type { KlasikReportRow, KlasikHistoryItem } from "@trainers/types";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { writeFlatExcel } from "@/lib/excel-utils";
import { klasikApi } from "@/lib/klasik";
import { apiErrorMessage } from "@/lib/api";

type HistoryState =
  | { status: "loading" }
  | { status: "compare"; pair: [KlasikHistoryItem, KlasikHistoryItem] }
  | { status: "report"; item: KlasikHistoryItem }
  | { status: "walkin"; id: string }
  | { status: "ready"; items: KlasikHistoryItem[] }
  | { status: "failed"; message: string };
export function KlasikHistory({
  onOpen,
  onVerifyWalkin,
  onClose,
}: {
  onOpen: (item: KlasikHistoryItem) => void;
  onVerifyWalkin: (id: string) => void;
  onClose: () => void;
}) {
  const [selection, select] = useState<KlasikHistoryItem[]>([]);
  const [state, dispatch] = useReducer(
    (_: HistoryState, next: HistoryState) => next,
    { status: "loading" },
  );
  useEffect(() => {
    if (state.status !== "loading") return;
    let current = true;
    klasikApi.history().then(
      (items) => {
        if (current) {
          select([]);
          dispatch({ status: "ready", items });
        }
      },
      (error: unknown) =>
        current &&
        dispatch({
          status: "failed",
          message: apiErrorMessage(error, "Riwayat belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [state.status]);
  const comparable =
    state.status === "ready"
      ? state.items.filter(
          (item) =>
            item.roomStatus !== "active" &&
            item.completed === item.total &&
            state.items.some(
              (other) =>
                other.id !== item.id &&
                other.packageId === item.packageId &&
                other.roomStatus !== "active" &&
                other.completed === other.total,
            ),
        )
      : [];
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto">
        <DialogTitle>Riwayat latihan</DialogTitle>
        <DialogDescription>
          Data Walk-in, dan 30 latihan verifikasi paket terakhir di akun ini.
          Latihan pribadi tersimpan setelah keputusan pertama. Latihan bersama
          tercatat sejak Anda bergabung.
        </DialogDescription>
        {state.status === "walkin" && (
          <WalkinRecord
            id={state.id}
            back={() => dispatch({ status: "loading" })}
            onVerify={() => onVerifyWalkin(state.id)}
          />
        )}
        {state.status === "compare" && (
          <Comparison
            pair={state.pair}
            back={() => dispatch({ status: "loading" })}
          />
        )}
        {state.status === "report" && (
          <SessionReport
            item={state.item}
            back={() => dispatch({ status: "loading" })}
          />
        )}
        {state.status === "loading" && <p role="status">Memuat riwayat…</p>}
        {state.status === "failed" && (
          <div role="alert">
            {state.message}
            <Button onClick={() => dispatch({ status: "loading" })}>
              Coba lagi
            </Button>
          </div>
        )}
        {state.status === "ready" && (
          <>
            <WalkinList onOpen={(id) => dispatch({ status: "walkin", id })} />
            <h3 className="border-t pt-4 font-semibold">Verifikasi paket</h3>
          </>
        )}
        {state.status === "ready" &&
          (state.items.length === 0 ? (
            <p>Belum ada keputusan yang tersimpan.</p>
          ) : (
            <>
              {comparable.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-body">
                    Pilih dua latihan selesai dari paket yang sama.
                  </p>
                  <Button
                    disabled={selection.length !== 2}
                    onClick={() =>
                      dispatch({
                        status: "compare",
                        pair: [selection[0], selection[1]],
                      })
                    }
                  >
                    Bandingkan
                  </Button>
                </div>
              )}
              <ul className="divide-y">
                {state.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-4"
                  >
                    <div className="min-w-0 basis-full wrap-anywhere sm:flex-1">
                      <h4 className="font-semibold">{item.title}</h4>
                      <p className="text-body">
                        {item.participantName ?? "Anda"} · {item.completed} dari{" "}
                        {item.total} kasus
                      </p>
                      <time
                        className="text-body text-fg2"
                        dateTime={item.updatedAt}
                      >
                        {new Date(item.updatedAt).toLocaleString("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </time>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {comparable.includes(item) && (
                        <label className="flex min-h-[44px] items-center gap-2 text-body">
                          <input
                            type="checkbox"
                            className="size-4"
                            checked={selection.includes(item)}
                            disabled={
                              !selection.includes(item) &&
                              (selection.length === 2 ||
                                (!!selection[0] &&
                                  selection[0].packageId !== item.packageId))
                            }
                            onChange={(event) =>
                              select(
                                event.target.checked
                                  ? [...selection, item]
                                  : selection.filter(
                                      (row) => row.id !== item.id,
                                    ),
                              )
                            }
                          />
                          Pilih
                          <span className="sr-only">
                            {item.participantName ?? "Anda"} {item.updatedAt}
                          </span>
                        </label>
                      )}
                      {item.roomStatus !== "active" && (
                        <Button
                          variant="ghost"
                          onClick={() => dispatch({ status: "report", item })}
                        >
                          Rekap
                        </Button>
                      )}
                      {item.roomStatus === "ended" ? (
                        <span>Sesi berakhir</span>
                      ) : (
                        <Button variant="outline" onClick={() => onOpen(item)}>
                          {item.roomStatus === "active"
                            ? "Masuk sesi"
                            : item.completed === item.total
                              ? "Tinjau"
                              : "Lanjutkan"}
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ))}
      </DialogContent>
    </Dialog>
  );
}

type ReportState =
  | { status: "loading" }
  | { status: "ready"; rows: KlasikReportRow[] }
  | { status: "failed"; message: string };

function SessionReport({
  item,
  back,
}: {
  item: KlasikHistoryItem;
  back: () => void;
}) {
  const [state, dispatch] = useReducer(
    (_: ReportState, next: ReportState) => next,
    { status: "loading" },
  );
  useEffect(() => {
    let current = true;
    klasikApi.report(item.id).then(
      (rows) => current && dispatch({ status: "ready", rows }),
      (error: unknown) =>
        current &&
        dispatch({
          status: "failed",
          message: apiErrorMessage(error, "Rekap belum bisa dimuat."),
        }),
    );
    return () => {
      current = false;
    };
  }, [item.id]);
  return (
    <section className="grid gap-3 wrap-anywhere" aria-label="Rekap latihan">
      <Button className="justify-self-start" variant="outline" onClick={back}>
        Kembali ke riwayat
      </Button>
      <h3 className="font-semibold">
        {item.title} · {item.participantName ?? "Anda"}
      </h3>
      {state.status === "loading" && <p role="status">Memuat rekap…</p>}
      {state.status === "failed" && <p role="alert">{state.message}</p>}
      {state.status === "ready" && (
        <>
          <p>
            {state.rows.filter((row) => row.passed).length} dari{" "}
            {state.rows.length} keputusan memenuhi seluruh kriteria.
          </p>
          <ExportReport item={item} rows={state.rows} />
          {state.rows.map((row, index) => (
            <details key={row.caseId} className="border-t pt-3">
              <summary className="cursor-pointer py-2">
                {index + 1}. {row.title} ·{" "}
                <strong>{row.passed ? "Tepat" : "Belum tepat"}</strong>
              </summary>
              <div className="grid gap-2 text-body">
                <p>
                  Keputusan peserta:{" "}
                  {row.decision === "approved" ? "Setuju" : "Tolak"}
                </p>
                {row.rejections.map((entry) => (
                  <p key={entry.reason}>
                    {entry.reason}: {entry.note}
                  </p>
                ))}
                <ul className="grid gap-1">
                  {row.points.map((point) => (
                    <li key={point.text}>
                      {point.ok ? "Sesuai" : "Perlu ditinjau"} · {point.text}
                    </li>
                  ))}
                </ul>
                <p>{row.explanation}</p>
              </div>
            </details>
          ))}
        </>
      )}
    </section>
  );
}

type ExportStatus = "idle" | "writing" | "failed";
function ExportReport({
  item,
  rows,
}: {
  item: KlasikHistoryItem;
  rows: KlasikReportRow[];
}) {
  const [status, dispatch] = useReducer(
    (_: ExportStatus, next: ExportStatus) => next,
    "idle",
  );
  async function download() {
    dispatch("writing");
    try {
      await writeFlatExcel(
        "KLASIK",
        rows.map((row, index) => ({
          No: index + 1,
          Paket: item.title,
          Peserta: item.participantName ?? "Diri sendiri",
          Kasus: row.title,
          "Waktu keputusan (WIB)": new Date(row.reviewedAt).toLocaleString(
            "id-ID",
            { timeZone: "Asia/Jakarta" },
          ),
          Keputusan: row.decision === "approved" ? "Setuju" : "Tolak",
          Alasan: row.rejections.map((r) => r.reason).join("\n"),
          Keterangan: row.rejections.map((r) => r.note).join("\n"),
          Hasil: row.passed ? "Tepat" : "Belum tepat",
          "Perlu ditinjau": row.points
            .filter((p) => !p.ok)
            .map((p) => p.text)
            .join("\n"),
        })),
        `KLASIK-${item.id}.xlsx`,
      );
      dispatch("idle");
    } catch {
      dispatch("failed");
    }
  }
  return (
    <div>
      <Button disabled={status === "writing"} onClick={download}>
        {status === "writing" ? "Menyiapkan Excel…" : "Unduh Excel"}
      </Button>
      {status === "failed" && (
        <p role="alert">Excel belum bisa diunduh. Coba lagi.</p>
      )}
    </div>
  );
}
