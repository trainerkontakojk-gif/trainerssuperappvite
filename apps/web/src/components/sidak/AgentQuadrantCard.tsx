import { Link } from "@tanstack/react-router";
import type { TopAgentData } from "@trainers/types";
import { formatSidakScore } from "../../utils/sidakScoreStatus";
import {
  agentFindings,
  formatMatrixNumber,
  topAgentParameter,
} from "./agent-quadrant";

interface Props {
  agent: TopAgentData;
  /** Parameter matriks yang aktif; `null` = semua parameter. */
  parameterName: string | null;
  /** Tautan ke detail agen (disembunyikan untuk agen yang sedang dibuka). */
  showLink: boolean;
}

/**
 * Isi kartu rincian titik matriks agen. Dipakai tab Matriks Ranking, matriks
 * detail agen, dan Posisi agen di Dashboard SIDAK supaya isinya sama.
 */
export function AgentQuadrantCardBody({
  agent,
  parameterName,
  showLink,
}: Props) {
  return (
    <>
      <h3 className="font-display text-h3 font-bold leading-tight text-foreground">
        {agent.nama}
      </h3>
      <p className="mb-2 text-caption text-muted-foreground">
        {[agent.tim, agent.batch].filter(Boolean).join(" · ")}
        {agent.sessions !== undefined ? ` · ${agent.sessions} sesi audit` : ""}
      </p>
      <dl className="grid grid-cols-[auto_auto] gap-x-3 gap-y-0.5">
        <dt className="text-fg2">Skor QA</dt>
        <dd className="text-right font-semibold tabular-nums">
          {formatSidakScore(agent.score)}
        </dd>
        <dt className="text-fg2">Total temuan</dt>
        <dd className="text-right font-semibold tabular-nums">
          {agent.defects}
        </dd>
        {parameterName ? (
          <>
            <dt className="text-fg2">{parameterName}</dt>
            <dd className="text-right font-semibold tabular-nums">
              {agentFindings(agent, parameterName)}
            </dd>
          </>
        ) : null}
        {agent.sessions ? (
          <>
            <dt className="text-fg2">Temuan per sesi</dt>
            <dd className="text-right font-semibold tabular-nums">
              {formatMatrixNumber(agent.defects / agent.sessions)}
            </dd>
          </>
        ) : null}
        <dt className="text-fg2">Paling sering</dt>
        <dd className="text-right font-semibold">
          {topAgentParameter(agent) ?? "–"}
        </dd>
      </dl>
      {showLink ? (
        <Link
          to="/sidak/agents/$id"
          params={{ id: agent.agentId }}
          className="mt-2.5 inline-flex min-h-[32px] items-center font-semibold text-foreground underline underline-offset-4 any-pointer-coarse:min-h-[44px]"
        >
          Buka detail agen
        </Link>
      ) : null}
    </>
  );
}
