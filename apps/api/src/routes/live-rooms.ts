import { Hono, type Context } from "hono";
import { zValidator } from "@hono/zod-validator";
import { z } from "zod";
import type { User } from "@supabase/supabase-js";
import {
  changeLiveRoomStatusSchema,
  createLiveRoomSchema,
  reportLivePdktSchema,
  setLiveRoomStageSchema,
} from "@trainers/types";
import { limitAdmittedGuest } from "../middleware/rateLimit";
import { getActor, requireCapability } from "../middleware/role";
import { UserFacingError, publicErrorMessage } from "../lib/user-facing-error";
import { LiveRoomError } from "../services/live-rooms/errors";
import { reportPdktActivity } from "../services/live-rooms/pdkt-activity";
import {
  changeLiveRoomStatus,
  countWaitingEmails,
  createLiveRoom,
  getLiveRoomControl,
  listLiveRooms,
  renewLiveRoomGuestLink,
  setLiveRoomStage,
} from "../services/live-rooms/rooms";
import { toUpdate } from "../services/live-rooms/view";
import {
  admitLiveRoomGuest,
  watchLiveRoom,
} from "../services/live-rooms/watch";
import { SimulationAssignmentError } from "../services/simulation-assignments";

type Variables = { user: User; profile: unknown };

function failure(c: Context, error: unknown, action: "LOAD" | "SAVE") {
  const known =
    error instanceof LiveRoomError || error instanceof SimulationAssignmentError
      ? error
      : null;
  if (!(error instanceof UserFacingError))
    console.error("[live-rooms] failed", action, error);
  return c.json(
    {
      success: false as const,
      error: {
        code: known?.code ?? `LIVE_ROOM_${action}_FAILED`,
        message: publicErrorMessage(
          error,
          action === "LOAD"
            ? "Ruang nonton belum bisa dimuat. Coba lagi."
            : "Perubahan ruang belum tersimpan. Coba lagi.",
        ),
      },
    },
    known?.status ?? 500,
  );
}

const roomParam = zValidator("param", z.object({ id: z.uuid() }));
// The version the caller already shows; the body is empty when it is current.
const versionQuery = zValidator(
  "query",
  z.object({ versi: z.string().max(32).optional() }),
);
const canManage = requireCapability("live.rooms.manage");
const canWatch = requireCapability("live.rooms.watch");

/** plans/markdown/ruang-nonton-live.md */
export const liveRooms = new Hono<{ Variables: Variables }>()
  .get("/", canWatch, async (c) => {
    try {
      return c.json({
        success: true as const,
        data: await listLiveRooms(getActor(c)),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  .post("/", canManage, zValidator("json", createLiveRoomSchema), async (c) => {
    try {
      return c.json({
        success: true as const,
        data: await createLiveRoom(getActor(c), c.req.valid("json")),
      });
    } catch (error) {
      return failure(c, error, "SAVE");
    }
  })
  .get("/waiting-emails", canManage, async (c) => {
    try {
      return c.json({
        success: true as const,
        data: await countWaitingEmails(),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  // A participant's PDKT screen: is a room showing this email, and what are
  // they doing. The draft is only kept when the answer is yes.
  .post(
    "/activity",
    requireCapability("pdkt.mailbox.reply"),
    zValidator("json", reportLivePdktSchema),
    async (c) => {
      try {
        return c.json({
          success: true as const,
          data: {
            live: await reportPdktActivity(getActor(c), c.req.valid("json")),
          },
        });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  )
  // The code travels in a header so it never lands in an access log.
  .get(
    "/:id/watch",
    canWatch,
    roomParam,
    versionQuery,
    zValidator(
      "header",
      z.object({ "x-room-code": z.string().max(12).optional() }),
    ),
    async (c) => {
      try {
        return c.json({
          success: true as const,
          data: await watchLiveRoom(
            getActor(c),
            c.req.valid("param").id,
            c.req.valid("header")["x-room-code"],
            c.req.valid("query").versi,
          ),
        });
      } catch (error) {
        return failure(c, error, "LOAD");
      }
    },
  )
  .get("/:id/control", canManage, roomParam, versionQuery, async (c) => {
    try {
      return c.json({
        success: true as const,
        data: await getLiveRoomControl(
          getActor(c),
          c.req.valid("param").id,
          c.req.valid("query").versi,
        ),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  })
  .post(
    "/:id/status",
    canManage,
    roomParam,
    zValidator("json", changeLiveRoomStatusSchema),
    async (c) => {
      try {
        await changeLiveRoomStatus(
          getActor(c),
          c.req.valid("param").id,
          c.req.valid("json").action,
        );
        return c.json({ success: true as const, data: null });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  )
  .put(
    "/:id/stage",
    canManage,
    roomParam,
    zValidator("json", setLiveRoomStageSchema),
    async (c) => {
      try {
        await setLiveRoomStage(
          getActor(c),
          c.req.valid("param").id,
          c.req.valid("json").participantIds,
        );
        return c.json({ success: true as const, data: null });
      } catch (error) {
        return failure(c, error, "SAVE");
      }
    },
  )
  .post("/:id/guest-link", canManage, roomParam, async (c) => {
    try {
      await renewLiveRoomGuestLink(getActor(c), c.req.valid("param").id);
      return c.json({ success: true as const, data: null });
    } catch (error) {
      return failure(c, error, "SAVE");
    }
  });

/** Guests without an account: the link is the only key. */
export const guestLiveRooms = new Hono().get(
  "/watch",
  versionQuery,
  zValidator(
    "header",
    z.object({
      "x-guest-token": z.string().length(32),
      "x-guest-id": z.uuid(),
    }),
  ),
  async (c) => {
    const { "x-guest-token": token, "x-guest-id": guestId } =
      c.req.valid("header");
    try {
      const room = await admitLiveRoomGuest(token, guestId);
      const limited = limitAdmittedGuest(c, `${room.id}:${guestId}`);
      if (limited) return limited;
      return c.json({
        success: true as const,
        data: toUpdate(room, "tamu", c.req.valid("query").versi),
      });
    } catch (error) {
      return failure(c, error, "LOAD");
    }
  },
);
