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

/** What the room shows: a KETIK chat, or a PDKT email being answered. */
export const LIVE_ROOM_MODULES = ["ketik", "pdkt"] as const;
export type LiveRoomModule = (typeof LIVE_ROOM_MODULES)[number];

const unique = (ids: string[]) => new Set(ids).size === ids.length;

const roomFields = {
  name: z.string().trim().min(1).max(80),
  entry: z.enum(LIVE_ROOM_ENTRIES),
  guestLink: z.boolean(),
  maskNames: z.boolean(),
};
/** A PDKT room has no scenario: it shows the email the participant opens. */
export const createLiveRoomSchema = z.discriminatedUnion("module", [
  z.strictObject({
    module: z.literal("ketik"),
    participants: z
      .array(
        z.strictObject({
          id: z.uuid(),
          /** For this room only; null uses the participant's assignment. */
          scenarioId: z.string().min(1).max(200).nullable(),
        }),
      )
      .min(1)
      .max(LIVE_ROOM_MAX_PARTICIPANTS)
      .refine((rows) => unique(rows.map(({ id }) => id))),
    ...roomFields,
  }),
  z.strictObject({
    module: z.literal("pdkt"),
    participantIds: z
      .array(z.uuid())
      .min(1)
      .max(LIVE_ROOM_MAX_PARTICIPANTS)
      .refine(unique),
    ...roomFields,
  }),
]);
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

/** What a participant is doing with the email, as their screen reports it. */
export const LIVE_PDKT_STEPS = [
  "membaca",
  "memikirkan",
  "menulis",
  "jeda",
  "membaca-ulang",
  "memeriksa",
] as const;
export type LivePdktStep = (typeof LIVE_PDKT_STEPS)[number];

export const LIVE_PDKT_MAX_REPLY = 20_000;
/** Resent this often while nothing changes, so the room knows it is still open. */
export const LIVE_PDKT_HEARTBEAT_MS = 8_000;

export const reportLivePdktSchema = z.strictObject({
  mailboxId: z.uuid(),
  /** Set on an admin/trainer account; other accounts use their own link. */
  participantId: z.uuid().nullable(),
  /** null only asks whether a room is watching; nothing is shown. */
  activity: z
    .strictObject({
      step: z.enum(LIVE_PDKT_STEPS),
      /** Paragraph on screen, from 1; null when the whole email fits. */
      section: z.number().int().min(1).max(500).nullable(),
      text: z.string().max(LIVE_PDKT_MAX_REPLY),
    })
    .nullable(),
});
export type ReportLivePdkt = z.infer<typeof reportLivePdktSchema>;
export type LivePdktActivity = NonNullable<ReportLivePdkt["activity"]>;

export interface LiveRoomPdkt {
  email: {
    subject: string;
    senderName: string;
    body: string;
    attachments: string[];
  };
  /** "terkirim" once answered, "pergi" when their screen stopped reporting. */
  step: LivePdktStep | "terkirim" | "pergi";
  /** Start of this step (ISO); null when unknown. */
  since: string | null;
  section: number | null;
  text: string;
}

export interface LiveRoomSummary {
  id: string;
  name: string;
  module: LiveRoomModule;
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
  /** Only in a PDKT room, once the participant opened an email. */
  pdkt: LiveRoomPdkt | null;
}

export interface LiveRoomView {
  name: string;
  module: LiveRoomModule;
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
