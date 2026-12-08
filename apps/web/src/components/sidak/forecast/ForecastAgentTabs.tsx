import type { SidakAgentForecastEntry } from "@trainers/types";
import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import QaStatePanel from "../QaStatePanel";
import { FORECAST_STATUS, type ForecastStatusKey } from "../forecast-status";
import AgentRow, { AgentRowHeader } from "./AgentRow";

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
  const [value, setValue] = useState<string | null>(first?.status ?? null);
  const listRef = useRef<HTMLDivElement>(null);

  // Geser strip (bukan halaman) agar tab aktif terlihat di layar sempit.
  useEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!list || !active) return;
    const listBox = list.getBoundingClientRect();
    const tabBox = active.getBoundingClientRect();
    if (tabBox.left < listBox.left) {
      list.scrollBy({ left: tabBox.left - listBox.left });
    } else if (tabBox.right > listBox.right) {
      list.scrollBy({ left: tabBox.right - listBox.right });
    }
  }, [value]);

  if (!first || value === null) return null;

  return (
    <Tabs value={value} onValueChange={(next) => setValue(String(next))}>
      <TabsList
        ref={listRef}
        variant="line"
        activateOnFocus
        aria-label="Status agen"
        className="w-full justify-start overflow-x-auto border-b border-border px-0.5 py-1 max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-24px),transparent)]"
      >
        {groups.map(({ status, entries }) => {
          const meta = FORECAST_STATUS[status];
          return (
            <TabsTrigger
              key={status}
              value={status}
              className="h-[44px] flex-none rounded-md px-2 text-muted-foreground hover:bg-muted hover:text-foreground data-active:text-foreground sm:px-3 group-data-[orientation=horizontal]/tabs:after:bottom-0"
            >
              <span
                aria-hidden="true"
                data-testid="forecast-tab-dot"
                className={cn("size-2.5 shrink-0 rounded-full", meta.dotClass)}
              />
              <span className="font-semibold">{meta.label}</span>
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
            <div className="mt-3">
              <AgentRowHeader />
              <div className="divide-y divide-border">
                {entries.map((entry) => (
                  <AgentRow
                    key={entry.agentId}
                    entry={entry}
                    showContext={showAgentContext}
                  />
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      ))}
    </Tabs>
  );
}
