import { useEffect, useReducer } from "react";
import type { TelefunTinyAsrPolicy, TelefunLivePolicy } from "@trainers/types";
import { SettingsSwitch } from "../../../../components/settings/SettingsSwitch";
import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { aiClient, unwrapResponse } from "../../../../lib/api";
import { formatTelefunDate } from "../../utils/reviewDisplay";

const tinyClient = aiClient["monitoring/telefun-tinyasr-policy"];
type Policy = TelefunLivePolicy | TelefunTinyAsrPolicy;
const policyClient = aiClient["monitoring/telefun-live-policy"];

type State =
  | { status: "loading" | "loadFailed" }
  | { status: "ready" | "saving" | "saveFailed"; policy: Policy };

type Action =
  | { type: "reload" | "loadFailed" | "save" | "saveFailed" }
  | { type: "resolved"; policy: Policy };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "reload":
      return { status: "loading" };
    case "loadFailed":
      return { status: "loadFailed" };
    case "resolved":
      return { status: "ready", policy: action.policy };
    case "save":
      return "policy" in state ? { ...state, status: "saving" } : state;
    case "saveFailed":
      return "policy" in state ? { ...state, status: "saveFailed" } : state;
  }
}

export function TelefunLivePolicySwitch({ tiny = false }: { tiny?: boolean }) {
  const label = tiny
    ? "Penyempurnaan transkrip"
    : "Pangkas konteks panggilan panjang";
  const [state, dispatch] = useReducer(reducer, { status: "loading" });
  const { status } = state;
  const policy = "policy" in state ? state.policy : null;

  useEffect(() => {
    if (status !== "loading") return;
    let active = true;
    void (
      tiny
        ? tinyClient.$get().then(unwrapResponse)
        : policyClient.$get().then(unwrapResponse)
    ).then(
      (policy) => {
        if (active) dispatch({ type: "resolved", policy });
      },
      () => {
        if (active) dispatch({ type: "loadFailed" });
      },
    );
    return () => {
      active = false;
    };
  }, [status, tiny]);

  async function save(contextCompressionEnabled: boolean) {
    if (!policy || status === "saving") return;
    dispatch({ type: "save" });
    try {
      const policy = tiny
        ? await unwrapResponse(
            await tinyClient.$put({
              json: { enabled: contextCompressionEnabled },
            }),
          )
        : await unwrapResponse(
            await policyClient.$put({ json: { contextCompressionEnabled } }),
          );
      dispatch({ type: "resolved", policy });
    } catch {
      dispatch({ type: "saveFailed" });
    }
  }

  return (
    <section className="flex items-start justify-between gap-4">
      <div className="min-w-0 max-w-[60ch] space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-h3 font-semibold text-foreground">{label}</h3>
          {!tiny && <Badge variant="outline">Khusus Gemini Live</Badge>}
        </div>
        <p className="text-label leading-5 text-fg2">
          {tiny ? (
            "TinyASR membandingkan ucapan agen dengan transkrip setelah setiap panggilan baru. Selama uji coba, nilai dan transkrip asli tetap sama."
          ) : (
            <>
              Mengurangi biaya panggilan panjang dengan membuang bagian
              percakapan paling awal dari ingatan konsumen. Berlaku mulai
              panggilan berikutnya untuk semua user.
            </>
          )}
        </p>
        {policy?.updatedAt && (
          <p className="text-label leading-5 text-fg2">
            Terakhir diubah
            {policy.updatedByName ? ` ${policy.updatedByName}` : ""}
            {", "}
            {formatTelefunDate(policy.updatedAt)} WIB
          </p>
        )}
        <p role="status" className="text-label leading-5 text-fg2 empty:hidden">
          {status === "loading" && "Memuat pengaturan…"}
          {status === "saving" && "Menyimpan perubahan…"}
        </p>
        {status === "loadFailed" && (
          <>
            <p
              role="alert"
              className="text-label leading-5 text-destructive-text"
            >
              Gagal memuat pengaturan {label}.
            </p>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => dispatch({ type: "reload" })}
            >
              Muat ulang
            </Button>
          </>
        )}
        {status === "saveFailed" && (
          <p
            role="alert"
            className="text-label leading-5 text-destructive-text"
          >
            Gagal menyimpan perubahan. Coba tekan sakelar lagi.
          </p>
        )}
      </div>
      {policy && (
        <SettingsSwitch
          label={label}
          checked={
            "enabled" in policy
              ? policy.enabled
              : policy.contextCompressionEnabled
          }
          disabled={status === "saving"}
          onCheckedChange={save}
        />
      )}
    </section>
  );
}
