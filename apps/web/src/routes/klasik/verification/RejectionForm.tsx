import { useState } from "react";
import {
  KLASIK_REJECTION_REASONS,
  type KlasikRejectionReason,
} from "@trainers/types";
import { cn } from "@/lib/utils";
import type { RejectionEntry } from "./attempt";
import {
  cellClass,
  controlClass,
  controlLabelClass,
  headRowClass,
  linkClass,
  plainButtonClass,
  redButtonClass,
  tableClass,
} from "./idebkuStyles";

export function RejectionForm({
  rejections,
  onAdd,
  onRemove,
  onReject,
  onCancel,
}: {
  rejections: readonly RejectionEntry[];
  onAdd: (entry: RejectionEntry) => void;
  onRemove: (reason: KlasikRejectionReason) => void;
  onReject: () => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState<KlasikRejectionReason | "">("");
  const [note, setNote] = useState("");

  return (
    <div className="flex flex-col gap-5">
      <form
        className="grid items-start gap-4 lg:grid-cols-[250px_minmax(0,300px)_auto] lg:justify-start"
        onSubmit={(event) => {
          event.preventDefault();
          if (!reason || !note.trim()) return;
          onAdd({ reason, note: note.trim() });
          setReason("");
          setNote("");
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className={controlLabelClass}>Alasan</span>
          <select
            value={reason}
            onChange={(event) =>
              setReason(event.target.value as KlasikRejectionReason | "")
            }
            className={controlClass}
          >
            <option value="">Pilih...</option>
            {KLASIK_REJECTION_REASONS.map((option) => (
              <option key={option}>{option}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5">
          <span className={controlLabelClass}>Keterangan Lainnya</span>
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={3}
            className={cn(controlClass, "py-2")}
          />
        </label>
        <button
          type="submit"
          disabled={!reason || !note.trim()}
          className={cn(plainButtonClass, "lg:mt-6")}
        >
          Tambah Alasan
        </button>
      </form>

      <table className={tableClass}>
        <thead>
          <tr className={headRowClass}>
            <th scope="col" className={cn(cellClass, "w-[24%] font-normal")}>
              Alasan
            </th>
            <th scope="col" className={cn(cellClass, "font-normal")}>
              Keterangan Lainnya
            </th>
            <th scope="col" className={cn(cellClass, "w-20")}>
              <span className="sr-only">Aksi</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rejections.map((entry) => (
            <tr key={entry.reason} className="border-b border-border">
              <td className={cellClass}>{entry.reason}</td>
              <td className={cn(cellClass, "wrap-anywhere")}>{entry.note}</td>
              <td className="text-center align-top">
                <button
                  type="button"
                  aria-label={`Hapus alasan ${entry.reason}`}
                  onClick={() => onRemove(entry.reason)}
                  className={cn(
                    linkClass,
                    "min-h-[44px] px-2 underline lg:min-h-[30px]",
                  )}
                >
                  Hapus
                </button>
              </td>
            </tr>
          ))}
          {rejections.length === 0 && (
            <tr>
              <td colSpan={3} className="p-5 text-center text-fg2">
                Belum ada alasan
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onReject}
          disabled={rejections.length === 0}
          className={cn(redButtonClass, "sm:w-[120px]")}
        >
          Tolak
        </button>
        <button type="button" onClick={onCancel} className={plainButtonClass}>
          Batal Tolak
        </button>
      </div>
    </div>
  );
}
