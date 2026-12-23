import { useState, useMemo, useEffect } from "react";
import { sidakClient, unwrapResponse } from "../../../lib/api";
import type { QAIndicator, QAPeriod, QATemuan, ServiceType, TemuanWaktu } from "@trainers/types";
import { parseTimeDraft } from "../../../lib/sidak-temuan-time";
import type { ConfirmFn } from "../../../hooks/useConfirmRequest";
import { unlinkedIndicatorError } from "../../../lib/sidak-input-service";

interface AgentEntry {
  id: string;
  nama: string;
  batch_name?: string | null;
  tim?: string | null;
  jabatan?: string | null;
}

interface UseTemuanFormParams {
  selectedAgent: AgentEntry | null;
  selectedPeriod: QAPeriod | null;
  selectedService: ServiceType | "";
  activeIndicators: QAIndicator[];
  unlinkedIndicatorIds: Set<string>;
  temuan: QATemuan[];
  setTemuan: React.Dispatch<React.SetStateAction<QATemuan[]>>;
  setErrorMsg: (msg: string | null) => void;
  setSuccessMsg: (msg: string | null) => void;
  /** Konfirmasi lewat `ConfirmDialog` (bukan `window.confirm`). */
  confirm: ConfirmFn;
  /** Laporkan id temuan yang baru tersimpan, untuk sorot blok tiketnya. */
  markSaved?: (ids: string[]) => void;
}

export interface FormEntry {
  uid: string;
  indicator_id: string;
  nilai: number;
  ketidaksesuaian: string;
  sebaiknya: string;
}

export function newEntry(): FormEntry {
  return {
    uid: Math.random().toString(36).slice(2),
    indicator_id: "",
    nilai: 3,
    ketidaksesuaian: "",
    sebaiknya: "",
  };
}

export function useTemuanForm({
  selectedAgent,
  selectedPeriod,
  selectedService,
  activeIndicators,
  unlinkedIndicatorIds,
  temuan,
  setTemuan,
  setErrorMsg,
  setSuccessMsg,
  confirm,
  markSaved,
}: UseTemuanFormParams) {
  const [showForm, setShowForm] = useState(false);
  const [noTiket, setNoTiket] = useState("");
  /**
   * Tanggal bisnis diisi SEKALI di level tiket, lalu dikirim ke setiap item
   * parameter. String kosong berarti "belum diisi" dan dinormalisasi menjadi
   * `undefined` saat request supaya tidak pernah terkirim sebagai `""`.
   */
  const [tanggalLayanan, setTanggalLayanan] = useState("");
  const [tanggalSampel, setTanggalSampel] = useState("");
  const [serviceTime, setServiceTime] = useState("");
  const [entries, setEntries] = useState<FormEntry[]>([newEntry()]);
  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<any>(null);

  const updateEntry = (uid: string, patch: Partial<FormEntry>) => {
    setEntries((prev) =>
      prev.map((e) => (e.uid === uid ? { ...e, ...patch } : e))
    );
  };

  const resetForm = () => {
    setNoTiket("");
    setTanggalLayanan("");
    setTanggalSampel("");
    setServiceTime("");
    setEntries([newEntry()]);
    setShowForm(false);
    setErrorMsg(null);
  };

  /**
   * Ganti konteks (agent / periode / layanan) berarti temuan ini untuk konteks
   * yang berbeda, jadi tanggal yang terisi tidak boleh ikut terbawa. Hanya
   * tanggal yang di-reset — input lain sengaja dibiarkan agar draft tidak
   * hilang tanpa sebab.
   */
  useEffect(() => {
    setTanggalLayanan("");
    setTanggalSampel("");
    setServiceTime("");
  }, [selectedAgent?.id, selectedPeriod?.id, selectedService]);

  const handleSave = async () => {
    if (!selectedAgent || !selectedPeriod || !selectedService) return;
    let time: TemuanWaktu;
    try {
      time = parseTimeDraft(selectedService, serviceTime);
    } catch (error) {
      setErrorMsg((error as Error).message);
      return;
    }
    if (entries.some((e) => !e.indicator_id)) {
      setErrorMsg("Semua parameter wajib dipilih.");
      return;
    }
    const unlinkedEntry = entries.find((e) =>
      unlinkedIndicatorIds.has(e.indicator_id),
    );
    if (unlinkedEntry) {
      setErrorMsg(
        unlinkedIndicatorError(
          activeIndicators.find((i) => i.id === unlinkedEntry.indicator_id)
            ?.name ?? "yang dipilih",
        ),
      );
      return;
    }
    const normalizedTicket = noTiket.trim();
    if (normalizedTicket) {
      const seenManual = new Set<string>();
      for (const entry of entries) {
        if (!entry.indicator_id) continue;
        const key = `${normalizedTicket.toLowerCase()}::${entry.indicator_id}`;
        if (seenManual.has(key)) {
          const indicatorName =
            activeIndicators.find((i) => i.id === entry.indicator_id)?.name ||
            "parameter tersebut";
          setErrorMsg(
            `Duplicate temuan ditemukan: No. Tiket ${normalizedTicket} dengan parameter ${indicatorName} muncul lebih dari sekali.`
          );
          return;
        }
        seenManual.add(key);
      }
    }
    if (!normalizedTicket) {
      const ok = await confirm({
        title: "Simpan tanpa no. tiket?",
        description:
          "Setiap temuan tanpa no. tiket dihitung sebagai sesi terpisah dan memengaruhi skor sesi.",
        confirmLabel: "Simpan tanpa tiket",
      });
      if (!ok) return;
    }
    setPreviewing(true);
    setErrorMsg(null);
    try {
      const tanggalLayananValue = tanggalLayanan.trim() || undefined;
      const tanggalSampelValue = tanggalSampel.trim() || undefined;
      const temuanList = entries.map((entry) => ({
        indicator_id: entry.indicator_id,
        no_tiket: normalizedTicket || undefined,
        nilai: entry.nilai,
        ketidaksesuaian: entry.ketidaksesuaian || undefined,
        sebaiknya: entry.sebaiknya || undefined,
        tanggal_layanan: tanggalLayananValue,
        tanggal_sampel: tanggalSampelValue,
        ...time,
      }));
      const preview: any = await unwrapResponse(await sidakClient.temuan.batch.preview.$post({
        json: {
          peserta_id: selectedAgent.id,
          period_id: selectedPeriod.id,
          service_type: selectedService,
          no_tiket: normalizedTicket || null,
          items: temuanList,
        },
      }));
      if (preview.stats.invalid_count > 0) {
        setPreviewResult(preview);
        setErrorMsg(
          `${preview.stats.invalid_count} parameter tidak valid. Periksa preview dan perbaiki.`
        );
        return;
      }
      if (preview.stats.skipped_count > 0) {
        const ok = await confirm({
          title: "Lewati temuan duplikat?",
          description: `${preview.stats.skipped_count} parameter sudah ada untuk tiket ini dan akan dilewati. ${preview.stats.valid_count} temuan baru akan disimpan.`,
          confirmLabel: "Simpan yang baru",
        });
        if (!ok) return;
      }
      setSaving(true);
      const created = await unwrapResponse(await sidakClient.temuan.batch.$post({
        json: {
          peserta_id: selectedAgent.id,
          period_id: selectedPeriod.id,
          service_type: selectedService,
          no_tiket: normalizedTicket || null,
          items: temuanList,
        },
      }));
      const updated = await unwrapResponse(await sidakClient.temuan.$get({
        query: {
          peserta_id: selectedAgent.id,
          period_id: selectedPeriod.id,
          service_type: selectedService,
          limit: "200",
        },
      }));
      const before = new Set(temuan.map((t) => t.id));
      const items: QATemuan[] = (updated as any).items ?? [];
      setTemuan(items);
      markSaved?.(items.filter((t) => !before.has(t.id)).map((t) => t.id));
      resetForm();
      setPreviewResult(null);
      setSuccessMsg(
        `${(created as any)?.inserted ?? 0} temuan tersimpan untuk ${selectedAgent.nama}.`,
      );
      setTimeout(() => setSuccessMsg(null), 6000);
    } catch (e: any) {
      setErrorMsg(e.message || "Gagal menyimpan temuan");
    } finally {
      setSaving(false);
      setPreviewing(false);
    }
  };

  const handlePerfectScore = async () => {
    if (!selectedAgent || !selectedPeriod) return;
    setSaving(true);
    try {
      const res = await unwrapResponse(
        await sidakClient.temuan["perfect-session"].$post({
          json: {
            tanggal_layanan: tanggalLayanan || undefined,
            peserta_id: selectedAgent.id,
            period_id: selectedPeriod.id,
            service_type: selectedService,
          },
        }),
      );
      if ((res as any[])?.length > 0) {
        setTemuan((prev) => [...(res as any[]).reverse(), ...prev]);
      }
      setSuccessMsg(
        "Sesi Tanpa Temuan berhasil ditambahkan (phantom padding 5 sesi)."
      );
      setTimeout(() => setSuccessMsg(null), 3000);
    } catch (e: any) {
      setErrorMsg(e.message || "Gagal membuat sesi tanpa temuan.");
    } finally {
      setSaving(false);
    }
  };

  const hasBadFindings = useMemo(() => {
    return temuan.some((t) => t.nilai < 3);
  }, [temuan]);

  return {
    showForm,
    setShowForm,
    noTiket,
    setNoTiket,
    tanggalLayanan,
    setTanggalLayanan,
    tanggalSampel,
    setTanggalSampel,
    serviceTime,
    setServiceTime,
    entries,
    setEntries,
    saving,
    setSaving,
    previewing,
    setPreviewing,
    previewResult,
    setPreviewResult,
    updateEntry,
    resetForm,
    handleSave,
    handlePerfectScore,
    hasBadFindings,
  };
}
