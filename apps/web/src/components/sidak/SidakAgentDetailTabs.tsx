import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LG_MEDIA_QUERY, useMediaQuery } from "../../hooks/useMediaQuery";
import {
  SIDAK_AGENT_DETAIL_TABS,
  type SidakAgentDetailTab,
} from "./sidak-agent-detail-tabs.constants";

interface Props {
  activeTab: SidakAgentDetailTab;
  mountedTabs: ReadonlySet<SidakAgentDetailTab>;
  onTabChange: (tab: SidakAgentDetailTab) => void;
  panels: Record<SidakAgentDetailTab, ReactNode>;
  /**
   * Cakupan data (tahun, layanan). Desktop: sebaris di kanan tab, setelah tab
   * dalam urutan fokus. Layar sempit: di atas tab, keduanya menempel saat
   * digulir.
   */
  scope?: ReactNode;
  /** Jumlah isi tab (mis. temuan), ditulis setelah label tab. */
  counts?: Partial<Record<SidakAgentDetailTab, number>>;
  /** Tampilkan tab khusus staf (mis. Matriks). */
  showStaffTabs?: boolean;
}

export default function SidakAgentDetailTabs({
  activeTab,
  mountedTabs,
  onTabChange,
  panels,
  scope,
  counts,
  showStaffTabs = false,
}: Props) {
  const tabs = SIDAK_AGENT_DETAIL_TABS.filter(
    (tab) => showStaffTabs || !tab.staffOnly,
  );
  const isDesktop = useMediaQuery(LG_MEDIA_QUERY);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const [focusWithinList, setFocusWithinList] = useState(false);

  useLayoutEffect(() => {
    const strip = scrollRef.current;
    const list = strip?.querySelector('[role="tablist"]');
    if (!strip || !list) return;

    const updateEdges = () => {
      const start = strip.scrollLeft > 1;
      const end = strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1;
      setEdges((previous) =>
        previous.start === start && previous.end === end ? previous : { start, end },
      );
    };

    const revealActiveTab = () => {
      const active = list.querySelector('[aria-selected="true"]');
      if (active && strip.scrollWidth > strip.clientWidth) {
        const bounds = strip.getBoundingClientRect();
        const tab = active.getBoundingClientRect();
        const inset = parseFloat(getComputedStyle(strip).scrollPaddingLeft);
        const left = tab.left - bounds.left - inset;
        const right = tab.right - bounds.right + inset;
        const delta = left < 0 ? left : Math.max(0, right);
        // Scroll only the strip, not the page or the focused element.
        if (delta !== 0) strip.scrollBy({ left: delta, behavior: "instant" });
      }
      updateEdges();
    };

    revealActiveTab();
    const observer = new ResizeObserver(revealActiveTab);
    observer.observe(strip);
    observer.observe(list);
    strip.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      observer.disconnect();
      strip.removeEventListener("scroll", updateEdges);
    };
  }, [activeTab]);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(value) => onTabChange(value as SidakAgentDetailTab)}
      className="min-w-0 flex-col"
    >
      <div className="z-20 -mx-4 border-b border-border bg-background max-lg:sticky max-lg:top-0 sm:-mx-6 lg:mx-0 lg:flex lg:items-center lg:gap-4">
        {scope && !isDesktop ? (
          <div className="px-4 pt-3 pb-1 sm:px-6">{scope}</div>
        ) : null}
        <div className="relative min-w-0 lg:flex-1">
        <div
          ref={scrollRef}
          data-scroll-x="agent-tabs"
          className="overflow-x-auto overscroll-x-contain scroll-px-4 px-4 sm:scroll-px-6 sm:px-6 lg:scroll-px-0 lg:px-0"
        >
          <TabsList
            variant="line"
            activateOnFocus={false}
            aria-label="Bagian profil agen"
            onFocus={() => setFocusWithinList(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setFocusWithinList(false);
              }
            }}
            className="flex h-auto w-max min-w-0 justify-start gap-6 p-0 any-pointer-coarse:gap-3"
          >
            {tabs.map((tab) => (
              <TabsTrigger
                key={tab.id}
                value={tab.id}
                // Base UI owns roving focus inside the list. Re-enter on selection.
                {...(!focusWithinList && { tabIndex: tab.id === activeTab ? 0 : -1 })}
                className="h-[44px] flex-none shrink-0 rounded-none px-0 text-label font-medium text-muted-foreground after:!bottom-0 after:bg-transparent after:border-b-2 after:border-solid after:border-foreground hover:text-foreground focus-visible:ring-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring data-active:text-foreground motion-reduce:transition-none any-pointer-coarse:min-h-[44px] any-pointer-coarse:min-w-[44px] any-pointer-coarse:px-2"
              >
                {tab.label}
                {counts?.[tab.id] !== undefined ? (
                  <>
                    {" "}
                    <span className="text-caption font-normal tabular-nums text-muted-foreground">
                      {counts[tab.id]}
                    </span>
                  </>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {edges.start ? (
          <span
            aria-hidden="true"
            data-testid="agent-tabs-fade-start"
            className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-linear-to-r from-background to-transparent forced-colors:hidden"
          />
        ) : null}
        {edges.end ? (
          <span
            aria-hidden="true"
            data-testid="agent-tabs-fade-end"
            className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-linear-to-l from-background to-transparent forced-colors:hidden"
          />
        ) : null}
        </div>
        {scope && isDesktop ? <div className="shrink-0">{scope}</div> : null}
      </div>

      <div className="pt-6">
        {/* Keep ID targets in the DOM without mounting content before activation. */}
        {tabs.map((tab) => (
          <TabsContent
            key={tab.id}
            value={tab.id}
            keepMounted
            className="min-w-0 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          >
            {mountedTabs.has(tab.id) ? panels[tab.id] : null}
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
