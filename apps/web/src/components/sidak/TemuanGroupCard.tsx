import { Check, Pencil, Trash2 } from "lucide-react";
import { NILAI_LABELS } from "../../lib/scoring";
import {
  SIDAK_TIME_SOURCE,
  type ServiceType,
  type TemuanWaktu,
} from "@trainers/types";
import { SidakTemuanTimeField } from "./SidakTemuanTimeField";
import { timeDraft } from "../../lib/sidak-temuan-time";

export interface TemuanItem extends TemuanWaktu {
  service_type?: ServiceType;
  id: string;
  indicator_id: string;
  nilai: number;
  ketidaksesuaian?: string | null;
  sebaiknya?: string | null;
  no_tiket?: string | null;
  tanggal_layanan?: string | null;
  tanggal_sampel?: string | null;
  [key: string]: unknown;
}

export interface TemuanGroup {
  key: string;
  label: string | null;
  items: TemuanItem[];
  /** 100 − skor sesi tiket ini; `null` bila parameter/bobot belum dimuat. */
  deduction?: number | null;
}

export interface TemuanGroupCardProps {
  group: TemuanGroup;
  indicatorLabelMap: Map<string, string>;
  categoryMap: Map<string, string>;
  editingId: string | null;
  editNilai: number;
  editKetidaksesuaian: string;
  editSebaiknya: string;
  editTanggalLayanan: string;
  editTanggalSampel: string;
  editTime?: { value: string; onChange: (value: string) => void };
  deletingId: string | null;
  canEdit: boolean;
  onStartEdit: (item: TemuanItem) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: string) => void;
  onDelete: (item: TemuanItem, label: string) => void;
  setEditNilai: (v: number) => void;
  setEditKetidaksesuaian: (v: string) => void;
  setEditSebaiknya: (v: string) => void;
  setEditTanggalLayanan: (v: string) => void;
  setEditTanggalSampel: (v: string) => void;
  /**
   * Blok ini baru disimpan atau diubah: sorot hijau yang memudar 1.8s
   * (`index.css`). Dua nilai supaya simpan berikutnya memulai ulang sorot.
   */
  justSaved?: "a" | "b";
}

const NILAI_OPTIONS = [
  { v: 0, label: "0", active: "bg-destructive/15 text-destructive-text border-destructive/30", inactive: "bg-background border-border text-muted-foreground hover:bg-muted" },
  { v: 1, label: "1", active: "bg-warning/15 text-warning border-warning/30", inactive: "bg-background border-border text-muted-foreground hover:bg-muted" },
  { v: 2, label: "2", active: "bg-warning/15 text-warning border-warning/30", inactive: "bg-background border-border text-muted-foreground hover:bg-muted" },
  { v: 3, label: "3", active: "bg-success/15 text-success border-success/30", inactive: "bg-background border-border text-muted-foreground hover:bg-muted" },
];

const NILAI_BADGE_STYLE: Record<number, string> = {
  0: "bg-destructive/10 text-destructive-text border-destructive/20",
  1: "bg-warning/10 text-warning border-warning/20",
  2: "bg-warning/10 text-warning border-warning/20",
  3: "bg-success/10 text-success border-success/20",
};

const NILAI_LABEL_COLOR: Record<number, string> = {
  0: "text-destructive-text", 1: "text-warning", 2: "text-warning", 3: "text-success",
};

const SERVICE_DATE_FORMAT = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** `YYYY-MM-DD` → "6 Jan 2026"; nilai lain ditampilkan apa adanya. */
function formatServiceDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const [, y, m, d] = match;
  return SERVICE_DATE_FORMAT.format(
    new Date(Date.UTC(Number(y), Number(m) - 1, Number(d))),
  );
}

/**
 * Tanggal dan waktu satu temuan dalam satu baris. Yang kosong tetap disebut,
 * supaya "belum diisi" tidak tertukar dengan data yang gagal tampil.
 */
function itemFacts(item: TemuanItem, groupDate: string | undefined | null) {
  const filled: string[] = [];
  const missing: string[] = [];
  if (!item.tanggal_layanan) missing.push("tanggal layanan");
  else if (item.tanggal_layanan !== groupDate)
    filled.push(`Layanan ${formatServiceDate(item.tanggal_layanan)}`);
  if (!item.tanggal_sampel) missing.push("tanggal sampel");
  else filled.push(`Sampel ${formatServiceDate(item.tanggal_sampel)}`);
  const source = item.service_type
    ? SIDAK_TIME_SOURCE[item.service_type]
    : null;
  if (item.service_type && source && source.kind !== "none") {
    const value = timeDraft(item.service_type, item);
    if (value) filled.push(`${source.label} ${value}`);
    else missing.push(source.label.toLowerCase());
  }
  return [
    ...filled,
    ...(missing.length ? [`Belum diisi: ${missing.join(", ")}`] : []),
  ].join(" · ");
}

function formatDeduction(value: number): string {
  if (value < 0.05) return "Tanpa potongan";
  return `−${value.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`;
}

export default function TemuanGroupCard({
  group, indicatorLabelMap, categoryMap, editingId, editNilai,
  editKetidaksesuaian, editSebaiknya, editTanggalLayanan, editTanggalSampel,
  deletingId, canEdit,
  onStartEdit, onCancelEdit, onSaveEdit, onDelete,
  setEditNilai, setEditKetidaksesuaian, setEditSebaiknya,
  setEditTanggalLayanan, setEditTanggalSampel, editTime, justSaved,
}: TemuanGroupCardProps) {
  // Tanggal layanan tiket diambil dari temuan pertama yang mengisinya.
  const firstServiceDate = group.items.find(
    (item) => item.tanggal_layanan,
  )?.tanggal_layanan;
  const serviceDate = firstServiceDate
    ? formatServiceDate(firstServiceDate)
    : null;
  const facts = group.items.map((item) => itemFacts(item, firstServiceDate));
  const sharedFacts = facts.every((fact) => fact === facts[0])
    ? facts[0]
    : null;
  return (
    <li
      data-just-saved={justSaved}
      className="min-w-0 overflow-hidden rounded-xl border border-border bg-surface"
    >
      <header className="flex items-baseline justify-between gap-x-4 border-b border-border bg-muted/20 px-4 py-2.5">
        <div className="min-w-0">
          <h3 className="text-label">
            {group.label ? (
              <span className="font-mono font-semibold text-foreground">
                {group.label}
              </span>
            ) : (
              <span className="italic text-muted-foreground">Tanpa no. tiket</span>
            )}
            <span className="text-caption text-muted-foreground">
              {serviceDate ? ` · ${serviceDate}` : ""} · {group.items.length}{" "}
              temuan
            </span>
          </h3>
          {sharedFacts ? (
            <p className="text-caption text-muted-foreground">{sharedFacts}</p>
          ) : null}
        </div>
        {group.deduction != null ? (
          <span
            aria-label="Potongan skor sesi"
            className={`text-label font-semibold tabular-nums ${group.deduction > 0 ? "text-destructive-text" : "text-muted-foreground"}`}
          >
            {formatDeduction(group.deduction)}
          </span>
        ) : null}
      </header>

      <div className="divide-y divide-border">
        {group.items.map((item, index) => {
          const isEditing = editingId === item.id;
          const cat = categoryMap.get(item.indicator_id);
          const isCritical = cat === "critical";
          const label =
            indicatorLabelMap.get(item.indicator_id) ??
            item.indicator_id.slice(0, 8);
          return (
            <div key={item.id} className="px-4 py-3">
              {isEditing ? (
                <div className="mt-0 p-4 rounded-xl bg-background/50 border border-border space-y-4">
                  <p className="text-caption font-semibold text-foreground tracking-wide">Edit temuan</p>
                  <div>
                    <label className="text-caption font-semibold text-muted-foreground mb-1.5 block tracking-wide">Nilai</label>
                    <div className="grid grid-cols-4 gap-2">
                      {NILAI_OPTIONS.map((opt) => (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => setEditNilai(opt.v)}
                          className={`py-2 rounded-lg border transition-all text-center ${editNilai === opt.v ? opt.active : opt.inactive}`}
                        >
                          <p className="text-body font-semibold">{opt.label}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="text-caption font-semibold text-muted-foreground mb-1.5 block tracking-wide">Ketidaksesuaian</label>
                      <textarea
                        value={editKetidaksesuaian}
                        onChange={(e) => setEditKetidaksesuaian(e.target.value)}
                        rows={2}
                        className="w-full bg-transparent border border-border rounded-lg px-3 py-1.5 text-caption outline-none focus:border-foreground text-foreground resize-none"
                      />
                    </div>
                    <div>
                      <label className="text-caption font-semibold text-muted-foreground mb-1.5 block tracking-wide">Sebaiknya</label>
                      <textarea
                        value={editSebaiknya}
                        onChange={(e) => setEditSebaiknya(e.target.value)}
                        rows={2}
                        className="w-full bg-transparent border border-border rounded-lg px-3 py-1.5 text-caption outline-none focus:border-foreground text-foreground resize-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor={`edit-tanggal-layanan-${item.id}`}
                        className="text-caption font-semibold text-muted-foreground mb-1.5 block tracking-wide"
                      >
                        Tanggal layanan
                      </label>
                      <input
                        id={`edit-tanggal-layanan-${item.id}`}
                        type="date"
                        value={editTanggalLayanan}
                        onChange={(e) => setEditTanggalLayanan(e.target.value)}
                        className="w-full bg-transparent border border-border rounded-lg px-3 py-1.5 text-caption outline-none focus:border-foreground text-foreground"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor={`edit-tanggal-sampel-${item.id}`}
                        className="text-caption font-semibold text-muted-foreground mb-1.5 block tracking-wide"
                      >
                        Tanggal sampel
                      </label>
                      <input
                        id={`edit-tanggal-sampel-${item.id}`}
                        type="date"
                        value={editTanggalSampel}
                        onChange={(e) => setEditTanggalSampel(e.target.value)}
                        className="w-full bg-transparent border border-border rounded-lg px-3 py-1.5 text-caption outline-none focus:border-foreground text-foreground"
                      />
                    </div>
                  </div>
                  {item.service_type && editTime && <SidakTemuanTimeField service={item.service_type} {...editTime} />}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => onSaveEdit(item.id)}
                      className="flex-1 py-2 bg-foreground hover:opacity-90 disabled:opacity-50 text-background rounded-lg text-caption font-semibold tracking-wide transition-all flex items-center justify-center gap-2"
                    >
                      <Check className="w-4 h-4" /> Simpan
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEdit}
                      className="px-4 py-2 bg-transparent border border-border hover:bg-muted text-muted-foreground rounded-lg text-caption font-semibold tracking-wide transition"
                    >
                      Batal
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid gap-x-4 gap-y-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_15.5rem] md:items-start">
                  <div className="min-w-0 space-y-1">
                    <p className="text-label font-medium text-foreground">
                      {label}
                    </p>
                    {cat ? (
                      <p className="flex items-center gap-1.5 text-caption text-muted-foreground">
                        <span
                          aria-hidden="true"
                          className={`size-1.5 rounded-full ${isCritical ? "bg-destructive" : "bg-info"}`}
                        />
                        {isCritical ? "Kritikal" : "Non-kritikal"}
                      </p>
                    ) : null}
                    {!sharedFacts && facts[index] ? (
                      <p className="text-caption text-muted-foreground">
                        {facts[index]}
                      </p>
                    ) : null}
                  </div>
                  <p className="min-w-0 text-label text-muted-foreground">
                    <span className="font-medium text-foreground/70 md:sr-only">
                      Ketidaksesuaian:{" "}
                    </span>
                    {item.ketidaksesuaian || "—"}
                  </p>
                  <p className="min-w-0 text-label text-muted-foreground">
                    <span className="font-medium text-foreground/70 md:sr-only">
                      Sebaiknya:{" "}
                    </span>
                    {item.sebaiknya || "—"}
                  </p>
                  <div className="flex items-center justify-between gap-3">
                    <p
                      className={`flex items-center gap-2 whitespace-nowrap text-caption font-semibold ${NILAI_LABEL_COLOR[item.nilai]}`}
                    >
                      <span
                        className={`grid size-8 shrink-0 place-items-center rounded-lg border text-label ${NILAI_BADGE_STYLE[item.nilai]}`}
                      >
                        {item.nilai}
                      </span>
                      {NILAI_LABELS[item.nilai]}
                    </p>
                    {canEdit && (
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() => onStartEdit(item)}
                          aria-label={`Ubah temuan ${label}`}
                          className="inline-flex size-[44px] items-center justify-center rounded-lg text-label text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        >
                          <Pencil aria-hidden="true" className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(item, label)}
                          disabled={deletingId === item.id}
                          aria-label={`Hapus temuan ${label}`}
                          className="inline-flex size-[44px] items-center justify-center rounded-lg text-label text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive-text disabled:opacity-50"
                        >
                          <Trash2 aria-hidden="true" className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </li>
  );
}
