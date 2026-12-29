import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import { useApi } from "./useApi";
import { useConfirmRequest } from "./useConfirmRequest";
import { ApiError, sidakClient, unwrapResponse } from "../lib/api";
import {
  getSidakLatestSelectableMonth,
  getSidakOpenPeriod,
  getSidakSessionCutoff,
  isSidakSessionBeforeCutoff,
  VALID_SERVICE_TYPES,
} from "@trainers/types";
import type {
  AgentDetailData,
  ServiceType,
  RootCauseResult,
  TemuanWaktu,
} from "@trainers/types";
import { parseTimeDraft, timeDraft } from "../lib/sidak-temuan-time";
import { useAuthStore } from "../store/authStore";
import { notify } from "../lib/toast";
import {
  calculateSessionScoreFromTemuan,
  DEFAULT_SERVICE_WEIGHTS,
} from "../lib/scoring";
import type {
  AgentHtmlExportContext,
  AgentReportFormat,
} from "../utils/exportAgentReport";

/**
 * Judul umpan balik ekspor gagal. Sengaja satu konstanta supaya copy yang
 * dilihat pengguna tidak berbeda antara "data belum ada" dan "generator
 * melempar error".
 */
const EXPORT_ERROR_TITLE = "Gagal membuat laporan";

/** Pesan API hanya untuk galat yang bisa ditindaklanjuti; selain itu `fallback`. */
function actionableMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError &&
    ["VALIDATION_ERROR", "NOT_FOUND", "FORBIDDEN"].includes(error.code)
    ? error.message
    : fallback;
}

interface TicketScore {
  no_tiket: string;
  scoreDeduction: number;
  findingCount: number;
  heaviestParam: string;
  totalPenaltyWeight: number;
  isSamplingQa: boolean;
}

export interface TemuanDisplayItem extends TemuanWaktu {
  id: string;
  service_type: ServiceType;
  month: number;
  year: number;
  indicatorName: string;
  category: string;
  nilai: number;
  ketidaksesuaian: string | null;
  sebaiknya: string | null;
  no_tiket: string | null;
  tanggal_layanan?: string | null;
  tanggal_sampel?: string | null;
}

export interface PhantomSessionDisplayItem {
  id: string;
  month: number;
  year: number;
  no_tiket: string | null;
  parameterCount: number;
  score: number;
}

export interface EditFormState {
  nilai: number;
  ketidaksesuaian: string;
  sebaiknya: string;
  tanggal_layanan: string;
  tanggal_sampel: string;
  serviceTime: string;
}

const MONTHS_FULL = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function computeTenure(bergabungDate: string | null): string {
  if (!bergabungDate) return "-";
  const start = new Date(bergabungDate);
  const now = new Date();
  const months =
    (now.getFullYear() - start.getFullYear()) * 12 +
    (now.getMonth() - start.getMonth());
  if (months < 12) return `${months} bln`;
  const years = Math.floor(months / 12);
  const rem = months % 12;
  return rem > 0 ? `${years} thn ${rem} bln` : `${years} thn`;
}

/** Cakupan awal dari cakupan bersama SIDAK (URL atau sesi). */
export interface AgentDetailScope {
  year?: number;
  /**
   * Layanan yang terbawa dari cakupan bersama. Tidak dipakai untuk memilih
   * layanan (yang dibuka selalu layanan terbaru agen), hanya menandai bahwa
   * cakupan sudah ada sehingga layanan terpilih perlu ditulis kembali.
   */
  service?: string;
  startMonth?: number;
  endMonth?: number;
}

export function useAgentDetail(
  agentId: string,
  initial: AgentDetailScope = {},
  /** Dipanggil saat tahun, layanan, atau rentang tren diubah di halaman ini. */
  onScopeChange?: (patch: AgentDetailScope) => void,
) {
  const profile = useAuthStore((s) => s.profile);
  const role = profile?.role ?? "agent";

  // Tanpa tahun dari cakupan, buka tahun periode QA berjalan (Januari tahun
  // depan sejak 16 Desember) sampai bulan berjalannya.
  const initialYear = initial.year ?? getSidakOpenPeriod().year;
  const [selectedYear, setSelectedYear] = useState(initialYear);
  // Layanan tidak diambil dari cakupan bersama: cakupan itu bisa terbawa dari
  // halaman atau agen lain. Kosong berarti "pakai layanan terbaru agen".
  const [selectedService, setSelectedService] = useState("");
  // Cakupan bersama hanya ditulis bila sudah ada (alamat/sesi) atau diubah di
  // halaman ini, supaya membuka profil tanpa cakupan tidak menambah query.
  const hasScopeRef = useRef(
    Object.values(initial).some((value) => value !== undefined),
  );
  const reportScope = useCallback(
    (patch: AgentDetailScope) => {
      hasScopeRef.current = true;
      onScopeChange?.(patch);
    },
    [onScopeChange],
  );
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [trendStartMonth, setTrendStartMonth] = useState(
    initial.startMonth ?? 1,
  );
  const [trendEndMonth, setTrendEndMonth] = useState(
    initial.endMonth ?? Math.max(getSidakLatestSelectableMonth(initialYear), 1),
  );
  const [editingTemuan, setEditingTemuan] = useState<TemuanDisplayItem | null>(
    null,
  );
  const [editForm, setEditForm] = useState<EditFormState>({
    nilai: 3,
    ketidaksesuaian: "",
    sebaiknya: "",
    tanggal_layanan: "",
    tanggal_sampel: "",
    serviceTime: "",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const deleteConfirmer = useConfirmRequest();
  const confirmDelete = deleteConfirmer.confirm;

  const queryParams = useMemo(() => {
    const p = new URLSearchParams();
    p.set("year", String(selectedYear));
    if (selectedService) p.set("service_type", selectedService);
    p.set("startMonth", String(trendStartMonth));
    p.set("endMonth", String(trendEndMonth));
    return p.toString();
  }, [selectedYear, selectedService, trendStartMonth, trendEndMonth]);

  const { data, loading, refetch } = useApi<AgentDetailData>(
    `/sidak/agents/${agentId}?${queryParams}`,
    { reuseRecent: true },
  );
  const periodSummaries = data?.periodSummaries;
  const temuan = data?.temuan;
  const phantomSessions = useMemo(
    () => data?.phantomSessions ?? [],
    [data?.phantomSessions],
  );
  const indicators = data?.indicators;

  // Profil dibuka di layanan audit terbaru agen pada tahun terpilih (agen yang
  // mutasi call → chat tampil di chat). Request tanpa `service_type` membalas
  // ringkasan semua layanan, terbaru lebih dulu. Data tahun lain adalah sisa
  // request sebelumnya, jadi ditunggu sampai data tahun ini tiba.
  useEffect(() => {
    if (selectedService || !data || data.initialYear !== selectedYear) return;
    const latest = data.periodSummaries?.[0]?.serviceType;
    if (!latest) return;
    setSelectedService(latest);
    if (hasScopeRef.current) onScopeChange?.({ service: latest });
  }, [data, selectedService, selectedYear, onScopeChange]);

  const monthlySummaries = useMemo(() => {
    if (!periodSummaries) return [];
    return periodSummaries
      .filter(
        (s) => selectedService === "all" || s.serviceType === selectedService,
      )
      .sort((a, b) => a.month - b.month);
  }, [periodSummaries, selectedService]);

  useEffect(() => {
    if (monthlySummaries.length === 0) {
      if (selectedMonth !== null) {
        setSelectedMonth(null);
      }
      return;
    }

    const hasActiveMonth =
      selectedMonth !== null &&
      monthlySummaries.some((summary) => summary.month === selectedMonth);

    if (!hasActiveMonth) {
      setSelectedMonth(monthlySummaries[monthlySummaries.length - 1].month);
    }
  }, [monthlySummaries, selectedMonth]);

  const latestPeriod = useMemo(() => {
    if (selectedMonth !== null) {
      return (
        monthlySummaries.find((s) => s.month === selectedMonth) ??
        monthlySummaries[monthlySummaries.length - 1]
      );
    }
    return monthlySummaries[monthlySummaries.length - 1];
  }, [monthlySummaries, selectedMonth]);

  const previousPeriod = useMemo(() => {
    if (!latestPeriod || monthlySummaries.length < 2) return null;
    const idx = monthlySummaries.findIndex(
      (s) => s.month === latestPeriod.month,
    );
    if (idx > 0) return monthlySummaries[idx - 1];
    return null;
  }, [monthlySummaries, latestPeriod]);

  const temuanDisplayItems = useMemo((): TemuanDisplayItem[] => {
    if (!temuan) return [];
    const periodMap = new Map(
      (periodSummaries ?? []).map((s) => [
        s.id,
        { month: s.month, year: s.year },
      ]),
    );

    return temuan
      .filter((t: any) => {
        if (selectedService === "all") return true;
        return t.service_type === selectedService;
      })
      .map((t: any) => {
        const pi = periodMap.get(t.period_id) ?? { month: 0, year: 0 };
        const ind = indicators?.find((i) => i.id === t.indicator_id);
        return {
          id: t.id,
          month: pi.month,
          year: pi.year,
          indicatorName: ind?.name ?? "Indikator lama/nonaktif",
          category: ind?.category ?? "non_critical",
          nilai: t.nilai ?? 0,
          ketidaksesuaian: t.ketidaksesuaian ?? null,
          sebaiknya: t.sebaiknya ?? null,
          no_tiket: t.no_tiket ?? null,
          tanggal_layanan: t.tanggal_layanan ?? null,
          tanggal_sampel: t.tanggal_sampel ?? null,
          service_type: t.service_type,
          jam_layanan: t.jam_layanan ?? null,
          durasi_detik: t.durasi_detik ?? null,
        };
      })
      .filter((t) => t.month > 0);
  }, [temuan, periodSummaries, indicators, selectedService]);

  const phantomSessionDisplayItems = useMemo(
    (): PhantomSessionDisplayItem[] => {
      const periodMap = new Map(
        (periodSummaries ?? []).map((summary) => [
          summary.id,
          { month: summary.month, year: summary.year },
        ]),
      );
      const sessions = new Map<string, PhantomSessionDisplayItem>();

      for (const phantom of phantomSessions) {
        if (
          selectedService !== "all" &&
          phantom.service_type !== selectedService
        ) {
          continue;
        }
        const period = periodMap.get(phantom.period_id);
        if (!period) continue;

        const sessionKey = `${phantom.period_id}:${phantom.no_tiket ?? phantom.phantom_batch_id ?? phantom.id}`;
        const current = sessions.get(sessionKey);
        if (current) {
          current.parameterCount += 1;
          continue;
        }

        sessions.set(sessionKey, {
          id: sessionKey,
          month: period.month,
          year: period.year,
          no_tiket: phantom.no_tiket ?? null,
          parameterCount: 1,
          score: 100,
        });
      }

      return [...sessions.values()].sort(
        (left, right) =>
          right.year - left.year ||
          right.month - left.month ||
          left.id.localeCompare(right.id),
      );
    },
    [phantomSessions, periodSummaries, selectedService],
  );

  const topTickets = useMemo((): TicketScore[] => {
    if (!data || !temuan || !indicators || !data.periodSummaries) return [];
    if (!selectedMonth) return [];

    const serviceIndicators = indicators.filter(
      (i) => i.service_type === selectedService,
    );
    if (serviceIndicators.length === 0) return [];

    const activeServiceWeight =
      data.weights?.[selectedService as ServiceType] ??
      DEFAULT_SERVICE_WEIGHTS[selectedService as ServiceType] ??
      DEFAULT_SERVICE_WEIGHTS.call;

    const periodMonthMap = new Map(
      data.periodSummaries.map((s) => [s.id, s.month]),
    );
    // Dengan aturan QA, tiket yang tanggal layanannya sebelum awal periode
    // tidak ikut dipilih, sama seperti nilai agen dari API.
    const selectedPeriodSummary = data.periodSummaries.find(
      (s) => s.month === selectedMonth,
    );
    const sessionCutoff = getSidakSessionCutoff(
      data.sessionSelection,
      selectedPeriodSummary ?? null,
    );

    const monthFindings = temuan.filter((t) => {
      if (selectedService !== "all" && t.service_type !== selectedService)
        return false;
      return periodMonthMap.get(t.period_id) === selectedMonth;
    });

    const ticketMap: Record<
      string,
      {
        no_tiket: string;
        totalPenaltyWeight: number;
        findingCount: number;
        heaviestParam: string;
        maxPenaltyWeight: number;
        isSamplingQa: boolean;
        sessionFindings: {
          indicator_id: string;
          nilai: number;
          tanggal_layanan: string | null;
        }[];
      }
    > = {};

    for (const f of monthFindings) {
      const rawTicket = (f.no_tiket ?? "").trim();
      const ticketKey = rawTicket ? rawTicket.toUpperCase() : `audit-${f.id}`;
      const ind = serviceIndicators.find((i) => i.id === f.indicator_id);
      if (!ind) continue;
      const weight = ind?.bobot ?? 0;
      const nilai = Number.isFinite(f.nilai)
        ? Math.max(0, Math.min(3, Number(f.nilai)))
        : 3;
      const penaltyWeight = ((3 - nilai) / 3) * weight;
      const paramName = ind?.name || "Unknown";

      if (!ticketMap[ticketKey]) {
        ticketMap[ticketKey] = {
          no_tiket: ticketKey,
          totalPenaltyWeight: 0,
          findingCount: 0,
          heaviestParam: paramName,
          maxPenaltyWeight: penaltyWeight,
          isSamplingQa:
            ticketKey.startsWith("__PHANTOM__") ||
            (f as any).is_phantom_padding === true,
          sessionFindings: [],
        };
      }

      const entry = ticketMap[ticketKey];
      entry.totalPenaltyWeight += penaltyWeight;
      entry.findingCount += 1;
      if (
        ticketKey.startsWith("__PHANTOM__") ||
        (f as any).is_phantom_padding === true
      ) {
        entry.isSamplingQa = true;
      }
      entry.sessionFindings.push({
        indicator_id: f.indicator_id,
        nilai,
        tanggal_layanan: f.tanggal_layanan ?? null,
      });

      if (penaltyWeight > entry.maxPenaltyWeight) {
        entry.maxPenaltyWeight = penaltyWeight;
        entry.heaviestParam = paramName;
      }
    }

    return Object.values(ticketMap)
      .filter(
        (ticket) =>
          !isSidakSessionBeforeCutoff(ticket.sessionFindings, sessionCutoff),
      )
      .map((ticket) => {
        const sessionScore = calculateSessionScoreFromTemuan(
          serviceIndicators,
          ticket.sessionFindings,
          activeServiceWeight,
        );
        const scoreDeduction = Math.max(0, 100 - sessionScore);
        return {
          no_tiket: ticket.no_tiket,
          scoreDeduction,
          totalPenaltyWeight: ticket.totalPenaltyWeight,
          findingCount: ticket.findingCount,
          heaviestParam: ticket.heaviestParam,
          isSamplingQa: ticket.isSamplingQa,
        };
      })
      .filter((ticket) => ticket.scoreDeduction > 0)
      .sort((a, b) => {
        if (b.scoreDeduction !== a.scoreDeduction)
          return b.scoreDeduction - a.scoreDeduction;
        if (b.totalPenaltyWeight !== a.totalPenaltyWeight)
          return b.totalPenaltyWeight - a.totalPenaltyWeight;
        return b.findingCount - a.findingCount;
      })
      .slice(0, 5);
  }, [data, temuan, indicators, selectedService, selectedMonth]);

  const activeRootCauses = useMemo((): RootCauseResult[] => {
    const rootCauses = data?.rootCauses;
    if (!rootCauses || !latestPeriod) return [];
    const ytdPeriodIds = new Set(
      monthlySummaries
        .filter((summary) => summary.year === latestPeriod.year)
        .filter((summary) => summary.month <= latestPeriod.month)
        .filter(
          (summary) =>
            selectedService === "all" || summary.serviceType === selectedService,
        )
        .map((summary) => summary.id),
    );

    return rootCauses
      .map((cause) => {
        const activePeriods = cause.periods.filter(
          (period) =>
            ytdPeriodIds.has(period.periodId) &&
            (selectedService === "all" ||
              period.serviceType === selectedService),
        );
        if (activePeriods.length === 0) return null;
        const findingsCount = activePeriods.reduce(
          (sum, period) => sum + period.findingsCount,
          0,
        );
        const affectedTickets = activePeriods.reduce(
          (sum, period) => sum + period.affectedTickets,
          0,
        );
        const criticalFindingsCount = activePeriods.reduce(
          (sum, period) => sum + period.criticalFindingsCount,
          0,
        );
        const activePeriodIds = new Set(
          activePeriods.map((period) => period.periodId),
        );
        return {
          ...cause,
          findingsCount,
          affectedTickets,
          criticalFindingsCount,
          evidence: cause.evidence.filter(
            (item) =>
              item.periodId !== null && activePeriodIds.has(item.periodId),
          ),
          ticketReferences: cause.ticketReferences?.filter((ref) =>
            activePeriodIds.has(ref.periodId),
          ),
          periods: activePeriods,
        };
      })
      .filter((cause): cause is NonNullable<typeof cause> => cause !== null)
      .sort((a, b) => {
        if (b.findingsCount !== a.findingsCount)
          return b.findingsCount - a.findingsCount;
        if (b.affectedTickets !== a.affectedTickets)
          return b.affectedTickets - a.affectedTickets;
        if (b.criticalFindingsCount !== a.criticalFindingsCount)
          return b.criticalFindingsCount - a.criticalFindingsCount;
        if (b.priority !== a.priority) return b.priority - a.priority;
        return a.label.localeCompare(b.label);
      });
  }, [data, latestPeriod, monthlySummaries, selectedService]);

  const masaKerja = useMemo(() => {
    return computeTenure(data?.peserta?.bergabung_date ?? null);
  }, [data?.peserta?.bergabung_date]);

  const availableServiceTypes = useMemo(() => {
    if (!temuan && phantomSessions.length === 0) return [];
    return VALID_SERVICE_TYPES.filter(
      (svc) =>
        (temuan ?? []).some((t) => t.service_type === svc) ||
        phantomSessions.some((session) => session.service_type === svc),
    );
  }, [temuan, phantomSessions]);

  const handleExport = useCallback(
    async (
      format: AgentReportFormat,
      exportContext: AgentHtmlExportContext = {},
      teamLabel?: string,
    ) => {
      // Data profil adalah sumber semua angka laporan. Tanpa data, yang bisa
      // terjadi hanya unduhan berisi tebakan — jadi gagal terukur, bukan diam.
      if (!data) {
        notify.error(
          EXPORT_ERROR_TITLE,
          "Data profil agen belum tersedia. Muat ulang halaman lalu coba lagi.",
        );
        return;
      }

      let objectUrl: string | null = null;
      try {
        const { generateHTML, buildAgentReportFileName } = await import(
          "../utils/exportAgentReport"
        );

        /**
         * Snapshot untuk Excel: state yang sedang tampil di
         * layar, jadi isi laporan tidak pernah berbeda dari yang dilihat
         * pengguna.
         */
        const snapshot = {
          data,
          monthlySummaries,
          temuanDisplayItems,
          topTickets,
          activeRootCauses,
          selectedYear,
          selectedService,
          context: exportContext,
        };
        let content: string | null = null;
        let mimeType: string;
        let extension: string;
        /**
         * Blob biner (Excel dan slide) memakai jalur sendiri: tanpa prefix BOM dan
         * tanpa `charset`. HTML tetap teks ber-BOM UTF-8.
         */
        let binaryContent: ArrayBuffer | null = null;

        // Dispatch eksplisit: format yang tidak dikenal gagal keras, bukan
        // diam-diam jatuh ke cabang HTML.
        switch (format) {
          case "xlsx": {
            // Generator Excel diimpor terpisah supaya `exceljs` hanya dimuat
            // saat Excel dipilih.
            const { generateAgentReportXlsx } = await import(
              "../utils/agentReportXlsx"
            );
            binaryContent = await generateAgentReportXlsx(snapshot);
            mimeType =
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            extension = "xlsx";
            break;
          }
          case "html-interactive":
          case "html-static": {
            const variant =
              format === "html-interactive" ? "interactive" : "static";
            content = generateHTML(
              data,
              monthlySummaries,
              temuanDisplayItems,
              topTickets,
              activeRootCauses,
              selectedYear,
              selectedService,
              variant,
              exportContext,
            );
            mimeType = "text/html;charset=utf-8;";
            extension = `${variant === "interactive" ? "interaktif" : "statis"}.html`;
            break;
          }
          case "slide-pptx":
          case "slide-pdf": {
            const { generateAgentSlideDownload } = await import("../utils/agentSlideDownload");
            ({ binaryContent, mimeType, extension } = await generateAgentSlideDownload(
              format, agentId, selectedYear, selectedService, teamLabel,
              // Slide kuadran memuat skor agen lain: hanya staf, seperti tab Matriks.
              exportContext.isStaff && exportContext.quickview?.combinedTeam?.scopeId
                ? {
                    id: exportContext.quickview.combinedTeam.scopeId,
                    label: exportContext.quickview.combinedTeam.scopeLabel,
                  }
                : null,
            ));
            break;
          }
          default:
            throw new Error(
              `format laporan tidak didukung: ${String(format)}`,
            );
        }

        // Fail-closed: kalau tidak ada isi teks maupun biner, jangan pernah
        // membuat file kosong yang unduhannya sukses padahal isinya tidak ada.
        if (binaryContent === null && content === null) {
          throw new Error(`format laporan tidak menghasilkan isi: ${format}`);
        }

        const bom = "\uFEFF";
        const blob =
          binaryContent !== null
            ? new Blob([binaryContent], { type: mimeType })
            : new Blob([bom + (content as string)], { type: mimeType });
        objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = buildAgentReportFileName({
          agentName: data.peserta.nama,
          agentId,
          year: selectedYear,
          extension,
        });
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (error) {
        // Kegagalan tidak boleh senyap: tanpa umpan balik ini pengguna hanya
        // melihat tombol yang "tidak terjadi apa-apa". Detail teknis tetap di
        // console supaya tidak membocorkan pesan mentah ke UI.
        console.error("[sidak] gagal membuat laporan audit", error);
        notify.error(
          EXPORT_ERROR_TITLE,
          actionableMessage(
            error,
            "Laporan tidak dapat dibuat. Muat ulang halaman lalu coba unduh ulang.",
          ),
        );
      } finally {
        // Jangan revoke pada task yang sama dengan `click()`: unduhan blob
        // dimulai asynchronous, jadi revoke langsung bisa membatalkan file
        // sebelum browser menulisnya. Blob URL juga dibersihkan otomatis saat
        // dokumen dibuang.
        if (objectUrl) {
          const url = objectUrl;
          window.setTimeout(() => URL.revokeObjectURL(url), 0);
        }
      }
    },
    [
      data,
      selectedYear,
      monthlySummaries,
      temuanDisplayItems,
      topTickets,
      activeRootCauses,
      selectedService,
      agentId,
    ],
  );

  const handleInputAudit = useCallback(() => {
    const folder = data?.peserta?.batch_name || data?.peserta?.tim || "";
    const params = new URLSearchParams({ folder, agent_id: agentId });
    window.location.assign(`/sidak/input?${params.toString()}`);
  }, [agentId, data]);

  const handleEdit = useCallback((item: TemuanDisplayItem) => {
    setEditingTemuan(item);
    setEditForm({
      nilai: item.nilai,
      ketidaksesuaian: item.ketidaksesuaian ?? "",
      sebaiknya: item.sebaiknya ?? "",
      tanggal_layanan: item.tanggal_layanan ?? "",
      tanggal_sampel: item.tanggal_sampel ?? "",
      serviceTime: timeDraft(item.service_type, item),
    });
  }, []);

  const handleEditSave = useCallback(async () => {
    if (!editingTemuan) return;
    setIsSubmitting(true);
    try {
      /**
       * Input `type="date"` mengembalikan `""` saat dikosongkan, dan `""` BUKAN
       * tanggal yang valid — backend akan menolaknya. Jadi tanggal kosong harus
       * dikirim sebagai `null` ("belum diisi"), sama seperti `useTemuanEdit`.
       * Tanpa ini, user yang sekadar menghapus tanggal mendapat error 400.
       */
      const { serviceTime, ...fields } = editForm;
      const payload = {
        ...fields,
        tanggal_layanan: fields.tanggal_layanan || null,
        tanggal_sampel: fields.tanggal_sampel || null,
        ...parseTimeDraft(editingTemuan.service_type, serviceTime),
      };
      await unwrapResponse(
        sidakClient.temuan[":id"].$put({
          param: { id: editingTemuan.id },
          json: payload,
        }),
      );
      setEditingTemuan(null);
      refetch();
    } catch (error) {
      notify.error("Temuan belum diperbarui", error instanceof Error ? error.message : "Coba lagi sebentar.");
    } finally {
      setIsSubmitting(false);
    }
  }, [editingTemuan, editForm, refetch]);

  const handleDelete = useCallback(
    async ({ id, indicatorName }: TemuanDisplayItem) => {
      const ok = await confirmDelete({
        title: "Hapus temuan ini?",
        description: `Temuan ${indicatorName} dihapus dan skor bulan itu dihitung ulang.`,
        confirmLabel: "Hapus temuan",
      });
      if (!ok) return;
      setDeletingId(id);
      try {
        await unwrapResponse(
          sidakClient.temuan[":id"].$delete({ param: { id } }),
        );
        notify.success("Temuan dihapus");
        refetch();
      } catch (error) {
        notify.error(
          "Temuan belum dihapus",
          actionableMessage(error, "Coba lagi sebentar."),
        );
      } finally {
        setDeletingId(null);
      }
    },
    [confirmDelete, refetch],
  );

  const handleYearChange = useCallback(
    (year: number) => {
      if (year === selectedYear) return;
      setSelectedYear(year);
      // Layanan terbaru dihitung ulang untuk tahun baru.
      setSelectedService("");
      setSelectedMonth(null);
      const endMonth = Math.max(getSidakLatestSelectableMonth(year), 1);
      setTrendStartMonth(1);
      setTrendEndMonth(endMonth);
      reportScope({ year, startMonth: 1, endMonth });
    },
    [reportScope, selectedYear],
  );

  const handleServiceChange = useCallback(
    (svc: string) => {
      setSelectedService(svc);
      setSelectedMonth(null);
      reportScope({ service: svc });
    },
    [reportScope],
  );

  const handleMonthSelect = useCallback((month: number) => {
    setSelectedMonth((prev) => (prev === month ? null : month));
  }, []);

  const handleTrendRangeChange = useCallback(
    (start: number, end: number) => {
      setTrendStartMonth(start);
      setTrendEndMonth(end);
      reportScope({ startMonth: start, endMonth: end });
    },
    [reportScope],
  );

  const handleAgentChange = useCallback((newAgentId: string) => {
    window.location.assign(`/sidak/agents/${newAgentId}`);
  }, []);

  return {
    data,
    loading,
    refetch,
    role,
    selectedYear,
    selectedService,
    selectedMonth,
    trendStartMonth,
    trendEndMonth,
    monthlySummaries,
    latestPeriod,
    previousPeriod,
    temuanDisplayItems,
    phantomSessionDisplayItems,
    topTickets,
    activeRootCauses,
    masaKerja,
    availableServiceTypes,
    monthsFull: MONTHS_FULL,
    handleAgentChange,
    editingTemuan,
    editForm,
    isSubmitting,
    deletingId,
    deleteConfirmer,
    setEditForm,
    setEditingTemuan,
    handleYearChange,
    handleServiceChange,
    handleMonthSelect,
    handleTrendRangeChange,
    handleExport,
    handleInputAudit,
    handleEdit,
    handleEditSave,
    handleDelete,
  };
}
