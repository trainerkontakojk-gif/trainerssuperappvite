import { z } from "zod";
import type { ChatMessage } from "./ketik";
import type { KetikHistoryAttachment } from "./ketik-history";

/** Live viewing rooms: plans/markdown/ruang-nonton-live.md */
export type LiveRoomStatus = "persiapan" | "siaran" | "ditutup";
export const LIVE_ROOM_ACTIONS = ["mulai", "tutup"] as const;
export type LiveRoomAction = (typeof LIVE_ROOM_ACTIONS)[number];

const TRANSITIONS: Record<
  LiveRoomStatus,
  Partial<Record<LiveRoomAction, LiveRoomStatus>>
> = {
  persiapan: { mulai: "siaran", tutup: "ditutup" },
  siaran: { tutup: "ditutup" },
  ditutup: {},
};

/** The only place a room changes status; `null` when the action is not allowed. */
export function nextLiveRoomStatus(
  status: LiveRoomStatus,
  action: LiveRoomAction,
): LiveRoomStatus | null {
  return TRANSITIONS[status][action] ?? null;
}

/** Who may watch with an account: anyone, whoever has the code, or nobody. */
export const LIVE_ROOM_ENTRIES = ["terbuka", "kode", "proyektor"] as const;
export type LiveRoomEntry = (typeof LIVE_ROOM_ENTRIES)[number];

export const LIVE_ROOM_MAX_PARTICIPANTS = 4;
export const LIVE_ROOM_MAX_ON_STAGE = 2;
export const LIVE_ROOM_MAX_VIEWERS = 50;
export const LIVE_ROOM_CODE_LENGTH = 6;
export const LIVE_ROOM_POLL_MS = 2_000;

const unique = (ids: string[]) => new Set(ids).size === ids.length;

export const createLiveRoomSchema = z.strictObject({
  name: z.string().trim().min(1).max(80),
  scenarioId: z.string().min(1).max(200),
  participantIds: z
    .array(z.uuid())
    .min(1)
    .max(LIVE_ROOM_MAX_PARTICIPANTS)
    .refine(unique),
  entry: z.enum(LIVE_ROOM_ENTRIES),
  guestLink: z.boolean(),
  maskNames: z.boolean(),
});
export type CreateLiveRoom = z.infer<typeof createLiveRoomSchema>;

export const changeLiveRoomStatusSchema = z.strictObject({
  action: z.enum(LIVE_ROOM_ACTIONS),
});
export const setLiveRoomStageSchema = z.strictObject({
  participantIds: z
    .array(z.uuid())
    .min(1)
    .max(LIVE_ROOM_MAX_ON_STAGE)
    .refine(unique),
});

export interface LiveRoomSummary {
  id: string;
  name: string;
  status: Exclude<LiveRoomStatus, "ditutup">;
  entry: LiveRoomEntry;
  participantCount: number;
  canManage: boolean;
}

export interface LiveRoomParticipant {
  /** Participant id for accounts, a room-local id for guests. */
  id: string;
  name: string;
  state: "menunggu" | "berlangsung" | "selesai";
  expiresAt: string | null;
  /** Whose turn it is while the simulation runs. */
  turn: "konsumen" | "peserta" | null;
  messages: ChatMessage[];
  attachments: KetikHistoryAttachment[];
}

export interface LiveRoomView {
  name: string;
  status: LiveRoomStatus;
  /** Ids of the participants the trainer put on screen. */
  stage: string[];
  participants: LiveRoomParticipant[];
}

/** One poll. `view` is null when nothing changed since `version`. */
export interface LiveRoomUpdate {
  version: string;
  /** Server clock (ISO), so the countdown does not trust the device clock. */
  now: string;
  viewerCount: number;
  view: LiveRoomView | null;
}

/** What the trainer sees on top of the audience view. */
export interface LiveRoomControl extends LiveRoomUpdate {
  entry: LiveRoomEntry;
  code: string | null;
  guestToken: string | null;
  closesAt: string;
  viewers: { group: string; count: number }[];
}
