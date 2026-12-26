import type { MonitoringReviewStatus } from "@trainers/types";

export const REVIEW_STATE_LABELS: Record<MonitoringReviewStatus, string> = {
  completed: "Ditelaah",
  pending: "Sedang ditelaah",
  processing: "Sedang ditelaah",
  failed: "Gagal ditelaah",
  not_started: "Belum ditelaah",
};
