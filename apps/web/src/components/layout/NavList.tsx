import { Link, useRouterState } from "@tanstack/react-router";
import { Tooltip } from "@base-ui/react/tooltip";
import { ChevronDown, Settings } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../ui/collapsible";
import type { NavGroup, NavItem, NavModel } from "./nav-config";
import { useNavBadge } from "./nav-badges";
import { NavBadgeMark } from "./NavBadgeMark";

interface NavListProps {
  model: NavModel;
  pathname: string;
  /** Mencegah id ganda bila sidebar dan drawer dirender bersamaan. */
  idPrefix: string;
  /** Mode rail: label disembunyikan secara visual dan tooltip aktif. */
  collapsed?: boolean;
  onNavigate?: () => void;
}

function domId(...parts: string[]) {
  return parts.join("-").replace(/[^a-zA-Z0-9_-]/g, "");
}

/**
 * Administrasi dilipat menjadi satu baris seperti SIDAK supaya menu utama muat
 * di laptop pendek. Satu halaman saja (leader: Monitoring) tetap tampil
 * langsung.
 */
function foldAdministration(group: NavGroup): NavItem | null {
  if (group.id !== "administrasi" || group.items.length < 2) return null;
  return {
    id: group.id,
    label: group.label,
    description: "Pengguna & akses",
    href: "",
    icon: Settings,
    children: group.items.map(({ href, label }) => ({ to: href, label })),
  };
}

function isInSection(item: NavItem, pathname: string) {
  return [item.href, ...(item.children ?? []).map((child) => child.to)].some(
    (path) => path && (pathname === path || pathname.startsWith(`${path}/`)),
  );
}

/**
 * Daftar navigasi bersama untuk sidebar dan drawer ponsel. Isinya selalu dari
 * `buildNavModel`; komponen ini hanya merender.
 */
export function NavList({
  model,
  pathname,
  idPrefix,
  collapsed = false,
  onNavigate,
}: NavListProps) {
  const groups = model.groups.map((group) => {
    const folded = collapsed ? null : foldAdministration(group);
    return { ...group, folded, items: folded ? [folded] : group.items };
  });
  const currentSection = groups
    .flatMap((group) => group.items)
    .find((item) => item.children?.length && isInSection(item, pathname))?.id;
  // Hanya satu grup yang terbuka supaya daftar tetap pendek.
  const [openId, setOpenId] = useState(currentSection);

  // Terbuka otomatis saat masuk ke salah satu halamannya.
  useEffect(() => {
    if (currentSection) setOpenId(currentSection);
  }, [currentSection]);

  return (
    <Tooltip.Provider delay={150}>
      {groups.map((group) => (
        <div
          key={group.id}
          className="nav-group"
          data-folded={group.folded ? "" : undefined}
        >
          {group.id !== "beranda" && !group.folded && (
            <p className="nav-group-label">{group.label}</p>
          )}
          {group.items.map((item) =>
            item.children && item.children.length > 0 && !collapsed ? (
              <NavGroupItem
                key={item.id}
                item={item}
                inSection={item.id === currentSection}
                open={item.id === openId}
                onOpenChange={(open) => setOpenId(open ? item.id : undefined)}
                idPrefix={idPrefix}
                onNavigate={onNavigate}
              />
            ) : (
              <NavLinkItem
                key={item.id}
                item={item}
                idPrefix={idPrefix}
                collapsed={collapsed}
                onClick={() => onNavigate?.()}
              />
            ),
          )}
        </div>
      ))}
    </Tooltip.Provider>
  );
}

function NavItemContent({
  item,
  descriptionId,
}: {
  item: NavItem;
  descriptionId: string;
}) {
  const badge = useNavBadge(item.id);
  return (
    <>
      <item.icon className="nav-icon" aria-hidden="true" />
      <span className="nav-label">
        <span className="nav-name">{item.label}</span>
        {item.description && (
          // `aria-hidden` menjaga nama aksesibel tetap label saja; teks ini
          // tetap terbaca sebagai deskripsi lewat `aria-describedby`.
          <span className="nav-sub" id={descriptionId} aria-hidden="true">
            {item.description}
          </span>
        )}
      </span>
      <NavBadgeMark badge={badge} />
    </>
  );
}

function NavLinkItem({
  item,
  idPrefix,
  collapsed,
  onClick,
}: {
  item: NavItem;
  idPrefix: string;
  collapsed: boolean;
  onClick: (event: MouseEvent) => void;
}) {
  const descriptionId = domId(idPrefix, "desc", item.id);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const prefixActive =
    Boolean(item.activePrefix) &&
    pathname.startsWith(`${item.activePrefix}/`);
  const link = (
    <Link
      to={item.href as any}
      activeOptions={{ exact: item.id === "dashboard" }}
      data-current={prefixActive || undefined}
      className="nav-item"
      style={{ "--mc": item.moduleColor } as CSSProperties}
      aria-describedby={item.description ? descriptionId : undefined}
      onClick={onClick}
    />
  );

  return (
    <Tooltip.Root disabled={!collapsed}>
      <Tooltip.Trigger render={link}>
        <NavItemContent item={item} descriptionId={descriptionId} />
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Positioner side="right" sideOffset={8} className="z-50">
          <Tooltip.Popup className="nav-tooltip" data-slot="rail-tooltip">
            {item.label}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function NavGroupItem({
  item,
  inSection,
  open,
  onOpenChange,
  idPrefix,
  onNavigate,
}: {
  item: NavItem;
  inSection: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  idPrefix: string;
  onNavigate?: () => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  // Di layar pendek grup yang baru dibuka bisa berada di bawah tepi menu.
  useEffect(() => {
    if (open) listRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [open]);

  const descriptionId = domId(idPrefix, "desc", item.id);

  return (
    <Collapsible open={open} onOpenChange={onOpenChange}>
      <CollapsibleTrigger
        className="nav-item"
        data-current={inSection || undefined}
        style={{ "--mc": item.moduleColor } as CSSProperties}
        aria-describedby={item.description ? descriptionId : undefined}
      >
        <NavItemContent item={item} descriptionId={descriptionId} />
        <ChevronDown className="nav-chevron" aria-hidden="true" />
      </CollapsibleTrigger>
      <CollapsibleContent ref={listRef} className="nav-sub-list">
        {item.children?.map((child) => (
          <Link
            key={child.to}
            to={child.to as any}
            activeOptions={{ exact: Boolean(child.exactMatch) }}
            className="nav-sub-item"
            onClick={() => onNavigate?.()}
          >
            {child.label}
          </Link>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
