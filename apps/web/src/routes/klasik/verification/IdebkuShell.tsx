import type { ReactNode, Ref } from "react";
import {
  ChevronDown,
  ChevronRight,
  Clock,
  FileCheck,
  FileText,
  Footprints,
  Funnel,
  House,
  Settings,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { focusClass, plainButtonClass } from "./idebkuStyles";

/** Menu yang tidak dipakai latihan: terlihat di tempatnya, tetapi nonaktif. */
function DisabledItem({
  icon: Icon,
  label,
  hasChildren,
}: {
  icon: LucideIcon;
  label: string;
  hasChildren?: boolean;
}) {
  return (
    <button
      type="button"
      disabled
      className="flex min-h-[39px] w-full cursor-not-allowed items-center gap-4 px-5 text-left text-(--idebku-disabled)"
    >
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
      {hasChildren && (
        <ChevronRight aria-hidden="true" className="ml-auto size-3.5" />
      )}
    </button>
  );
}

/** Antrean di "Verifikasi Dokumen"; yang tidak dipakai latihan nonaktif. */
export interface VerificationServices {
  active: "online" | "walk-in";
  onOnline?: () => void;
  onWalkin?: () => void;
}
const serviceItems = ({ active, onOnline, onWalkin }: VerificationServices) => [
  { label: "Layanan Online", current: active === "online", open: onOnline },
  { label: "Layanan Walk In", current: active === "walk-in", open: onWalkin },
];

/** Menu iDebKu dengan "Verifikasi Dokumen" terbuka. */
function SideMenu({ services }: { services: VerificationServices }) {
  return (
    <nav
      aria-label="Menu latihan iDebKu"
      className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-(--idebku-menu) font-display text-caption text-foreground lg:flex"
    >
      <p className="flex min-h-[58px] items-center bg-surface-elevated px-5 text-h3 font-medium">
        <span className="text-(--idebku-line)">Latihan</span>&nbsp;
        <span className="text-(--idebku-brand)">iDebKu</span>
      </p>
      <div className="py-4">
        <DisabledItem icon={House} label="Beranda" />
        <DisabledItem icon={Footprints} label="Layanan Walk In" />
        <DisabledItem icon={Settings} label="Administrasi" hasChildren />
        <DisabledItem icon={Users} label="Pengelolaan Pengguna" hasChildren />
        <p className="flex min-h-[39px] items-center gap-4 px-5">
          <FileCheck aria-hidden="true" className="size-4 shrink-0" />
          Verifikasi Dokumen
          <ChevronDown aria-hidden="true" className="ml-auto size-3.5" />
        </p>
        {serviceItems(services).map(({ label, current, open }) => (
          <button
            key={label}
            type="button"
            aria-current={current ? "page" : undefined}
            disabled={!open}
            onClick={open}
            className={cn(
              "flex min-h-[36px] w-full cursor-pointer items-center pl-12 text-left disabled:cursor-not-allowed disabled:text-(--idebku-disabled)",
              focusClass,
              current && "bg-surface-elevated font-medium",
            )}
          >
            {label}
          </button>
        ))}
        <DisabledItem icon={FileText} label="Proses iDeb" />
        <DisabledItem icon={Clock} label="Monitoring Layanan" hasChildren />
      </div>
    </nav>
  );
}

/** Kerangka layar latihan yang meniru susunan iDebKu, tanpa logo resminya. */
export function IdebkuShell({
  title,
  crumbs,
  action,
  headingRef,
  participantName,
  services,
  onExit,
  children,
}: {
  title: string;
  crumbs: readonly string[];
  action: ReactNode;
  headingRef: Ref<HTMLHeadingElement>;
  participantName: string | null;
  services: VerificationServices;
  onExit: () => void;
  children: ReactNode;
}) {
  return (
    <div className="idebku min-h-full bg-background font-sans text-foreground lg:grid lg:grid-cols-[234px_minmax(0,1fr)]">
      <SideMenu services={services} />
      <div className="flex min-h-dvh min-w-0 flex-col">
        <div className="flex min-h-[58px] items-center gap-3 border-b border-border bg-surface-elevated px-4 sm:px-6">
          <span className="rounded-[3px] bg-surface px-3 py-2 font-display text-caption font-medium">
            iDebKu
          </span>
          <span className="min-w-0 flex-1 truncate text-right text-caption text-fg2">
            {participantName ?? "Diri sendiri"}
          </span>
          <button type="button" onClick={onExit} className={plainButtonClass}>
            Selesai latihan
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-surface-elevated px-4 py-2.5 shadow-sm sm:px-6">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-body font-medium tracking-normal outline-none"
          >
            {title}
          </h1>
          <p className="hidden flex-1 font-display text-caption text-fg3 sm:block">
            {crumbs.join(" • ")}
          </p>
          <div className="ml-auto">{action}</div>
        </div>
        <div className="flex flex-1 flex-col gap-6 px-3 py-6 sm:px-6">
          {/* Menu samping tidak tampil di HP. */}
          {services.onOnline && services.onWalkin && (
            <nav
              aria-label="Pilih layanan"
              className="grid grid-cols-2 gap-2 lg:hidden"
            >
              {serviceItems(services).map(({ label, current, open }) => (
                <button
                  key={label}
                  type="button"
                  aria-current={current ? "page" : undefined}
                  onClick={open}
                  className={cn(
                    plainButtonClass,
                    current && "border-(--idebku-line) font-semibold",
                  )}
                >
                  {label}
                </button>
              ))}
            </nav>
          )}
          {children}
        </div>
        <p className="px-4 pb-4 font-display text-caption text-fg2 sm:px-6">
          Layar latihan KLASIK, bukan aplikasi iDebKu. Keputusan tersimpan di
          Riwayat latihan.
        </p>
      </div>
    </div>
  );
}

/** Kaki tabel iDebKu; hanya tampilan karena datanya selalu satu halaman. */
export function TableFooter({ total }: { total: number }) {
  return (
    <div aria-hidden="true" className="text-caption text-fg2">
      <p className="flex items-center gap-2 border border-t-0 border-border px-2 py-2.5">
        <Funnel className="size-3.5 fill-current" />
        Pencarian lanjutan
      </p>
      <p className="mt-2 flex items-center justify-between gap-3">
        <span className="flex w-16 items-center justify-between rounded-[3px] border border-border px-2 py-1.5">
          20 <ChevronDown className="size-3.5" />
        </span>
        <span>
          Halaman{" "}
          <span className="mx-1 rounded-[3px] border border-border px-2 py-1.5">
            1
          </span>{" "}
          dari 1 ({total} Data)
        </span>
      </p>
    </div>
  );
}
