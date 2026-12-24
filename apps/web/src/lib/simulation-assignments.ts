import type {
  AssignableModule,
  AssignKetikScenarios,
  AssignTelefunScenarios,
} from "@trainers/types";
import { unwrapResponse } from "./api";
import { simulationAssignmentsClient as client } from "./api/rpc-client";

const participantQuery = (participantId: string | null) =>
  participantId ? { participantId } : {};

/** Scenarios attached to official participants; the server is the authority. */
export const simulationAssignmentsApi = {
  participants: async () => unwrapResponse(await client.participants.$get()),
  list: async (module: AssignableModule) =>
    unwrapResponse(await client[":module"].$get({ param: { module } })),
  assignKetik: async (json: AssignKetikScenarios) => {
    await unwrapResponse(await client.ketik.$put({ json }));
  },
  assignTelefun: async (json: AssignTelefunScenarios) => {
    await unwrapResponse(await client.telefun.$put({ json }));
  },
  remove: async (module: AssignableModule, participantIds: string[]) => {
    await unwrapResponse(
      await client[":module"].remove.$post({
        param: { module },
        json: { participantIds },
      }),
    );
  },
  /** `null` asks for the participant linked to this account. */
  isAssigned: async (module: AssignableModule, participantId: string | null) =>
    (
      await unwrapResponse(
        await client[":module"].status.$get({
          param: { module },
          query: participantQuery(participantId),
        }),
      )
    ).assigned,
  telefunConfiguration: async (participantId: string | null) =>
    unwrapResponse(
      await client.telefun.configuration.$get({
        query: participantQuery(participantId),
      }),
    ),
};
