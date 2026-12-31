import { RefreshCw, RotateCcw } from "lucide-react";
import { Button } from "../../../components/ui/button";
import type { CallRecord } from "../types";
import type { TelefunAnalysisState } from "../utils/reviewDisplay";
import { TelefunAnalysisWait } from "./TelefunAnalysisWait";
import type { ReviewRunState } from "./reviewRunLifecycle";

const sectionTitle =
  "font-display text-h3 leading-7 font-bold tracking-tight text-foreground";
const bodyText = "max-w-[60ch] text-[15px] leading-6 text-fg2";

interface TelefunReviewStatusProps {
  record: CallRecord;
  state: Exclude<TelefunAnalysisState, "scored">;
  reviewRun: ReviewRunState;
  /** Tombol analisis; tidak tampil bila kosong (Telaah hanya-baca). */
  onAnalyze?: () => void;
  onCheckStatus: () => void;
}

/**
 * Panel kanan Telaah sebelum skor ada. Mengikuti `scoringStatus` dari antrean
 * penilaian apa adanya: tanpa persen palsu dan tanpa tombol yang tidak bisa
 * benar-benar dijalankan.
 */
export function TelefunReviewStatus({
  record,
  state,
  reviewRun,
  onAnalyze,
  onCheckStatus,
}: TelefunReviewStatusProps) {
  const canAnalyze = Boolean(record.agentRecordingPath);
  const analyzing =
    reviewRun.status === "requesting" || reviewRun.status === "confirming";
  const checking = reviewRun.status === "refreshing";
  // Alasan dari server yang tidak terselesaikan dengan analisis ulang.
  const failureReason =
    reviewRun.status === "failed" ? reviewRun.reason : null;

  if (reviewRun.status === "unknown" || reviewRun.status === "rechecking") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>Status telaah belum bisa diperiksa</h3>
        <p className={bodyText}>
          Koneksi ke server terputus. Telaah mungkin masih berjalan atau sudah
          selesai di server. Rekaman tetap tersimpan.
        </p>
        <CheckButton
          checking={reviewRun.status === "rechecking"}
          onClick={onCheckStatus}
        />
      </div>
    );
  }

  if (analyzing || state === "processing" || state === "pending") {
    return (
      <div
        role="status"
        aria-busy="true"
        className="flex flex-col items-start gap-3"
      >
        <h3 className={sectionTitle}>
          {state === "pending" && !analyzing
            ? "Menunggu telaah"
            : "Sedang ditelaah"}
        </h3>
        {analyzing ? (
          <TelefunAnalysisWait startedAt={reviewRun.run.startedAt} />
        ) : (
          <p className={bodyText}>
            AI mendengarkan rekaman suara Anda. Biasanya selesai dalam 1–2
            menit. Anda boleh meninggalkan halaman; hasilnya muncul di halaman
            awal Telefun.
          </p>
        )}
        {!analyzing && (
          <CheckButton checking={checking} onClick={onCheckStatus} />
        )}
      </div>
    );
  }

  if (state === "failed" && failureReason) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>Telaah belum berhasil</h3>
        <p className={bodyText}>
          {failureReason} Lakukan panggilan baru untuk mendapat telaah.
        </p>
      </div>
    );
  }

  if (!onAnalyze && (state === "failed" || state === "not_analyzed")) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>
          {state === "failed" ? "Telaah belum berhasil" : "Belum ditelaah"}
        </h3>
        <p className={bodyText}>
          Belum ada hasil telaah untuk panggilan ini. Rekaman dan transkrip
          tetap bisa diputar dan diunduh.
        </p>
      </div>
    );
  }

  if (state === "failed") {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>Telaah belum berhasil</h3>
        <p className={bodyText}>
          Rekaman tetap tersimpan, jadi telaah bisa dijalankan ulang tanpa
          mengulang panggilan.
          {record.scoringRetryable &&
            " Sistem juga akan mencoba lagi otomatis."}
        </p>
        {canAnalyze ? (
          <Button
            type="button"
            onClick={onAnalyze}
            className="min-h-[44px] gap-2 px-4 text-label font-semibold"
          >
            <RotateCcw data-icon="inline-start" />
            Telaah ulang
          </Button>
        ) : (
          <p className="text-label text-muted-foreground">
            Rekaman suara agen tidak tersedia, jadi telaah tidak bisa diulang.
          </p>
        )}
      </div>
    );
  }

  if (state === "incomplete") {
    return (
      <div className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>Hasil telaah belum lengkap</h3>
        <p className={bodyText}>
          Telaah tercatat selesai, tetapi skornya belum tersedia. Periksa
          status beberapa saat lagi.
        </p>
        <CheckButton checking={checking} onClick={onCheckStatus} />
      </div>
    );
  }

  if (state === "no_recording") {
    return (
      <div className="flex flex-col items-start gap-3">
        <h3 className={sectionTitle}>Rekaman tidak tersimpan</h3>
        <p className={bodyText}>
          Rekaman panggilan ini tidak tersimpan, jadi panggilan tidak bisa ditelaah.
          Panggilan tetap tercatat di riwayat Anda.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <h3 className={sectionTitle}>Belum ditelaah</h3>
      {canAnalyze ? (
        <>
          <p className={bodyText}>
            Jalankan telaah AI untuk menilai kecepatan bicara, intonasi,
            artikulasi, filler, nada, dan penggunaan hold.
          </p>
          <Button
            type="button"
            onClick={onAnalyze}
            className="min-h-[44px] px-4 text-label font-semibold"
          >
            Mulai telaah
          </Button>
        </>
      ) : (
        <p className={bodyText}>
          Rekaman suara agen belum tersedia untuk panggilan ini, jadi telaah
          belum bisa dijalankan.
        </p>
      )}
    </div>
  );
}

export function CheckButton({
  checking,
  onClick,
}: {
  checking: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={checking}
      className="min-h-[44px] gap-2 px-3 text-label"
    >
      <RefreshCw data-icon="inline-start" />
      {checking ? "Memeriksa…" : "Periksa status"}
    </Button>
  );
}
