import { useEffect, useId, useState } from "react";
import type { RuleVersion } from "@trainers/types";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SCORING_MODE_LABEL } from "../constants";
import { useCategoryWeightDraft } from "../hooks/useCategoryWeightDraft";

interface CategoryWeightsSectionProps {
  version: RuleVersion;
  isDraft: boolean;
  save: (versionId: string, nonCriticalPercent: number) => Promise<void>;
}

const ease = "duration-150 ease-out motion-reduce:transition-none";

/** Bilah Non-critical | Critical. Label di atas bilah agar tidak terpotong di 0% atau 100%. */
function SplitBar({
  nonCritical,
  children,
}: {
  nonCritical: number;
  children?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex justify-between gap-4 text-body font-medium text-foreground tabular-nums">
        <span>Non-critical {nonCritical}%</span>
        <span>Critical {100 - nonCritical}%</span>
      </div>
      <div className="relative flex h-[44px] overflow-hidden rounded-[10px] border border-border has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
        <div
          aria-hidden="true"
          className={cn("bg-chart-blue/15 transition-[flex-basis]", ease)}
          style={{ flexBasis: `${nonCritical}%` }}
        />
        <div aria-hidden="true" className="flex-1 bg-chart-red/15" />
        {children}
      </div>
    </div>
  );
}

/**
 * Bobot kategori. Bilah bisa digeser dan angka bisa diketik hanya di draft
 * berbobot; perubahan disimpan sekali per commit (lihat `useCategoryWeightDraft`).
 */
export function CategoryWeightsSection({
  version,
  isDraft,
  save,
}: CategoryWeightsSectionProps) {
  const serverPercent = Math.round(version.non_critical_weight * 100);
  const { value, status, error, change, commit } = useCategoryWeightDraft({
    versionId: version.id,
    serverPercent,
    save,
  });
  const usesCategories = version.scoring_mode !== "no_category";
  const editable = isDraft && usesCategories;
  const shown = editable ? value : serverPercent;

  const sliderId = useId();
  const numberId = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  return (
    <section aria-labelledby="bobot-kategori-heading" className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3
          id="bobot-kategori-heading"
          className="font-display text-h3 font-bold tracking-tight text-foreground"
        >
          Bobot kategori
        </h3>
        <p className="text-label text-muted-foreground">
          Mode penilaian: {SCORING_MODE_LABEL[version.scoring_mode]}
        </p>
      </div>

      {!usesCategories ? (
        <p className="text-body text-fg2">
          Semua parameter dinilai tanpa pembagian kategori.
        </p>
      ) : (
        <>
          <SplitBar nonCritical={shown}>
            {editable && (
              <>
                <span
                  aria-hidden="true"
                  className={cn(
                    "pointer-events-none absolute inset-y-1.5 -ml-0.5 w-1 rounded-full bg-foreground transition-[left]",
                    ease,
                  )}
                  style={{ left: `${shown}%` }}
                />
                <label htmlFor={sliderId} className="sr-only">
                  Bobot Non-critical
                </label>
                <input
                  id={sliderId}
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={value}
                  aria-valuetext={`Non-critical ${value} persen, Critical ${100 - value} persen`}
                  onChange={(e) => change(Number(e.target.value))}
                  onPointerUp={commit}
                  onBlur={commit}
                  className="absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0"
                />
              </>
            )}
          </SplitBar>

          {version.scoring_mode === "flat" && (
            <p className="text-label text-fg2">
              Mode flat menilai semua parameter bersama, jadi bobot kategori ini
              tidak mengubah skor.
            </p>
          )}

          {editable && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-label text-muted-foreground">
              <label htmlFor={numberId} className="flex items-center gap-2 text-fg2">
                Non-critical
                <Input
                  id={numberId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={5}
                  aria-label="Bobot Non-critical, angka"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 100) {
                      change(parsed);
                    }
                  }}
                  onBlur={() => {
                    setText(String(value));
                    commit();
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commit();
                  }}
                  className="!h-[44px] w-20 text-[16px] tabular-nums md:text-body"
                />
                %
              </label>
              <span>Critical otomatis sisa dari 100</span>
              <span className="min-w-[7rem]">
                {status === "saving" && <span role="status">Menyimpan…</span>}
                {status === "saved" && <span role="status">Tersimpan</span>}
              </span>
            </div>
          )}
          {editable && status === "error" && (
            <p role="alert" className="text-label text-destructive-text">
              Gagal menyimpan bobot: {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
