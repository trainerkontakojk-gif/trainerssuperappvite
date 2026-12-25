import type {
  CreateLiveRoom,
  LiveRoomAction,
  LiveRoomControl,
  LiveRoomModule,
  LiveRoomSummary,
  LiveRoomUpdate,
  ReportLivePdkt,
} from "@trainers/types";
import { unwrapResponse } from "./api";
import { guestLiveRoomsClient, liveRoomsClient } from "./api/rpc-client";

export const LIVE_ROOM_MODULE_LABELS: Record<LiveRoomModule, string> = {
  ketik: "KETIK",
  pdkt: "PDKT",
};

const versionQuery = (versi: string | undefined) => (versi ? { versi } : {});

/** Live viewing rooms; the server decides who sees what. */
export const liveRoomsApi = {
  list: async (): Promise<LiveRoomSummary[]> =>
    unwrapResponse(await liveRoomsClient.index.$get()),
  create: async (json: CreateLiveRoom) =>
    unwrapResponse(await liveRoomsClient.index.$post({ json })),
  waitingEmails: async () =>
    unwrapResponse(await liveRoomsClient["waiting-emails"].$get()),
  /** A participant's PDKT screen; returns whether a room is showing it. */
  reportPdkt: async (json: ReportLivePdkt): Promise<{ live: boolean }> =>
    unwrapResponse(await liveRoomsClient.activity.$post({ json })),
  watch: async (
    id: string,
    code: string,
    version?: string,
  ): Promise<LiveRoomUpdate> =>
    unwrapResponse(
      await liveRoomsClient[":id"].watch.$get({
        param: { id },
        query: versionQuery(version),
        header: code ? { "x-room-code": code } : {},
      }),
    ),
  watchAsGuest: async (
    token: string,
    guestId: string,
    version?: string,
  ): Promise<LiveRoomUpdate> =>
    unwrapResponse(
      await guestLiveRoomsClient.watch.$get({
        query: versionQuery(version),
        header: { "x-guest-token": token, "x-guest-id": guestId },
      }),
    ),
  control: async (id: string, version?: string): Promise<LiveRoomControl> =>
    unwrapResponse(
      await liveRoomsClient[":id"].control.$get({
        param: { id },
        query: versionQuery(version),
      }),
    ),
  changeStatus: async (id: string, action: LiveRoomAction) => {
    await unwrapResponse(
      await liveRoomsClient[":id"].status.$post({
        param: { id },
        json: { action },
      }),
    );
  },
  setStage: async (id: string, participantIds: string[]) => {
    await unwrapResponse(
      await liveRoomsClient[":id"].stage.$put({
        param: { id },
        json: { participantIds },
      }),
    );
  },
  renewGuestLink: async (id: string) => {
    await unwrapResponse(
      await liveRoomsClient[":id"]["guest-link"].$post({ param: { id } }),
    );
  },
};
