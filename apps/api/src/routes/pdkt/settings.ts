import { resolveAccountScope } from "../../services/access/scope";
import { getActor } from "../../middleware/role";
import { Hono } from "hono";
import { readPdktSettings, writePdktSettings } from "../../lib/pdkt-settings";
import { requireCapability } from "../../middleware/role";
import {
  guardedUserSettingsWrite,
  isSettingsConflictError,
} from "../../lib/guarded-user-settings";
import { externalizeScenarioAttachments } from "../../lib/scenario-attachments";
import { Variables, getUserClient, jsonServerError } from "./route-utils";
import { publicErrorMessage } from "../../lib/user-facing-error";

const settings = new Hono<{ Variables: Variables }>();

settings.get("/", requireCapability("pdkt.settings.read"), async (c) => {
  const userClient = getUserClient(c);

  try {
    const { data, error } = await userClient
      .from("user_settings")
      .select("settings, updated_at")
      .eq("user_id", resolveAccountScope(getActor(c)).userId)
      .maybeSingle();

    if (error) throw error;

    c.header(
      "x-settings-version",
      typeof data?.updated_at === "string" ? data.updated_at : "absent",
    );
    return c.json({
      success: true,
      data: readPdktSettings(data?.settings),
    });
  } catch (error: unknown) {
    return jsonServerError(c, error);
  }
});

settings.post("/", requireCapability("pdkt.settings.write"), async (c) => {
  const user = c.get("user");
  const userClient = getUserClient(c);
  const body = await c.req.json();

  try {
    const incoming = await externalizeScenarioAttachments(body.settings);
    const data = await guardedUserSettingsWrite(
      userClient,
      user.id,
      (existingSettings) => writePdktSettings(existingSettings, incoming),
      c.req.header("x-settings-version"),
    );

    c.header("x-settings-version", data.updated_at);
    return c.json({ success: true, data });
  } catch (error: unknown) {
    if (isSettingsConflictError(error)) {
      return c.json(
        {
          success: false,
          error: {
            code: "SETTINGS_CONFLICT",
            message: publicErrorMessage(
              error,
              "Pengaturan berubah di tempat lain. Silakan muat ulang dan coba lagi.",
            ),
          },
        },
        409,
      );
    }
    return jsonServerError(c, error);
  }
});

export { settings };
