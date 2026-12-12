import type { ReactNode } from "react";
import { pageTitleClass } from "./page-header";

/**
 * Halaman sistem (404, 403): kode besar abu sebagai penanda, judul `h1` 28px,
 * satu kalimat, lalu aksi dengan satu tombol utama hitam (mockup "judul dan
 * pesan galat seragam", disetujui Fajar 2026-12-12).
 */
export function SystemPage({
  code,
  title,
  description,
  actions,
}: {
  code: string;
  title: string;
  description: string;
  actions: ReactNode;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-4">
      <div className="w-full max-w-md text-center">
        <p
          aria-hidden="true"
          className="font-display text-[56px] font-extrabold leading-none tracking-[-0.03em] text-muted-foreground"
        >
          {code}
        </p>
        <h1 className={`${pageTitleClass} mt-3`}>{title}</h1>
        <p className="mx-auto mt-2 max-w-[46ch] text-body text-fg2">
          {description}
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {actions}
        </div>
      </div>
    </div>
  );
}
