import type { ReactNode } from "react";

interface SettingsSectionProps {
  /** `id` judul, dipakai kelompok pilihan di dalamnya sebagai `aria-labelledby`. */
  id: string;
  title: string;
  description?: ReactNode;
  /** Tombol atau saklar di kanan judul. */
  action?: ReactNode;
  children?: ReactNode;
}

/** Satu bagian di panel Pengaturan: judul, keterangan, lalu isinya. */
export function SettingsSection({
  id,
  title,
  description,
  action,
  children,
}: SettingsSectionProps) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3 max-sm:has-[>button]:flex-wrap">
        <div className="flex max-w-[60ch] flex-col gap-1">
          <h3 id={id} className="text-h3 font-semibold text-foreground">
            {title}
          </h3>
          {description && (
            <p className="text-label leading-5 text-fg2">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Garis pemisah antarbagian. */
export function SettingsDivider() {
  return <div aria-hidden="true" className="h-px bg-border" />;
}
