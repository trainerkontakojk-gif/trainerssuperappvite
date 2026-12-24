export type WebRtcRecoveryCause =
  | "network_lost"
  | "tab_crash"
  | "device_unplugged"
  | "wifi_mobile_switch"
  | "provider_error";

export interface WebRtcRecoveryPlan {
  outcome: "network_lost" | "failed";
  requiresNewSessionBoundary: boolean;
  newAttemptId: string;
  newSessionBoundaryId: string;
  discontinuityId: string;
  previousSessionId: string;
  previousAttemptId?: string;
  reason: WebRtcRecoveryCause;
  createdAtMs: number;
}

export function classifyWebRtcRecoveryCause(
  cause: WebRtcRecoveryCause,
): WebRtcRecoveryPlan["outcome"] {
  return cause === "provider_error" ? "failed" : "network_lost";
}
