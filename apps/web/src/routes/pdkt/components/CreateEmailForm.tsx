import { useEffect, useState } from "react";
import type { AssignableParticipant, PdktScenario } from "@trainers/types";
import { PDKT_MAX_RECIPIENTS } from "@trainers/types";
import { SettingsDropdown } from "@/components/settings/SettingsDropdown";
import { ParticipantChecklist } from "@/components/simulation/assignment/ParticipantChecklist";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import { simulationAssignmentsApi } from "@/lib/simulation-assignments";

export function describeScenarioSource(scenario: PdktScenario): string {
  return [
    scenario.category,
    scenario.alwaysUseSampleEmail ? "Email tetap" : "Dibuat AI",
  ]
    .filter(Boolean)
    .join(" · ");
}

type ParticipantsLoad =
  | { status: "loading" }
  | { status: "failed" }
  | { status: "ready"; participants: AssignableParticipant[] };

/** Admin and trainer: one scenario, copied to the ticked participants. */
export function CreateEmailForm({
  scenarios,
  defaultRecipientIds,
  isLoading,
  onCreate,
  onClose,
  container,
}: {
  scenarios: readonly PdktScenario[];
  defaultRecipientIds: readonly string[];
  isLoading: boolean;
  onCreate: (scenario: PdktScenario, recipientIds: string[]) => void;
  onClose: () => void;
  container: HTMLElement | null;
}) {
  const [scenarioId, setScenarioId] = useState(scenarios[0]?.id ?? "");
  const [recipients, setRecipients] = useState<ReadonlySet<string>>(
    () => new Set(defaultRecipientIds),
  );
  const [load, setLoad] = useState<ParticipantsLoad>({ status: "loading" });
  const loading = load.status === "loading";
  useEffect(() => {
    if (!loading) return;
    let cancelled = false;
    simulationAssignmentsApi
      .participants()
      .then((participants) => {
        if (!cancelled) setLoad({ status: "ready", participants });
      })
      .catch(() => {
        if (!cancelled) setLoad({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [loading]);

  const scenario = scenarios.find((item) => item.id === scenarioId);
  const tooMany = recipients.size > PDKT_MAX_RECIPIENTS;
  const toggle = (id: string) =>
    setRecipients((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-2">
          <label
            htmlFor="pdkt-new-scenario"
            className="text-label font-semibold text-foreground"
          >
            Skenario
          </label>
          <SettingsDropdown
            id="pdkt-new-scenario"
            label="Skenario"
            value={scenarioId}
            options={scenarios.map(({ id, title }) => ({
              value: id,
              label: title,
            }))}
            onValueChange={setScenarioId}
            container={container}
          />
          {scenario && (
            <p className="text-caption text-fg2">
              {describeScenarioSource(scenario)}
              {/* A fixed email's summary copies its body, so it stays hidden. */}
              {!scenario.alwaysUseSampleEmail && scenario.description && (
                <span className="mt-1 line-clamp-2">
                  {scenario.description}
                </span>
              )}
            </p>
          )}
        </div>
        <section
          aria-labelledby="pdkt-new-recipients"
          className="flex flex-col gap-2"
        >
          <h3
            id="pdkt-new-recipients"
            className="text-label font-semibold text-foreground"
          >
            Untuk peserta
          </h3>
          {load.status === "ready" ? (
            <ParticipantChecklist
              id="pdkt-new"
              participants={load.participants}
              selected={recipients}
              onToggle={toggle}
              disabled={isLoading}
              container={container}
            />
          ) : load.status === "loading" ? (
            <p role="status" className="text-label text-fg2">
              Memuat peserta…
            </p>
          ) : (
            <div
              role="alert"
              className="flex items-center gap-3 text-label text-fg2"
            >
              <span>Daftar peserta belum bisa dimuat.</span>
              <Button
                type="button"
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setLoad({ status: "loading" })}
              >
                Coba lagi
              </Button>
            </div>
          )}
          <p
            role={tooMany ? "alert" : undefined}
            className="text-caption text-fg2"
          >
            {tooMany
              ? `Paling banyak ${PDKT_MAX_RECIPIENTS} peserta sekali buat.`
              : "Tanpa peserta, email hanya untuk latihan Anda sendiri."}
          </p>
        </section>
      </div>
      <DialogFooter className="mx-0 mb-0 shrink-0 flex-row items-center justify-end rounded-none border-t border-border bg-card px-5 py-4 sm:px-6">
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="min-h-[44px]"
        >
          Batal
        </Button>
        <Button
          type="button"
          disabled={isLoading || !scenario || tooMany}
          onClick={() => scenario && onCreate(scenario, [...recipients])}
          className="min-h-[44px]"
        >
          {recipients.size
            ? `Buat untuk ${recipients.size} peserta`
            : "Buat email"}
        </Button>
      </DialogFooter>
    </>
  );
}
