import { useState } from "react";
import { Plus, Check, Loader2, X, Trash2 } from "lucide-react";
import IndicatorDropdown from "./IndicatorDropdown";
import { SidakTemuanTimeField } from "./SidakTemuanTimeField";
import type { QAIndicator, ScoringMode } from "@trainers/types";
import { UNLINKED_INDICATOR_NOTE } from "../../lib/sidak-input-service";

const NILAI_OPTIONS = [
  {
    v: 0,
    sub: "Sangat Tidak Sesuai",
    label: "Sangat",
    active: "bg-destructive/15 text-destructive-text border-destructive/30",
    inactive:
      "bg-background border-border text-muted-foreground hover:bg-muted",
  },
  {
    v: 1,
    sub: "Tidak Sesuai",
    label: "Tidak",
    active: "bg-warning/15 text-warning border-warning/30",
    inactive:
      "bg-background border-border text-muted-foreground hover:bg-muted",
  },
  {
    v: 2,
    sub: "Perlu Perbaikan",
    label: "Perlu",
    active: "bg-warning/15 text-warning border-warning/30",
    inactive:
      "bg-background border-border text-muted-foreground hover:bg-muted",
  },
  {
    v: 3,
    sub: "Sesuai",
    label: "Sesuai",
    active: "bg-success/15 text-success border-success/30",
    inactive:
      "bg-background border-border text-muted-foreground hover:bg-muted",
  },
];

interface Entry {
  uid: string;
  indicator_id: string;
  nilai: number;
  ketidaksesuaian: string;
  sebaiknya: string;
}

interface Props {
  entries: Entry[];
  noTiket: string;
  tanggalLayanan: string;
  tanggalSampel: string;
  serviceTime?: { value: string; onChange: (value: string) => void };
  onSetNoTiket: (v: string) => void;
  onSetTanggalLayanan: (v: string) => void;
  onSetTanggalSampel: (v: string) => void;
  onUpdateEntry: (uid: string, patch: Record<string, any>) => void;
  onAddEntry: () => void;
  onRemoveEntry: (uid: string) => void;
  onSave: () => void;
  onCancel: () => void;
  activeIndicators: QAIndicator[];
  /** Parameter lama tanpa master: tampil, tetapi belum bisa dicatat. */
  unlinkedIndicatorIds?: ReadonlySet<string>;
  scoringMode: ScoringMode;
  serviceType: QAIndicator["service_type"];
  saving: boolean;
  previewing: boolean;
}

function newEntry(): Entry {
  return {
    uid: Math.random().toString(36).slice(2),
    indicator_id: "",
    nilai: 3,
    ketidaksesuaian: "",
    sebaiknya: "",
  };
}

export { newEntry };

export default function SidakInputManualForm({
  entries,
  noTiket,
  tanggalLayanan,
  tanggalSampel,
  serviceTime,
  onSetNoTiket,
  onSetTanggalLayanan,
  onSetTanggalSampel,
  onUpdateEntry,
  onAddEntry,
  onRemoveEntry,
  onSave,
  onCancel,
  activeIndicators,
  unlinkedIndicatorIds,
  scoringMode,
  saving,
  previewing,
  serviceType,
}: Props) {
  return (
    <div className="bg-surface rounded-xl border border-border overflow-hidden">
      <div className="px-6 py-4 border-b border-border bg-muted/20">
        <p className="font-semibold text-foreground">Temuan Baru</p>
        <p className="text-caption text-muted-foreground mt-0.5">
          Satu tiket bisa memiliki beberapa temuan
          {serviceType === "slik"
            ? " · Nilai 3 setara nilai rekomendasi 1 pada matriks SLIK"
            : ""}
        </p>
      </div>
      <div className="p-6 space-y-6">
        <div>
          <label className="text-caption font-semibold text-muted-foreground mb-1.5 block">
            No. Tiket
          </label>
          <input
            value={noTiket}
            onChange={(e) => onSetNoTiket(e.target.value)}
            placeholder="Contoh: L202503001"
            className="w-full h-[44px] bg-transparent border border-border rounded-lg px-3 text-label outline-none focus:border-foreground text-foreground"
          />
        </div>

        {/*
          Tanggal diisi sekali di level tiket dan berlaku untuk semua parameter
          di bawah. Dipisah dari No. Tiket karena tidak selalu ada tiket, dan
          labelnya menyatakan opsional karena kosong berarti "belum diisi" —
          bukan berarti tidak berlaku.
        */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="temuan-tanggal-layanan"
              className="text-caption font-semibold text-muted-foreground mb-1.5 block"
            >
              Tanggal layanan — opsional
            </label>
            <input
              id="temuan-tanggal-layanan"
              type="date"
              value={tanggalLayanan}
              onChange={(e) => onSetTanggalLayanan(e.target.value)}
              className="w-full h-[44px] bg-transparent border border-border rounded-lg px-3 text-label outline-none focus:border-foreground text-foreground"
            />
            <p className="text-caption text-muted-foreground mt-1.5">
              Kapan layanan yang ditinjau benar-benar terjadi.
            </p>
          </div>
          <div>
            <label
              htmlFor="temuan-tanggal-sampel"
              className="text-caption font-semibold text-muted-foreground mb-1.5 block"
            >
              Tanggal sampel — opsional
            </label>
            <input
              id="temuan-tanggal-sampel"
              type="date"
              value={tanggalSampel}
              onChange={(e) => onSetTanggalSampel(e.target.value)}
              className="w-full h-[44px] bg-transparent border border-border rounded-lg px-3 text-label outline-none focus:border-foreground text-foreground"
            />
            <p className="text-caption text-muted-foreground mt-1.5">
              Kapan QA memeriksa sampel dan menetapkan temuan ini.
            </p>
          </div>
        </div>
        <p className="text-caption text-muted-foreground">
          Keduanya boleh dikosongkan. Tanggal kosong berarti belum diisi — bukan
          berarti layanan tidak pernah terjadi.
        </p>

        {serviceTime && <SidakTemuanTimeField service={serviceType} {...serviceTime} />}

        <div className="space-y-4">
          {entries.map((entry, idx) => (
            <div
              key={entry.uid}
              className="rounded-xl border border-border overflow-visible bg-background/20"
            >
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-border">
                <p className="text-caption font-semibold text-muted-foreground">
                  Parameter {idx + 1}
                </p>
                {entries.length > 1 && (
                  <button
                    onClick={() => onRemoveEntry(entry.uid)}
                    className="text-muted-foreground hover:text-destructive-text p-1.5 rounded-lg hover:bg-destructive/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <div className="p-4 space-y-4">
                <div>
                  <label className="text-caption font-semibold text-muted-foreground mb-1.5 block">
                    Parameter
                  </label>
                  <IndicatorDropdown
                    value={entry.indicator_id}
                    indicators={activeIndicators}
                    scoringMode={scoringMode}
                    disabled={activeIndicators.length === 0}
                    unavailableIds={unlinkedIndicatorIds}
                    onChange={(id) =>
                      onUpdateEntry(entry.uid, { indicator_id: id })
                    }
                  />
                  {unlinkedIndicatorIds && unlinkedIndicatorIds.size > 0 && (
                    <p className="mt-2 text-caption text-muted-foreground">
                      {UNLINKED_INDICATOR_NOTE}
                    </p>
                  )}
                  {activeIndicators.length === 0 && (
                    <p className="mt-2 text-caption font-medium text-warning">
                      Belum ada parameter untuk layanan dan periode ini.
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-caption font-semibold text-muted-foreground mb-1.5 block">
                    Nilai
                  </label>
                  <div className="grid grid-cols-4 gap-2">
                    {NILAI_OPTIONS.map((opt) => (
                      <button
                        key={opt.v}
                        type="button"
                        onClick={() =>
                          onUpdateEntry(entry.uid, { nilai: opt.v })
                        }
                        className={`py-2.5 rounded-lg border transition-all text-center ${
                          entry.nilai === opt.v ? opt.active : opt.inactive
                        }`}
                      >
                        <p className="text-h3 font-bold">{opt.v}</p>
                        <p className="text-caption font-semibold opacity-65">
                          {opt.label}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="text-caption font-semibold text-muted-foreground mb-1.5 block">
                      Ketidaksesuaian
                    </label>
                    <textarea
                      value={entry.ketidaksesuaian}
                      onChange={(e) =>
                        onUpdateEntry(entry.uid, {
                          ketidaksesuaian: e.target.value,
                        })
                      }
                      rows={2}
                      className="w-full bg-transparent border border-border rounded-lg px-3 py-2 text-label outline-none focus:border-foreground text-foreground resize-none"
                    />
                  </div>
                  <div>
                    <label className="text-caption font-semibold text-muted-foreground mb-1.5 block">
                      Sebaiknya
                    </label>
                    <textarea
                      value={entry.sebaiknya}
                      onChange={(e) =>
                        onUpdateEntry(entry.uid, { sebaiknya: e.target.value })
                      }
                      rows={2}
                      className="w-full bg-transparent border border-border rounded-lg px-3 py-2 text-label outline-none focus:border-foreground text-foreground resize-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onAddEntry}
          className="w-full py-2.5 border border-dashed border-border rounded-lg text-label font-semibold text-muted-foreground hover:bg-muted hover:text-foreground transition-all flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" /> Tambah Parameter
        </button>

        <div className="flex flex-col gap-3 pt-2 sm:flex-row">
          <button
            type="button"
            onClick={onSave}
            disabled={
              saving || previewing || entries.some((e) => !e.indicator_id)
            }
            className="flex-1 py-3 bg-foreground hover:opacity-90 disabled:opacity-50 text-background rounded-lg text-caption font-semibold transition-all flex items-center justify-center gap-2"
          >
            {saving ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Menyimpan...
              </>
            ) : previewing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Memeriksa...
              </>
            ) : (
              <>
                <Check className="w-4 h-4" /> Simpan Temuan
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="px-6 py-3 bg-transparent border border-border hover:bg-muted text-muted-foreground rounded-lg text-caption font-semibold transition sm:w-auto"
          >
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
