import { useMemo, useState } from "react";
import {
  SIDAK_QA_TARGET,
  type SidakRankingParameter,
  type TopAgentData,
} from "@trainers/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import StatePanel from "@/components/ui/state-panel";
import { useApi } from "../../hooks/useApi";
import { SERVICE_LABELS } from "../../lib/scoring";
import AgentQuadrantMatrix from "./AgentQuadrantMatrix";
import { formatSidakMonthRange } from "./SidakPageHeader";
import {
  DEFAULT_MATRIX_SETTINGS,
  QUADRANT_TITLES,
  buildMatrix,
  type MatrixSettings,
} from "./agent-quadrant";

interface RankingResponse {
  rankings: TopAgentData[];
  parameters?: SidakRankingParameter[];
}

type Props = {
  agentId: string;
  agentName: string;
  year: number;
  service: string;
  startMonth: number;
  endMonth: number;
  /**
   * Tim agen sekarang (folder induk di Profiler, "Tim Call — Semua batch").
   * `undefined` = masih dimuat; `null` = tidak diketahui, pakai semua tim.
   */
  team: { id: string; label: string } | null | undefined;
};

const HEADING_ID = "agent-matrix-heading";

/**
 * Detail agen → tab Matriks: posisi agen di matriks kuadran Ranking (skor QA
 * × temuan), dibanding agen di tim yang sama sekarang (folder Profiler, semua
 * batch) untuk layanan, tahun, dan rentang bulan yang sama. Agen yang sudah
 * pindah tim tidak ikut walau temuan lamanya ada di layanan ini. Hanya untuk
 * staf (`sidak.read`).
 */
export default function AgentMatrixPosition({
  agentId,
  agentName,
  year,
  service,
  startMonth,
  endMonth,
  team,
}: Props) {
  const folder = team === undefined ? null : (team?.id ?? "ALL");
  const query = useMemo(() => {
    const p = new URLSearchParams();
    p.set("period", "range");
    p.set("startMonth", String(startMonth));
    p.set("endMonth", String(endMonth));
    p.set("service_type", service);
    p.set("year", String(year));
    p.set("folder", folder ?? "ALL");
    return p.toString();
  }, [startMonth, endMonth, service, year, folder]);
  // Tunggu tim agen diketahui supaya ranking tidak diminta dua kali.
  const path = folder === null ? null : `/sidak/ranking?${query}`;
  const result = useApi<RankingResponse>(path, { reuseRecent: true });
  const { loading, error, refetch } = result;
  // Data rentang/layanan sebelumnya tidak ditampilkan dengan kalimat baru.
  const data = result.dataPath === path ? result.data : null;
  const [settings, setSettings] = useState<MatrixSettings>(
    DEFAULT_MATRIX_SETTINGS,
  );

  const agents = useMemo(() => data?.rankings ?? [], [data?.rankings]);
  const own = useMemo(
    () =>
      buildMatrix(agents, {
        parameter: null,
        mode: settings.mode,
        split: settings.split,
      }).points.find((p) => p.agent.agentId === agentId),
    [agents, agentId, settings.mode, settings.split],
  );
  const serviceLabel =
    SERVICE_LABELS[service as keyof typeof SERVICE_LABELS] ?? service;
  const range = formatSidakMonthRange(startMonth, endMonth, year);
  const teamLabel = team?.label ?? "semua tim";

  let body;
  if (error && !loading && path) {
    body = (
      <StatePanel
        type="error"
        title="Matriks belum bisa dimuat"
        description="Data ranking untuk matriks tidak terbaca."
        action={
          <Button
            type="button"
            variant="outline"
            className="h-9 any-pointer-coarse:min-h-[44px]"
            onClick={() => void refetch()}
          >
            Coba lagi
          </Button>
        }
      />
    );
  } else if (!data) {
    body = (
      <div
        role="status"
        aria-label="Memuat matriks"
        className="flex flex-col gap-3"
      >
        <Skeleton className="h-5 w-3/4 rounded-md motion-reduce:animate-none" />
        <Skeleton className="h-[380px] rounded-xl motion-reduce:animate-none" />
      </div>
    );
  } else if (!own) {
    body = (
      <StatePanel
        type="empty"
        title={`Agen ini belum punya audit ${serviceLabel} di ${teamLabel} pada rentang ini, jadi belum ada titiknya di matriks.`}
        description="Pilih layanan atau tahun lain, atau ubah rentang bulan di atas."
      />
    );
  } else {
    body = (
      <>
        <p className="max-w-[80ch] text-body text-fg2">
          <span className="font-semibold text-foreground">
            {agentName} ada di kuadran {QUADRANT_TITLES[own.quadrant]}
          </span>
          , dibanding {agents.length - 1} agen lain di {teamLabel}, layanan{" "}
          {serviceLabel}, {range}. Arahkan kursor atau ketuk titik lain untuk
          melihat namanya.
        </p>
        <AgentQuadrantMatrix
          agents={agents}
          parameters={data.parameters ?? []}
          settings={settings}
          onSettingsChange={setSettings}
          focusAgentId={agentId}
        />
      </>
    );
  }

  return (
    <section
      aria-labelledby={HEADING_ID}
      className="flex min-w-0 flex-col gap-3"
    >
      <div className="flex flex-col gap-0.5">
        <h2
          id={HEADING_ID}
          className="font-display text-h2 font-bold tracking-tight text-foreground"
        >
          Posisi di matriks
        </h2>
        <p className="text-label text-fg2">
          Skor QA dan jumlah temuan dibanding agen lain di tim yang sama
          sekarang, dengan garis tengah target {SIDAK_QA_TARGET} dan rata-rata
          temuan. Rentang bulan sama dengan tab Tren.
        </p>
      </div>
      {body}
    </section>
  );
}
