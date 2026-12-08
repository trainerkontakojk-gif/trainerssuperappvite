import type { SidakAgentForecastEntry } from "@trainers/types";
import { cn } from "cn";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import QaStatePanel from "../QaStatePanel";
import { FORECAST_STATUS, type ForecastStatusKey } from "../forecast-status";
import AgentRow from "./AgentRow";

export interface ForecastAgentGroup {
  status: ForecastStatusKey;
  entries: SidakAgentForecastEntry[];
  emptyMessage: string;
}

/** Satu tab per status agen; daftar penuh di panel, tanpa area gulir dalam. */
export default function ForecastAgentTabs({
  groups,
  showAgentContext,
}: {
  groups: ForecastAgentGroup[];
  showAgentContext: boolean;
}) {
  const first = groups[0];
  if (!first) return null;

  return (
    <Tabs defaultValue={first.status}>
      <TabsList
        variant="line"
        activateOnFocus
        aria-label="Status agen"
        className="w-full justify-start overflow-x-auto border-b border-border"
      >
        {groups.map(({ status, entries }) => {
          const meta = FORECAST_STATUS[status];
          return (
            <TabsTrigger
              key={status}
              value={status}
              className="h-[44px] flex-none px-3 group-data-[orientation=horizontal]/tabs:after:bottom-0"
            >
              <span
                aria-hidden="true"
                data-testid="forecast-tab-dot"
                className={cn("size-2.5 shrink-0 rounded-full", meta.dotClass)}
              />
              <span className={cn("font-semibold", meta.textClass)}>
                {meta.label}
              </span>
              <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">
                {entries.length}
              </span>
            </TabsTrigger>
          );
        })}
      </TabsList>

      {groups.map(({ status, entries, emptyMessage }) => (
        <TabsContent key={status} value={status} className="pt-3">
          <p className="text-xs text-muted-foreground">
            {FORECAST_STATUS[status].groupHint}
          </p>
          {entries.length === 0 ? (
            <div className="flex min-h-48 items-center p-3">
              <QaStatePanel
                type="empty"
                compact
                title={emptyMessage}
                description="Filter yang dipilih belum menghasilkan cukup sinyal untuk kelompok ini."
              />
            </div>
          ) : (
            <div className="mt-2 divide-y divide-border">
              {entries.map((entry) => (
                <AgentRow
                  key={entry.agentId}
                  entry={entry}
                  showContext={showAgentContext}
                />
              ))}
            </div>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
