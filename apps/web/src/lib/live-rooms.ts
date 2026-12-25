import type {
  CreateLiveRoom,
  LiveRoomAction,
  LiveRoomControl,
  LiveRoomSummary,
  LiveRoomUpdate,
} from "@trainers/types";
import { unwrapResponse } from "./api";
import { guestLiveRoomsClient, liveRoomsClient } from "./api/rpc-client";

const versionQuery = (versi: string | undefined) => (versi ? { versi } : {});

/** Live viewing rooms; the server decides who sees what. */
export const liveRoomsApi = {
  list: async (): Promise<LiveRoomSummary[]> =>
    unwrapResponse(await liveRoomsClient.index.$get()),
  create: async (json: CreateLiveRoom) =>
    unwrapResponse(await liveRoomsClient.index.$post({ json })),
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
