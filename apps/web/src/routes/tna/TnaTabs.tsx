import { Link } from "@tanstack/react-router";
import { useNavBadge } from "../../components/layout/nav-badges";
import type { EfekReportSearch } from "../../router";

/**
 * TNA views: coaching priority per agent, the needs/plans analysis, completed plan results (phase 6),
 * EFEK (training effectiveness), and the program catalog (phase 5).
 * `efekSearch` keeps the report filters (window, team, proper input mode)
 * when the EFEK tab leads back from a program detail.
 */
export function TnaTabs({
  current,
  efekSearch,
}: {
  current: "agen" | "kebutuhan" | "hasil" | "efek" | "katalog";
  efekSearch?: EfekReportSearch;
}) {
  const due = useNavBadge("tna");
  const tabs = [
    { id: "agen", to: "/tna", label: "Prioritas agen" },
    { id: "kebutuhan", to: "/tna/kelas", label: "Kebutuhan pelatihan" },
    { id: "hasil", to: "/tna/hasil", label: "Hasil rencana" },
    { id: "efek", to: "/tna/efek", label: "EFEK" },
    { id: "katalog", to: "/tna/katalog", label: "Katalog program" },
  ] as const;
  return (
    <nav
      aria-label="Bagian TNA"
      className="flex flex-wrap gap-1 border-b border-border"
    >
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          to={tab.to}
          search={(tab.id === "efek" ? efekSearch : undefined) as never}
          activeOptions={{ exact: true, includeSearch: false }}
          aria-current={tab.id === current ? "page" : undefined}
          className={`-mb-px inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap border-b-2 px-2 text-label focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground sm:px-3 ${
            tab.id === current
              ? "border-foreground font-semibold text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          {tab.label}
          {tab.id === "kebutuhan" && due && (
            <span className="ml-1.5 font-semibold tabular-nums text-foreground">
              <span aria-hidden="true">{due.count}</span>
              <span className="sr-only">, {due.label}</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
