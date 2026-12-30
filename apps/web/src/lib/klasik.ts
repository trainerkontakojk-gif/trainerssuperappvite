import type {
  AssignKlasikPackage,
  KlasikRoomStatus,
  KlasikRoom,
  KlasikReportRow,
  KlasikEntry,
  KlasikHistoryItem,
  KlasikSession,
  KlasikSubmission,
  KlasikApplication,
  KlasikCase,
  KlasikCaseInput,
  KlasikDecision,
  KlasikPackage,
  KlasikPackageInput,
  KlasikPackageOption,
  KlasikReview,
  KlasikSettings,
  KlasikUploadedDocument,
  CreateKlasikWalkin,
  KlasikWalkin,
  KlasikWalkinPage,
  KlasikWalkinVerification,
  VerifyKlasikWalkin,
  SimulationAssignmentSummary,
} from "@trainers/types";
import { unwrapResponse } from "./api";
import { klasikClient } from "./api/rpc-client";

/** KLASIK practice and its shared settings; the server checks the role. */
export const klasikApi = {
  roomStatus: async (id: string): Promise<KlasikRoomStatus> =>
    unwrapResponse(
      await klasikClient.sessions[":id"].room.$get({ param: { id } }),
    ),
  currentRoom: async (): Promise<KlasikRoom | null> =>
    unwrapResponse(await klasikClient.rooms.$get()),
  room: async (id: string): Promise<KlasikRoom> =>
    unwrapResponse(await klasikClient.rooms[":id"].$get({ param: { id } })),
  createRoom: async (packageId: string): Promise<KlasikRoom> =>
    unwrapResponse(await klasikClient.rooms.$post({ json: { packageId } })),
  joinRoom: async (id: string): Promise<KlasikSession> =>
    unwrapResponse(
      await klasikClient.rooms[":id"].join.$post({ param: { id } }),
    ),
  endRoom: async (id: string): Promise<KlasikRoom> =>
    unwrapResponse(
      await klasikClient.rooms[":id"].end.$post({ param: { id } }),
    ),

  report: async (id: string): Promise<KlasikReportRow[]> =>
    unwrapResponse(
      await klasikClient.sessions[":id"].report.$get({ param: { id } }),
    ),
  history: async (): Promise<KlasikHistoryItem[]> =>
    unwrapResponse(await klasikClient.sessions.$get()),
  session: async (id: string): Promise<KlasikSession> =>
    unwrapResponse(await klasikClient.sessions[":id"].$get({ param: { id } })),
  submit: async (id: string, json: KlasikSubmission): Promise<KlasikEntry> =>
    unwrapResponse(
      await klasikClient.sessions[":id"].$post({ param: { id }, json }),
    ),
  /** `null`: the participant linked to this account, or oneself. */
  practicePackage: async (
    participantId: string | null,
  ): Promise<KlasikPackageOption | null> =>
    unwrapResponse(
      await klasikClient["practice-package"].$get({
        query: participantId ? { participantId } : {},
      }),
    ),
  assignments: async (): Promise<SimulationAssignmentSummary[]> =>
    unwrapResponse(await klasikClient.assignments.$get()),
  assignPackage: async (json: AssignKlasikPackage) => {
    await unwrapResponse(await klasikClient.assignments.$put({ json }));
  },
  removeAssignments: async (participantIds: string[]) => {
    await unwrapResponse(
      await klasikClient.assignments.remove.$post({ json: { participantIds } }),
    );
  },
  walkins: async (before?: string): Promise<KlasikWalkinPage> =>
    unwrapResponse(await klasikClient.walkins.$get({ query: { before } })),
  walkin: async (id: string): Promise<KlasikWalkin> =>
    unwrapResponse(await klasikClient.walkins[":id"].$get({ param: { id } })),
  /** Repeating the same id never saves a second one. */
  saveWalkin: async (
    id: string,
    json: CreateKlasikWalkin,
  ): Promise<{ id: string; registration: string }> =>
    unwrapResponse(
      await klasikClient.walkins[":id"].$post({ param: { id }, json }),
    ),
  verifyWalkin: async (
    id: string,
    json: VerifyKlasikWalkin,
  ): Promise<KlasikWalkinVerification> =>
    unwrapResponse(
      await klasikClient.walkins[":id"].verification.$post({
        param: { id },
        json,
      }),
    ),
  deleteWalkin: async (id: string) => {
    await unwrapResponse(
      await klasikClient.walkins[":id"].$delete({ param: { id } }),
    );
  },
  settings: async (): Promise<KlasikSettings> =>
    unwrapResponse(await klasikClient.settings.$get()),
  /** Creates a case, or saves over the version that was opened. */
  saveCase: async (
    input: KlasikCaseInput,
    opened: KlasikCase | null,
  ): Promise<KlasikCase> =>
    unwrapResponse(
      opened
        ? await klasikClient.cases[":id"].$put({
            param: { id: opened.id },
            json: { version: opened.version, input },
          })
        : await klasikClient.cases.$post({ json: input }),
    ),
  setCaseActive: async (id: string, isActive: boolean): Promise<KlasikCase> =>
    unwrapResponse(
      await klasikClient.cases[":id"].active.$put({
        param: { id },
        json: { isActive },
      }),
    ),
  deleteCase: async (id: string) => {
    await unwrapResponse(
      await klasikClient.cases[":id"].$delete({ param: { id } }),
    );
  },
  previewCase: async (
    number: number | null,
    input: KlasikCaseInput,
  ): Promise<KlasikApplication> =>
    unwrapResponse(
      await klasikClient.cases.preview.$post({ json: { number, input } }),
    ),
  uploadDocument: async (dataUrl: string): Promise<KlasikUploadedDocument> =>
    unwrapResponse(await klasikClient.documents.$post({ json: { dataUrl } })),
  savePackage: async (
    input: KlasikPackageInput,
    opened: KlasikPackage | null,
  ): Promise<KlasikPackage> =>
    unwrapResponse(
      opened
        ? await klasikClient.packages[":id"].$put({
            param: { id: opened.id },
            json: { version: opened.version, input },
          })
        : await klasikClient.packages.$post({ json: input }),
    ),
  deletePackage: async (id: string) => {
    await unwrapResponse(
      await klasikClient.packages[":id"].$delete({ param: { id } }),
    );
  },
  packages: async (): Promise<KlasikPackageOption[]> =>
    unwrapResponse(await klasikClient.packages.$get()),
  applications: async (packageId: string): Promise<KlasikApplication[]> =>
    unwrapResponse(
      await klasikClient.packages[":id"].applications.$get({
        param: { id: packageId },
      }),
    ),
  review: async (id: string, json: KlasikDecision): Promise<KlasikReview> =>
    unwrapResponse(
      await klasikClient.cases[":id"].review.$post({ param: { id }, json }),
    ),
};
