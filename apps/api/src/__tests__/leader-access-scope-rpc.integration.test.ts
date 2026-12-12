import { randomUUID } from "node:crypto";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  serviceRoleClient,
  authenticatedClient,
  createTestUser,
  type TestUser,
} from "./helpers/db-integration-client";

// profiler_folders.name is unique and profiler_peserta.batch_name references it.
const BATCH_NAME = `Batch RPC Scope ${randomUUID().slice(0, 8)}`;

describe("Leader Scope Snapshot RPC Integration", () => {
  let sbAdmin: SupabaseClient;
  let leaderUser: TestUser | undefined;
  let trainerUser: TestUser | undefined;
  let leaderClient: SupabaseClient;
  let trainerClient: SupabaseClient;
  let folderId: string | undefined;
  let pesertaId: string;
  let groupId: string;
  let requestId: string;

  beforeAll(async () => {
    sbAdmin = serviceRoleClient();
    leaderUser = await createTestUser("leader");
    trainerUser = await createTestUser("trainer");
    leaderClient = await authenticatedClient(leaderUser.email, leaderUser.password);
    trainerClient = await authenticatedClient(trainerUser.email, trainerUser.password);

    const { data: folder, error: folderError } = await sbAdmin
      .from("profiler_folders")
      .insert({ name: BATCH_NAME })
      .select("id")
      .single();
    if (folderError) throw new Error(`Seed profiler_folders: ${folderError.message}`);
    folderId = folder.id;

    const { data: peserta, error: pesertaError } = await sbAdmin
      .from("profiler_peserta")
      .insert({
        nama: "Leader Scope Agent",
        batch_name: BATCH_NAME,
        tim: "Tim RPC Scope",
        jabatan: "agent",
      })
      .select("id")
      .single();
    if (pesertaError) throw new Error(`Seed profiler_peserta: ${pesertaError.message}`);
    pesertaId = peserta.id;

    const { data: group, error: groupError } = await sbAdmin
      .from("access_groups")
      .insert({
        name: "Scope Group RPC",
        description: "integration test",
      })
      .select("id")
      .single();
    if (groupError) throw new Error(`Seed access_groups: ${groupError.message}`);
    groupId = group.id;

    const { error: itemsError } = await sbAdmin.from("access_group_items").insert([
      { access_group_id: groupId, field_name: "peserta_id", field_value: pesertaId },
      { access_group_id: groupId, field_name: "batch_name", field_value: BATCH_NAME },
      { access_group_id: groupId, field_name: "tim", field_value: "Tim RPC Scope" },
      { access_group_id: groupId, field_name: "service_type", field_value: "call" },
    ]);
    if (itemsError) throw new Error(`Seed access_group_items: ${itemsError.message}`);

    const { data: request, error: requestError } = await sbAdmin
      .from("leader_access_requests")
      .insert({
        leader_user_id: leaderUser.id,
        module: "sidak",
        status: "approved",
        reviewed_by: trainerUser.id,
      })
      .select("id")
      .single();
    if (requestError) throw new Error(`Seed leader_access_requests: ${requestError.message}`);
    requestId = request.id;

    const { error: requestGroupError } = await sbAdmin
      .from("leader_access_request_groups")
      .insert({ request_id: requestId, access_group_id: groupId });
    if (requestGroupError) {
      throw new Error(`Seed leader_access_request_groups: ${requestGroupError.message}`);
    }
  });

  afterAll(async () => {
    if (!sbAdmin) return;
    if (requestId) {
      await sbAdmin.from("leader_access_request_groups").delete().eq("request_id", requestId);
      await sbAdmin.from("leader_access_requests").delete().eq("id", requestId);
    }
    if (groupId) {
      await sbAdmin.from("access_group_items").delete().eq("access_group_id", groupId);
      await sbAdmin.from("access_groups").delete().eq("id", groupId);
    }
    if (pesertaId) {
      await sbAdmin.from("profiler_peserta").delete().eq("id", pesertaId);
    }
    if (folderId) {
      await sbAdmin.from("profiler_folders").delete().eq("id", folderId);
    }
    const profileIds = [leaderUser?.id, trainerUser?.id].filter(Boolean);
    if (profileIds.length > 0) {
      await sbAdmin.from("profiles").delete().in("id", profileIds);
    }
  });

  it("service_role can execute get_leader_scope_snapshot and receives the expected shape", async () => {
    const { data, error } = await sbAdmin.rpc("get_leader_scope_snapshot", {
      p_leader_user_id: leaderUser!.id,
      p_module: "sidak",
    });

    expect(error).toBeNull();
    expect(Array.isArray(data)).toBe(true);
    expect(data![0].request_ids).toContain(requestId);
    expect(data![0].peserta_ids).toContain(pesertaId);
    expect(data![0].batch_names).toContain(BATCH_NAME);
    expect(data![0].tims).toContain("Tim RPC Scope");
    expect(data![0].service_types).toContain("call");
  });

  it("authenticated non-service clients do not gain direct execute access", async () => {
    const { error } = await leaderClient.rpc("get_leader_scope_snapshot", {
      p_leader_user_id: leaderUser!.id,
      p_module: "sidak",
    });

    expect(error).not.toBeNull();
  });
});
