import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link } from "@tanstack/react-router";
import {
  SIDAK_TIME_SOURCE,
  type ServiceType,
  type SidakHeatmapResponse,
} from "@trainers/types";
import {
  Tabs,
  TabsContent,
  TabsIndicator,
  TabsList,
  TabsTrigger,
} from "@/components/ui/tabs";
import { getErrorMessage } from "../../lib/api";
import { fetchSidakHeatmap } from "../../lib/sidak-heatmap-client";
import {
  buildHeatmapInsights,
  formatInsightDateLong,
  MONTH_SHORT,
} from "./heatmap-insights";
import SidakDashboardPanel, { panelLinkClass } from "./SidakDashboardPanel";
import { SidakWeekdayBars } from "./SidakWeekdayBars";
import { CountUp } from "../motion/CountUp";
import { SidakHeatmapTimeProfile } from "./SidakHeatmapTimeProfile";

interface Props {
  year: number;
  serviceType?: ServiceType;
  serviceLabel: string;
  folderId: string | null;
  folderLabel: string;
  startMonth: number | null;
  endMonth: number | null;
  /** "Semua layanan": baris jam per layanan memilih layanan itu. */
  onSelectService?: (service: ServiceType) => void;
}

type TimeTab = "hari" | "jam" | "durasi";
const TAB_LABELS: Record<TimeTab, string> = {
  hari: "Per hari",
  jam: "Per jam",
  durasi: "Durasi panggilan",
};

/**
 * Tab yang punya arti untuk layanan ini (`SIDAK_TIME_SOURCE`): Call memakai
 * durasi, Chat/Pencatatan/SLIK memakai jam, Email/CSO/BKO hanya per hari.
 * "Semua layanan" memakai jam per layanan plus durasi Call.
 */
function tabsFor(serviceType?: ServiceType): TimeTab[] {
  if (!serviceType) return ["hari", "jam", "durasi"];
  const kind = SIDAK_TIME_SOURCE[serviceType].kind;
  return kind === "jam"
    ? ["hari", "jam"]
    : kind === "durasi"
      ? ["hari", "durasi"]
      : ["hari"];
}

const INTEGER = new Intl.NumberFormat("id-ID");
const DECIMAL = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const PERCENT = new Intl.NumberFormat("id-ID", {
  style: "percent",
  maximumFractionDigits: 0,
});

export default function SidakDashboardHeatmap({
  year,
  serviceType,
  serviceLabel,
  folderId,
  folderLabel,
  startMonth,
  endMonth,
  onSelectService,
}: Props) {
  const tabs = tabsFor(serviceType);
  const [chosenTab, setChosenTab] = useState<TimeTab>("hari");
  // Tab yang tidak ada untuk layanan baru jatuh kembali ke per hari.
  const tab = tabs.includes(chosenTab) ? chosenTab : "hari";
  const source = serviceType ? SIDAK_TIME_SOURCE[serviceType] : null;
  const [data, setData] = useState<SidakHeatmapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const generationRef = useRef(0);

  const load = useCallback(async () => {
    const generation = ++generationRef.current;
    setLoading(true);
    setError(null);

    try {
      const response = await fetchSidakHeatmap({
        mode: "agent",
        year,
        countBy: "parameter",
        serviceType,
        folderIds: folderId ? [folderId] : undefined,
        startMonth: startMonth ?? undefined,
        endMonth: endMonth ?? undefined,
      });
      if (generation === generationRef.current) setData(response);
    } catch (cause) {
      if (generation === generationRef.current) {
        setError(getErrorMessage(cause, "Gagal memuat heatmap."));
      }
    } finally {
      if (generation === generationRef.current) setLoading(false);
    }
  }, [year, serviceType, folderId, startMonth, endMonth]);

  useEffect(() => {
    void load();
    return () => {
      generationRef.current += 1;
    };
  }, [load]);

  const insights = useMemo(
    () => (data ? buildHeatmapInsights(data.days) : null),
    [data],
  );
  const weekdayTotals = insights?.weekdayTotals ?? new Array<number>(7).fill(0);
  const weekendTotal = weekdayTotals[5]! + weekdayTotals[6]!;
  const monthRange =
    startMonth && endMonth
      ? startMonth === endMonth
        ? `${MONTH_SHORT[startMonth - 1]} ${year}`
        : `${MONTH_SHORT[startMonth - 1]}–${MONTH_SHORT[endMonth - 1]} ${year}`
      : String(year);

  function renderTimeProfile(view: "jam" | "durasi"): ReactNode {
    return (
      <SidakHeatmapTimeProfile
        bare
        view={view}
        year={year}
        countBy="parameter"
        serviceType={serviceType}
        folderIds={folderId ? [folderId] : undefined}
        startMonth={startMonth ?? undefined}
        endMonth={endMonth ?? undefined}
        onSelectService={onSelectService}
      />
    );
  }

  function renderDays(): ReactNode {
    return (
      <>
        {loading ? (
          <div aria-live="polite" data-testid="dashboard-heatmap-loading">
            <p className="sr-only">Memuat pola harian…</p>
            <div className="flex h-28 items-end gap-1.5 motion-safe:animate-pulse">
              {weekdayTotals.map((_, index) => (
                <div
                  key={index}
                  className="flex-1 rounded-t bg-muted"
                  style={{ height: `${30 + ((index * 37) % 60)}%` }}
                />
              ))}
            </div>
          </div>
        ) : error ? (
          <div role="alert" className="flex flex-col items-start gap-3">
            <div>
              <p className="text-label font-semibold text-foreground">
                Heatmap tidak dapat dimuat.
              </p>
              <p className="mt-1 text-label text-muted-foreground">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex min-h-[44px] max-w-full items-center justify-center rounded-md border border-border px-4 py-2 text-label font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Coba muat ulang heatmap
            </button>
          </div>
        ) : insights?.busiestDay ? (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-label text-fg2">
                <span className="font-outfit text-[1.75rem] leading-none font-bold tracking-[-0.03em] text-foreground tabular-nums">
                  <CountUp value={insights.total} />
                </span>{" "}
                temuan pada rentang ini
              </p>
              <p className="text-label text-foreground">
                <span className="font-semibold">Puncak:</span>{" "}
                {formatInsightDateLong(insights.busiestDay.date)} ·{" "}
                {INTEGER.format(insights.busiestDay.count)} temuan
              </p>
            </div>
            <div className="mt-5 flex min-h-0 flex-1 flex-col">
              <SidakWeekdayBars totals={weekdayTotals} year={year} />
            </div>
            <ul
              aria-label="Statistik pola harian"
              className="mt-4 grid grid-cols-3 gap-3 border-t border-border pt-4"
            >
              {(
                [
                  {
                    label: "Hari dengan temuan",
                    value: `${INTEGER.format(insights.activeDays)} hari`,
                  },
                  {
                    label: "Rata-rata per hari aktif",
                    value: `${DECIMAL.format(insights.averagePerActiveDay ?? 0)} temuan`,
                  },
                  {
                    label: "Porsi akhir pekan",
                    value: PERCENT.format(weekendTotal / insights.total),
                    detail: `${INTEGER.format(weekendTotal)} dari ${INTEGER.format(insights.total)} temuan`,
                  },
                ] as { label: string; value: string; detail?: string }[]
              ).map((stat) => (
                <li key={stat.label} className="min-w-0">
                  <p className="text-caption leading-4 text-muted-foreground">
                    {stat.label}
                  </p>
                  <p className="mt-1 text-label font-semibold text-foreground tabular-nums">
                    {stat.value}
                  </p>
                  {stat.detail && (
                    <p className="mt-0.5 text-caption leading-4 text-muted-foreground tabular-nums">
                      {stat.detail}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="py-6 text-label text-muted-foreground">
            Belum ada temuan pada rentang ini.
          </p>
        )}
        <p className="mt-auto pt-4 text-caption leading-5 text-muted-foreground">
          Volume temuan, bukan rate · persentase bar = porsi hari itu dari total
          Senin–Minggu · filter tim dan bulan serta cakupan akses akun tetap
          berlaku.
        </p>
      </>
    );
  }

  return (
    <SidakDashboardPanel
      id="sidak-dashboard-heatmap-title"
      title="Kapan temuan terjadi"
      description={`${serviceLabel} · ${folderId ? folderLabel : "Semua tim"} · ${monthRange} · per tanggal layanan`}
      busy={tab === "hari" && loading}
      action={
        <Link to="/sidak/heatmap" className={panelLinkClass}>
          Lihat kalender lengkap
        </Link>
      }
    >
      <Tabs
        value={tab}
        onValueChange={(next) =>
          setChosenTab(tabs.find((key) => key === next) ?? "hari")
        }
        className="flex-1 gap-4"
      >
        <TabsList
          variant="line"
          aria-label="Tampilan waktu temuan"
          className="relative w-full justify-start overflow-x-auto border-b border-border px-0.5 py-1"
        >
          {tabs.map((key) => (
            <TabsTrigger
              key={key}
              value={key}
              className="h-[44px] flex-none rounded-md px-3 text-muted-foreground after:hidden hover:bg-muted hover:text-foreground data-active:text-foreground"
            >
              {TAB_LABELS[key]}
            </TabsTrigger>
          ))}
          <TabsIndicator />
        </TabsList>
        <TabsContent value="hari" className="motion-panel flex flex-col">
          {renderDays()}
        </TabsContent>
        {tabs.includes("jam") && (
          <TabsContent value="jam" className="motion-panel">
            {renderTimeProfile("jam")}
          </TabsContent>
        )}
        {tabs.includes("durasi") && (
          <TabsContent value="durasi" className="motion-panel">
            {renderTimeProfile("durasi")}
          </TabsContent>
        )}
      </Tabs>
      {source?.kind === "none" && (
        <p className="mt-3 text-caption leading-5 text-muted-foreground">
          Jam dan durasi tidak dianalisis untuk layanan ini: {source.reason}.
        </p>
      )}
    </SidakDashboardPanel>
  );
}
