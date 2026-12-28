import { Link } from "@tanstack/react-router";
import type { Capability } from "@trainers/types";
import {
  ChartLine,
  Grid3x3,
  Trophy,
  UserSearch,
  Users,
  type LucideIcon,
} from "lucide-react";
import { isCapabilityAllowed } from "../../../lib/app-config";

const SHORTCUTS: {
  label: string;
  href: string;
  icon: LucideIcon;
  capability: Capability;
}[] = [
  {
    label: "Performa agen",
    href: "/sidak/agents",
    icon: UserSearch,
    capability: "sidak.read",
  },
  {
    label: "Ranking agen",
    href: "/sidak/ranking",
    icon: Trophy,
    capability: "sidak.read",
  },
  {
    label: "Forecast",
    href: "/sidak/forecast",
    icon: ChartLine,
    capability: "sidak.read",
  },
  {
    label: "Heatmap",
    href: "/sidak/heatmap",
    icon: Grid3x3,
    capability: "sidak.view",
  },
  {
    label: "Profil tim",
    href: "/profiler",
    icon: Users,
    capability: "profiler.landing",
  },
];

/** Tujuan kerja yang belum tersedia sebagai aksi di kepala Beranda. */
export function Shortcuts({
  role,
  primaryHref,
}: {
  role: string | null | undefined;
  primaryHref: string;
}) {
  const items = SHORTCUTS.filter(
    (item) =>
      item.href !== primaryHref && isCapabilityAllowed(role, item.capability),
  );
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="home-shortcuts-title" className="home-section">
      <div className="home-section-head home-section-head-row">
        <h2 id="home-shortcuts-title" className="home-section-title">
          Pintasan
        </h2>
      </div>
      <ul className="home-rows">
        {items.map((item) => (
          <li key={item.href}>
            <Link to={item.href as any} className="home-shortcut">
              <item.icon className="home-shortcut-icon" aria-hidden="true" />
              <span className="min-w-0 text-label font-medium text-fg underline underline-offset-[3px]">
                {item.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
