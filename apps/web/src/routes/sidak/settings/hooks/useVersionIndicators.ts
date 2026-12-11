import { useEffect, useState } from "react";
import type { QARuleIndicator } from "@trainers/types";
import { sidakClient, unwrapResponse } from "../../../../lib/api";

export type VersionIndicatorsState =
  | { status: "none" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; indicators: QARuleIndicator[] };

/**
 * Parameter sebuah versi yang hanya dibaca (mis. versi berlaku pembanding).
 * Dipakai bersama tanda perubahan di halaman dan diff di dialog Publish.
 * `versionId` null berarti tidak ada yang perlu dimuat.
 */
export function useVersionIndicators(
  versionId: string | null,
): VersionIndicatorsState {
  const [state, setState] = useState<{
    id: string | null;
    value: VersionIndicatorsState;
  }>({ id: null, value: { status: "none" } });

  useEffect(() => {
    if (!versionId) return;
    let cancelled = false;
    void (async () => {
      try {
        const rows = await unwrapResponse(
          await sidakClient["rule-versions"][":id"].indicators.$get({
            param: { id: versionId },
          }),
        );
        if (!cancelled)
          setState({
            id: versionId,
            value: {
              status: "ready",
              indicators: (rows as QARuleIndicator[]) ?? [],
            },
          });
      } catch (e) {
        if (!cancelled)
          setState({
            id: versionId,
            value: {
              status: "error",
              message: e instanceof Error ? e.message : "Terjadi kesalahan",
            },
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [versionId]);

  if (!versionId) return { status: "none" };
  return state.id === versionId ? state.value : { status: "loading" };
}
