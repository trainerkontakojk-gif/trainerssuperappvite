// Runs in the fast Node suite; no rendered React surface is required.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  canOverwriteTelefunLocalHistory,
  parseTelefunLocalHistory,
} from "../routes/telefun/telefunLocalHistory";
import { upsertTelefunSessionRecord } from "../routes/telefun/telefunApi";
import {
  getTelefunScoringStatusLabel,
  isTelefunRecordScored,
  type CallRecord,
} from "../routes/telefun/types";

const __dirname = dirname(fileURLToPath(import.meta.url));
const readTelefunSource = (path: string) =>
  readFileSync(join(__dirname, "../routes/telefun", path), "utf8");
const landingSource = readTelefunSource("index.tsx");
const historyHookSource = readTelefunSource("hooks/useTelefunHistory.ts");
const historyPageSource = readTelefunSource("history.tsx");
const reviewStageSource = readTelefunSource(
  "components/TelefunReviewStage.tsx",
);

const localRecord: CallRecord = {
  id: "local-1",
  date: "2026-07-13T10:00:00.000Z",
  url: "blob:local",
  consumerName: "Konsumen Lokal",
  scenarioTitle: "Skenario Lokal",
  duration: 30,
};

describe("Telefun local history parsing", () => {
  it("warns once and marks invalid JSON as corrupt", () => {
    const warn = vi.fn();

    expect(parseTelefunLocalHistory("{broken", warn)).toEqual({
      records: [],
      isCorrupt: true,
    });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]?.join(" ")).not.toContain("broken");
  });

  it("warns once and marks non-array JSON as corrupt", () => {
    const warn = vi.fn();

    expect(
      parseTelefunLocalHistory(JSON.stringify({ id: "not-an-array" }), warn),
    ).toEqual({ records: [], isCorrupt: true });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    [[null]],
    [["not-a-record"]],
    [[{ date: "2026-07-13T10:00:00.000Z" }]],
    [[{ id: "missing-date" }]],
  ])("marks arrays containing invalid records as corrupt", (payload) => {
    const warn = vi.fn();

    expect(parseTelefunLocalHistory(JSON.stringify(payload), warn)).toEqual({
      records: [],
      isCorrupt: true,
    });
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("returns a valid local-only array without warning", () => {
    const warn = vi.fn();

    expect(
      parseTelefunLocalHistory(JSON.stringify([localRecord]), warn),
    ).toEqual({ records: [localRecord], isCorrupt: false });
    expect(warn).not.toHaveBeenCalled();
  });

  it("returns an empty array without warning when local storage has no history", () => {
    const warn = vi.fn();

    expect(parseTelefunLocalHistory(null, warn)).toEqual({
      records: [],
      isCorrupt: false,
    });
    expect(warn).not.toHaveBeenCalled();
  });

  it("blocks later automatic writes until the user explicitly clears corrupt history", () => {
    expect(canOverwriteTelefunLocalHistory(true)).toBe(false);
    expect(canOverwriteTelefunLocalHistory(false)).toBe(true);
  });

  // The landing page was split in Oct 2026 (c835851b): history loading moved
  // to hooks/useTelefunHistory, the Riwayat list became its own page, and the
  // Telaah stage replaced the review modal. These checks follow that layout.
  const recordingReadySource = () => {
    const handlerStart = landingSource.indexOf("const handleRecordingReady");
    const handlerEnd = landingSource.indexOf(
      "const [serverMonthCount",
      handlerStart,
    );
    expect(handlerStart).toBeGreaterThanOrEqual(0);
    expect(handlerEnd).toBeGreaterThan(handlerStart);
    return landingSource.slice(handlerStart, handlerEnd);
  };

  it("initializes the corruption guard before awaiting server history", () => {
    const loadStart = historyHookSource.indexOf("const load = useCallback");
    const loadEnd = historyHookSource.indexOf("useEffect(", loadStart);
    const loadSource = historyHookSource.slice(loadStart, loadEnd);

    expect(loadStart).toBeGreaterThanOrEqual(0);
    expect(loadSource.indexOf("parseTelefunLocalHistory")).toBeGreaterThanOrEqual(0);
    expect(loadSource.indexOf("parseTelefunLocalHistory")).toBeLessThan(
      loadSource.indexOf("await getTelefunSessions"),
    );
    expect(
      loadSource.indexOf("localIsCorruptRef.current = isCorrupt"),
    ).toBeLessThan(loadSource.indexOf("await getTelefunSessions"));
  });

  it("navigates to the Telaah stage before starting background scoring", () => {
    const handlerSource = recordingReadySource();

    const navigateIndex = handlerSource.indexOf('tahap: "telaah"');
    const startScoringIndex = handlerSource.indexOf("scoreTelefunSession(");

    expect(navigateIndex).toBeGreaterThanOrEqual(0);
    expect(startScoringIndex).toBeGreaterThan(navigateIndex);
  });

  it("does not fabricate a zero score when client scoring succeeds without a score", () => {
    const handlerSource = recordingReadySource();

    // §1.4.1: a missing score must stay undefined ("—"), never forced to 0.
    // Mirrors the fixed buildCallRecord pattern in sessionFinalizer.ts.
    expect(handlerSource).toContain("score: result.score ?? undefined");
    expect(handlerSource).not.toContain("score: result.score ?? 0");
  });

  it("keeps a failed attempt from opening its Telaah screen late", () => {
    const endCallStart = landingSource.indexOf("const handleEndCall");
    const endCallSource = landingSource.slice(
      endCallStart,
      landingSource.indexOf("const startUsagePolling", endCallStart),
    );
    const handlerSource = recordingReadySource();

    expect(endCallSource).toContain("failedSessionIdsRef.current.add(");
    expect(handlerSource).toContain(
      "!failedSessionIdsRef.current.has(sessionId)",
    );
    expect(
      handlerSource.indexOf("!failedSessionIdsRef.current.has(sessionId)"),
    ).toBeLessThan(handlerSource.indexOf('tahap: "telaah"'));
  });

  it("does not retain the retired WebRTC missing-session branch", () => {
    const handlerSource = recordingReadySource();

    expect(handlerSource).not.toContain("returnToSession(url)");
    expect(handlerSource).not.toContain('telefunTransport === "openai-webrtc"');
  });

  it("captures the usage run and baseline before background scoring can finish", () => {
    const handlerSource = recordingReadySource();
    const scoringIndex = handlerSource.indexOf("scoreTelefunSession(");

    expect(handlerSource).toContain(
      "const usageRunId = sessionRunIdRef.current",
    );
    expect(handlerSource).toContain(
      "const usageBaseline = sessionBaselineRef.current",
    );
    expect(handlerSource.indexOf("const usageRunId")).toBeLessThan(
      scoringIndex,
    );
    expect(handlerSource.indexOf("const usageBaseline")).toBeLessThan(
      scoringIndex,
    );
  });

  it("does not start the retired WebRTC reconciler after a Gemini session is saved", () => {
    const handlerSource = recordingReadySource();

    expect(handlerSource).toContain('tahap: "telaah"');
    expect(handlerSource).not.toContain(
      "sessionReconcilerRef.current?.start(",
    );
  });

  it("treats a deleted session as gone when the reconciler polls it", () => {
    const reconcilerStart = landingSource.indexOf("const sessionReconcilerRef");
    const reconcilerEnd = landingSource.indexOf("[upsert]", reconcilerStart);
    const initSource = landingSource.slice(reconcilerStart, reconcilerEnd);

    expect(initSource).toContain('error.code === "NOT_FOUND"');
    expect(initSource).toContain("return null;");
    expect(historyPageSource).toContain("await remove(");
  });

  it("disposes the reconciler on unmount", () => {
    const reconcilerStart = landingSource.indexOf("const sessionReconcilerRef");
    const reconcilerEnd = landingSource.indexOf("[upsert]", reconcilerStart);
    const initSource = landingSource.slice(reconcilerStart, reconcilerEnd);

    expect(reconcilerEnd).toBeGreaterThan(reconcilerStart);
    expect(initSource).toContain("reconciler.dispose()");
  });

  it("refetches authoritative detail after manual scoring success", () => {
    const analyzeStart = reviewStageSource.indexOf("const analyze = async");
    const analyzeSource = reviewStageSource.slice(
      analyzeStart,
      reviewStageSource.indexOf("const rerun = async", analyzeStart),
    );

    expect(analyzeStart).toBeGreaterThanOrEqual(0);
    expect(analyzeSource).toContain("fetchDetail(record.id)");
    expect(analyzeSource).toContain("onRecordChange(fresh)");
  });

  it("refetches the history list when the Riwayat page opens", () => {
    expect(historyPageSource).toContain("useTelefunHistory()");
    expect(historyHookSource).toContain("await getTelefunSessions()");
    expect(historyHookSource).toMatch(
      /useEffect\(\(\) => \{\s*void load\(\);\s*\}, \[load\]\);/,
    );
  });
});

describe("Telefun authoritative upsert", () => {
  it("replaces by session id in history, updates the open review record, and persists local storage together", () => {
    const existing: CallRecord = {
      id: "session-1",
      date: "2026-08-01T00:00:00.000Z",
      url: "blob:old",
      consumerName: "Konsumen",
      scenarioTitle: "Skenario",
      duration: 30,
    };
    const older: CallRecord = {
      id: "session-0",
      date: "2026-07-01T00:00:00.000Z",
      url: "",
      consumerName: "Lama",
      scenarioTitle: "Lama",
      duration: 10,
    };
    const authoritative: CallRecord = {
      id: "session-1",
      date: "2026-08-14T00:00:00.000Z",
      url: "",
      consumerName: "Konsumen",
      scenarioTitle: "Skenario",
      duration: 30,
      score: 8,
      scoringStatus: "completed",
    };

    const result = upsertTelefunSessionRecord({
      record: authoritative,
      history: [existing, older],
      reviewRecord: existing,
      canOverwriteLocalHistory: true,
    });

    expect(result.history).toHaveLength(2);
    expect(result.history.find((r) => r.id === "session-1")).toBe(
      authoritative,
    );
    expect(result.history[0]!.id).toBe("session-1");
    expect(result.reviewRecord).toBe(authoritative);
    expect(result.localHistory).toBe(JSON.stringify(result.history));
  });

  it("keeps local storage untouched when the corrupt guard blocks writes", () => {
    const record: CallRecord = {
      id: "session-1",
      date: "2026-08-14T00:00:00.000Z",
      url: "",
      consumerName: "Konsumen",
      scenarioTitle: "Skenario",
      duration: 30,
    };

    const result = upsertTelefunSessionRecord({
      record,
      history: [],
      reviewRecord: null,
      canOverwriteLocalHistory: false,
    });

    expect(result.localHistory).toBeUndefined();
    expect(result.history).toEqual([record]);
    expect(result.reviewRecord).toBeNull();
  });

  it("does not replace the open review record of another session", () => {
    const other: CallRecord = {
      id: "other-1",
      date: "2026-08-01T00:00:00.000Z",
      url: "",
      consumerName: "Lain",
      scenarioTitle: "Lain",
      duration: 10,
    };
    const record: CallRecord = {
      id: "session-1",
      date: "2026-08-14T00:00:00.000Z",
      url: "",
      consumerName: "Konsumen",
      scenarioTitle: "Skenario",
      duration: 30,
    };

    const result = upsertTelefunSessionRecord({
      record,
      history: [],
      reviewRecord: other,
      canOverwriteLocalHistory: true,
    });

    expect(result.reviewRecord).toBe(other);
  });
});

describe("Telefun scoring status labels", () => {
  it("maps pending, processing, retryable failed, final failed, and ready states to truthful text", () => {
    expect(getTelefunScoringStatusLabel({ scoringStatus: "pending" })).toEqual({
      text: "Menunggu analisis",
      tone: "waiting",
    });
    expect(
      getTelefunScoringStatusLabel({ scoringStatus: "processing" }),
    ).toEqual({ text: "Sedang dianalisis", tone: "processing" });
    expect(
      getTelefunScoringStatusLabel({
        scoringStatus: "failed",
        scoringRetryable: true,
      }),
    ).toEqual({
      text: "Analisis gagal, akan dicoba lagi otomatis",
      tone: "retryable",
    });
    expect(
      getTelefunScoringStatusLabel({
        scoringStatus: "failed",
        scoringRetryable: false,
      }),
    ).toEqual({ text: "Analisis gagal, coba lagi", tone: "failed" });
    expect(
      getTelefunScoringStatusLabel({ scoringStatus: "completed", score: 8 }),
    ).toEqual({ text: "Feedback siap", tone: "ready" });
    expect(
      getTelefunScoringStatusLabel({ scoringStatus: "completed", score: undefined }),
    ).toBeNull();
    expect(getTelefunScoringStatusLabel({})).toBeNull();
    expect(getTelefunScoringStatusLabel({ score: 8 })).toBeNull();
  });

  it("only considers a record scored when it is completed or legacy with a real score", () => {
    expect(
      isTelefunRecordScored({ score: 8, scoringStatus: "completed" }),
    ).toBe(true);
    expect(isTelefunRecordScored({ score: 8 })).toBe(true);
    expect(
      isTelefunRecordScored({ score: undefined, scoringStatus: "pending" }),
    ).toBe(false);
    expect(isTelefunRecordScored({ score: 8, scoringStatus: "pending" })).toBe(
      false,
    );
    expect(
      isTelefunRecordScored({ score: 8, scoringStatus: "processing" }),
    ).toBe(false);
    expect(isTelefunRecordScored({ score: 8, scoringStatus: "failed" })).toBe(
      false,
    );
  });
});
