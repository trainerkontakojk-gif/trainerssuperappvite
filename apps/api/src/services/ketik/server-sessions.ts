import { randomInt, randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  coerceKetikPdktModelId,
  KETIK_PROMPT_LIMITS,
  KETIK_SESSION_ERRORS,
  normalizeGeneratedParts,
  resolveKetikSessionIdentity,
  mapSimulationSubjectRowToSnapshot,
  type AppendKetikSessionMessageRequest,
  type KetikServerSession,
  type KetikSessionTurnRequest,
  type KetikSessionHistoryItem,
  type RequestKetikSessionResponse,
  type RevealKetikSessionResponse,
  type SimulationSubjectSnapshot,
} from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { createAdminClient } from "../../lib/supabase";
import { resolveModelProvider } from "../../lib/ai-models";
import { getSettingsSnapshot } from "./settings-history";
import { getKetikAssignment } from "./configuration-assignments";
import {
  getAssignedKetikConfiguration,
  resolveAssignedParticipantId,
} from "../simulation-assignments";
import { findOpenLiveRoom } from "../live-rooms/open-room";
import { consumePracticeQuota, refundPracticeQuota } from "../practice-quota";
import { generateConsumerResponse } from "./consumer-response";
import { ensureKetikAttachmentParts } from "./prompt-policy";
import { UserFacingError } from "../../lib/user-facing-error";

const statuses = {
  SESSION_NOT_FOUND: 404,
  SESSION_FAILED: 500,
  SESSION_CONFLICT: 409,
  SESSION_EXPIRED: 410,
  ASSIGNMENT_REQUIRED: 409,
  SESSION_CONFIGURATION_INVALID: 400,
  SESSION_AI_FAILED: 502,
} as const;
export class KetikSessionError extends UserFacingError {
  readonly status;
  constructor(readonly code: keyof typeof statuses) {
    super(KETIK_SESSION_ERRORS[code]);
    this.status = statuses[code];
  }
}
type SessionRow = {
  id: string;
  user_id: string;
  state: KetikServerSession["state"];
  version: number;
  agent_version: number;
  started_at: string;
  expires_at: string;
  messages: KetikServerSession["messages"] | null;
  consumer_closed: boolean;
  snapshot: Pick<
    KetikServerSession,
    "config" | "scenario" | "simulationSubject"
  >;
};
type TurnRow = {
  request_id: string;
  expected_version: number;
  agent_text: string;
  status: "processing" | "failed";
  lease_expires_at: string | null;
};
type ResponseRow = {
  request_id: string;
  status:
    | "processing"
    | "failed"
    | "held"
    | "retry_ready"
    | "completed"
    | "superseded";
  context_agent_version: number;
  typing_chars: number | null;
  closing: boolean | null;
  retry_count: 0 | 1;
  lease_expires_at: string | null;
};
type RpcName =
  | "start_ketik_session"
  | "claim_ketik_session_turn"
  | "publish_ketik_session_turn"
  | "fail_ketik_session_turn"
  | "append_ketik_session_message"
  | "claim_ketik_session_response"
  | "settle_ketik_session_response"
  | "reveal_ketik_session_response"
  | "fail_ketik_session_response"
  | "finish_ketik_session";
async function rpc<T>(
  name: RpcName,
  params: Record<string, unknown>,
): Promise<T> {
  const { data, error } = await createAdminClient().rpc(name, params);
  if (error) {
    switch (error.code) {
      case "PT404":
        throw new KetikSessionError("SESSION_NOT_FOUND");
      case "PT409":
        throw new KetikSessionError("SESSION_CONFLICT");
      case "PT410":
        throw new KetikSessionError("SESSION_EXPIRED");
      case "PT412":
        throw new KetikSessionError("ASSIGNMENT_REQUIRED");
      default:
        throw error;
    }
  }
  return data as T;
}
async function rowToSession(
  row: SessionRow,
  client = createAdminClient(),
): Promise<KetikServerSession> {
  let messages = row.messages ?? [];
  if (row.state === "ended") {
    const { data, error } = await client
      .from("ketik_history")
      .select("messages")
      .eq("id", row.id)
      .eq("user_id", row.user_id)
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new KetikSessionError("SESSION_NOT_FOUND");
    messages = data.messages;
  }
  const [{ data: pending, error }, latestResponse] = await Promise.all([
    client
      .from("ketik_session_turns")
      .select("request_id,expected_version,agent_text,status,lease_expires_at")
      .eq("session_id", row.id)
      .neq("status", "completed")
      .maybeSingle(),
    client
      .from("ketik_session_responses")
      .select(
        "request_id,status,retry_count,lease_expires_at,context_agent_version,typing_chars,closing",
      )
      .eq("session_id", row.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (error) throw error;
  if (latestResponse.error) throw latestResponse.error;
  const turn = pending as TurnRow | null;
  const response = latestResponse.data as ResponseRow | null;
  const lastConversationalMessage = [...messages]
    .reverse()
    .find((message) => message.sender !== "system");
  // An expired active chat owes one goodbye even if the consumer spoke last.
  // Keep its processing/failed response visible to resume and manual retry.
  const awaitingResponse =
    row.state === "active" &&
    !row.consumer_closed &&
    (lastConversationalMessage?.sender === "agent" ||
      Date.parse(row.expires_at) <= Date.now());
  return {
    id: row.id,
    state: row.state,
    version: row.version,
    agentVersion: row.agent_version ?? 0,
    startedAt: row.started_at,
    expiresAt: row.expires_at,
    ...row.snapshot,
    messages,
    consumerClosed: row.consumer_closed,
    provenance: "server_v1",
    awaitingResponse,
    pendingResponse: awaitingResponse ? pendingResponse(response) : null,
    pendingTurn:
      row.state === "active" && turn
        ? {
            requestId: turn.request_id,
            expectedVersion: turn.expected_version,
            text: turn.agent_text,
            status: turn.status,
            leaseExpiresAt: turn.lease_expires_at,
          }
        : null,
  };
}
function pendingResponse(
  row: ResponseRow | null,
): KetikServerSession["pendingResponse"] {
  if (!row) return null;
  const base = { requestId: row.request_id, retryCount: row.retry_count };
  switch (row.status) {
    case "held":
      if (row.typing_chars === null || row.closing === null)
        throw new KetikSessionError("SESSION_FAILED");
      return {
        ...base,
        status: "held",
        leaseExpiresAt: null,
        contextAgentVersion: row.context_agent_version,
        typingChars: row.typing_chars,
        closing: row.closing,
      };
    case "retry_ready":
      return { ...base, status: "retry_ready", leaseExpiresAt: null };
    case "processing":
    case "failed":
      return {
        ...base,
        status:
          row.status === "processing" &&
          Date.parse(row.lease_expires_at ?? "") <= Date.now()
            ? "failed"
            : row.status,
        leaseExpiresAt: row.lease_expires_at,
      };
    default:
      return null;
  }
}
export async function getServerKetikSession(
  userId: string,
  id: string,
  client: SupabaseClient = createAdminClient(),
) {
  const { data, error } = await client
    .from("ketik_sessions")
    .select("*")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new KetikSessionError("SESSION_NOT_FOUND");
  return rowToSession(data as SessionRow, client);
}
export async function startServerKetikSession(
  actor: Actor,
  requestId: string,
  simulationSubject: SimulationSubjectSnapshot,
) {
  const admin = createAdminClient();
  const { data: existing, error } = await admin
    .from("ketik_sessions")
    .select("*")
    .eq("user_id", actor.id)
    .eq("start_request_id", requestId)
    .maybeSingle();
  if (error) throw error;
  if (existing) {
    const row = existing as SessionRow;
    if (
      row.snapshot.simulationSubject.type !== simulationSubject.type ||
      row.snapshot.simulationSubject.participantId !==
        simulationSubject.participantId
    )
      throw new KetikSessionError("SESSION_CONFLICT");
    return rowToSession(row);
  }
  const source = await getSettingsSnapshot(actor.id);
  const participantId = await resolveAssignedParticipantId(
    actor,
    simulationSubject.participantId,
  );
  // An open live room wins, then the participant's assignment, then anything
  // set on this account.
  const room = participantId ? await findOpenLiveRoom(participantId) : null;
  const assigned = room
    ? null
    : await getAssignedKetikConfiguration(participantId);
  const needsAssignment = actor.role === "agent" || actor.role === "leader";
  const accountAssignment =
    needsAssignment && !room && !assigned
      ? (await getKetikAssignment(actor, actor.id)).assignment
      : null;
  const assignmentVersion =
    assigned?.version ?? accountAssignment?.version ?? null;
  if (needsAssignment && !room && !assignmentVersion)
    throw new KetikSessionError("ASSIGNMENT_REQUIRED");
  const training =
    room?.configuration ?? assigned?.configuration ?? source.settings;
  const scenarios = training.scenarios.filter((s) => s.isActive);
  const consumers = training.consumerTypes;
  const consumerType =
    training.activeConsumerTypeId === "random"
      ? consumers[randomInt(consumers.length || 1)]
      : consumers.find((c) => c.id === training.activeConsumerTypeId);
  if (!scenarios.length || !consumerType)
    throw new KetikSessionError("SESSION_CONFIGURATION_INVALID");
  const scenario = scenarios[randomInt(scenarios.length)];
  const config = {
    scenarios: [scenario],
    consumerType,
    identity: resolveKetikSessionIdentity(
      source.settings.identitySettings,
      randomInt(1_000_000),
    ),
    selectedModel: coerceKetikPdktModelId(training.selectedModel),
    simulationDuration: Math.round(training.simulationDuration),
    responsePacingMode: training.responsePacingMode,
  };
  const counted = await consumePracticeQuota(actor.id, "ketik", requestId);
  try {
    const row = await rpc<SessionRow>("start_ketik_session", {
      p_user_id: actor.id,
      p_request_id: requestId,
      p_snapshot: {
        config,
        scenario,
        simulationSubject,
        assignmentVersion,
        // The database takes the participant's place in the room atomically.
        ...(room ? { liveRoomId: room.id } : {}),
      },
      p_settings_version: source.version,
      // The database re-checks the version for agents and leaders only.
      p_assignment_version: needsAssignment ? assignmentVersion : null,
    });
    return rowToSession(row);
  } catch (error) {
    if (counted) await refundPracticeQuota(actor.id, "ketik", requestId);
    throw error;
  }
}
async function generateServerConsumerMessages(
  s: SessionRow,
  userId: string,
  closing = false,
) {
  const elapsedSeconds = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(s.started_at)) / 1000),
  );
  const result = await generateConsumerResponse(
    s.snapshot.config,
    {
      ...s.snapshot.scenario,
      images: s.snapshot.scenario.images?.map(() => ""),
    },
    s.messages ?? [],
    { module: "ketik", action: "generate_consumer_response" },
    userId,
    {
      elapsedSeconds,
      remainingSeconds: Math.max(
        0,
        (Date.parse(s.expires_at) - Date.now()) / 1000,
      ),
      totalDurationSeconds: s.snapshot.config.simulationDuration * 60,
      closing,
    },
    s.id,
  );
  if (!result.success || !result.text)
    throw new KetikSessionError("SESSION_AI_FAILED");
  const text = result.text.replace(/\[NO_RESPONSE\]/gi, "").trim();
  const parts = normalizeGeneratedParts(
    ensureKetikAttachmentParts(
      text
        .split("[BREAK]")
        .map((part) => part.trim())
        .filter(Boolean),
      {
        imageCount: s.snapshot.scenario.images?.length ?? 0,
        imageAlts: s.snapshot.scenario.imageAlts,
        chatHistory: s.messages ?? [],
      },
    ),
  );
  if (
    (text && !parts.length) ||
    parts.length > 3 ||
    parts.some((part) => part.text.length > KETIK_PROMPT_LIMITS.chatMessageText)
  )
    throw new KetikSessionError("SESSION_AI_FAILED");
  return {
    messages: parts.map((part) => ({
      ...part,
      id: randomUUID(),
      timestamp: new Date().toISOString(),
    })),
    closed: !text,
  };
}

export async function appendServerKetikMessage(
  userId: string,
  id: string,
  request: AppendKetikSessionMessageRequest,
) {
  const row = await rpc<SessionRow>("append_ketik_session_message", {
    p_user_id: userId,
    p_session_id: id,
    p_request_id: request.requestId,
    p_expected_agent_version: request.expectedAgentVersion,
    p_text: request.text,
  });
  return rowToSession(row);
}

export async function requestServerKetikResponse(
  userId: string,
  id: string,
  request: RequestKetikSessionResponse,
) {
  const current = await getServerKetikSession(userId, id);
  const timeoutMs =
    resolveModelProvider(current.config.selectedModel).timeoutMs ?? 120_000;
  const leaseSeconds = Math.min(
    600,
    Math.ceil((timeoutMs * 3 + 30_000) / 1000),
  );
  const claimed = await rpc<{
    session: SessionRow;
    lease?: string;
    replay: boolean;
    noop: boolean;
    closing?: boolean;
  }>("claim_ketik_session_response", {
    p_user_id: userId,
    p_session_id: id,
    p_request_id: request.requestId,
    p_lease_seconds: leaseSeconds,
  });
  if (claimed.replay || claimed.noop || !claimed.lease)
    return rowToSession(claimed.session);

  try {
    const closing = claimed.closing === true;
    const generated = await generateServerConsumerMessages(
      claimed.session,
      userId,
      closing,
    );
    const held = await rpc<SessionRow>("settle_ketik_session_response", {
      p_user_id: userId,
      p_session_id: id,
      p_request_id: request.requestId,
      p_lease: claimed.lease,
      p_messages: generated.messages,
      p_closed: generated.closed,
      p_lease_seconds: leaseSeconds,
    });
    return rowToSession(held);
  } catch (error) {
    // Best effort: a lost lease must not mask the provider/DB error the caller sees.
    await rpc<boolean>("fail_ketik_session_response", {
      p_user_id: userId,
      p_session_id: id,
      p_request_id: request.requestId,
      p_lease: claimed.lease,
    }).catch(() => false);
    throw error;
  }
}

export async function revealServerKetikResponse(
  userId: string,
  id: string,
  request: RevealKetikSessionResponse,
) {
  const row = await rpc<SessionRow>("reveal_ketik_session_response", {
    p_user_id: userId,
    p_session_id: id,
    p_request_id: request.requestId,
    p_expected_agent_version: request.expectedAgentVersion,
    p_expected_retry_count: request.expectedRetryCount,
  });
  return rowToSession(row);
}

export async function sendServerKetikTurn(
  userId: string,
  id: string,
  request: KetikSessionTurnRequest,
) {
  const current = await getServerKetikSession(userId, id);
  const timeoutMs =
    resolveModelProvider(current.config.selectedModel).timeoutMs ?? 120_000;
  const claimed = await rpc<{
    session: SessionRow;
    lease: string;
    replay: boolean;
  }>("claim_ketik_session_turn", {
    p_user_id: userId,
    p_session_id: id,
    p_request_id: request.requestId,
    p_expected_version: request.expectedVersion,
    p_text: request.text,
    p_lease_seconds: Math.min(600, Math.ceil((timeoutMs * 2 + 30_000) / 1000)),
  });
  if (claimed.replay) return rowToSession(claimed.session);
  const s = claimed.session;
  try {
    // Compatibility path for clients deployed before messages/respond split.
    if (request.awaitMore) {
      const stored = await rpc<SessionRow>("publish_ketik_session_turn", {
        p_user_id: userId,
        p_session_id: id,
        p_request_id: request.requestId,
        p_lease: claimed.lease,
        p_messages: [],
        p_closed: false,
      });
      return rowToSession(stored);
    }
    const generated = await generateServerConsumerMessages(s, userId);
    const published = await rpc<SessionRow>("publish_ketik_session_turn", {
      p_user_id: userId,
      p_session_id: id,
      p_request_id: request.requestId,
      p_lease: claimed.lease,
      p_messages: generated.messages,
      p_closed: generated.closed,
    });
    return rowToSession(published);
  } catch (error) {
    // As with split responses, stale/best-effort cleanup must not hide the
    // original provider or publish error. Status changes share the SQL graph.
    await rpc<boolean>("fail_ketik_session_turn", {
      p_user_id: userId,
      p_session_id: id,
      p_request_id: request.requestId,
      p_lease: claimed.lease,
    }).catch(() => false);
    throw error;
  }
}
const optionalScore = (value: unknown) =>
  typeof value === "number" ? value : undefined;
export async function finishServerKetikSession(
  userId: string,
  id: string,
): Promise<KetikSessionHistoryItem | null> {
  const data = await rpc<Record<string, unknown> | null>(
    "finish_ketik_session",
    { p_user_id: userId, p_session_id: id },
  );
  if (!data) return null;
  return {
    id: String(data.id),
    date: String(data.date),
    scenarioTitle: String(data.scenario_title),
    consumerName: String(data.consumer_name),
    consumerPhone: data.consumer_phone as string,
    consumerCity: data.consumer_city as string,
    consumerNik: (data.consumer_nik ?? null) as string | null,
    consumerEmail: (data.consumer_email ?? null) as string | null,
    messages: data.messages as KetikSessionHistoryItem["messages"],
    simulationDuration: data.simulation_duration as number,
    finalScore: optionalScore(data.final_score),
    empathyScore: optionalScore(data.empathy_score),
    probingScore: optionalScore(data.probing_score),
    resolutionScore: optionalScore(data.resolution_score),
    typoScore: optionalScore(data.typo_score),
    complianceScore: optionalScore(data.compliance_score),
    reviewStatus: data.review_status as KetikSessionHistoryItem["reviewStatus"],
    simulationSubject: mapSimulationSubjectRowToSnapshot(data),
  };
}
