import {
  can,
  getSidakOpenPeriod,
  type HomeAttentionItem,
  type HomeAttentionKind,
  type HomeAttentionResponse,
} from "@trainers/types";
import type { Actor } from "../../middleware/role";
import { getPendingLeaderRequests } from "../admin-service";
import * as sidakService from "../sidak-service";
import { getCoachingChanges } from "../tna/agent-priority";
import { getUpcomingBirthdays } from "../profiler-service";

type Source = {
  kind: HomeAttentionKind;
  load: () => Promise<HomeAttentionItem | null>;
};

/**
 * Item "Perlu perhatian" di Beranda. Setiap sumber memakai ulang fungsi dan
 * scope yang sama dengan halaman asalnya, hanya dijalankan bila capability
 * peran mengizinkan, dan tidak saling menggagalkan.
 */
export async function getHomeAttention(
  actor: Actor,
): Promise<HomeAttentionResponse> {
  const current = getSidakOpenPeriod();
  const sources: Source[] = [];

  if (can(actor.role, "admin.leaderAccess")) {
    sources.push({
      kind: "leader_access_pending",
      // Sumber yang sama dengan `GET /admin/leader-requests/pending`.
      load: async () => {
        const count = (await getPendingLeaderRequests()).length;
        return { kind: "leader_access_pending", count, scope: "all" };
      },
    });
  }

  if (can(actor.role, "sidak.read")) {
    sources.push({
      kind: "agents_below_target",
      // Periode acuan dan scope yang sama dengan daftar agen.
      load: async () => {
        const [accessibleIds, filterScope] = await Promise.all([
          sidakService.getAccessibleAgentIds(actor.id, actor.role),
          sidakService.getAccessibleSidakFilters(actor.id, actor.role),
        ]);
        const latestAudit = (year: number) =>
          sidakService.getAgentDirectorySummary(
            year,
            accessibleIds ?? undefined,
            false,
            filterScope?.allowedServices ?? undefined,
            "latest",
          );
        let directory = await latestAudit(current.year);
        // Awal periode Januari: audit terbaru masih di tahun sebelumnya.
        if (directory.period.latestMonth === null)
          directory = await latestAudit(current.year - 1);
        const { agents, period } = directory;
        const atRisk = agents.filter(
          (agent) => agent.atRisk && agent.avgScore !== null,
        );
        // Tiga yang paling jauh dari target; seri dipecah nama seperti urutan
        // direktori, jadi Beranda dan halaman Agen menyebut orang yang sama.
        const worstAgents = [...atRisk]
          .sort(
            (a, b) =>
              a.avgScore! - b.avgScore! ||
              a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }),
          )
          .slice(0, 3)
          .map((agent) => ({
            agentId: agent.id,
            nama: agent.nama,
            score: agent.avgScore!,
          }));
        return {
          kind: "agents_below_target",
          count: atRisk.length,
          scope: accessibleIds === null ? "all" : "team",
          period: { year: period.year, month: period.month },
          worstAgents,
        };
      },
    });
  }

  if (can(actor.role, "tna.read")) {
    sources.push({
      kind: "coaching_changes",
      // Perhitungan yang sama dengan halaman TNA → Prioritas agen.
      load: async () => {
        const changes = await getCoachingChanges();
        if (!changes) return null;
        const brief = (people: { nama: string }[]) => ({
          count: people.length,
          names: people.slice(0, 3).map((person) => person.nama),
        });
        const [previous, latest] = changes.history.slice(-2);
        return {
          kind: "coaching_changes",
          count: changes.entered.length + changes.left.length,
          scope: "all",
          period: changes.period,
          coaching: {
            total: latest!.count,
            previousTotal: previous!.count,
            entered: brief(changes.entered),
            left: brief(changes.left),
          },
        };
      },
    });
  }

  if (can(actor.role, "sidak.config.manage")) {
    sources.push({
      kind: "qa_period_missing",
      load: async () => {
        const periods = await sidakService.getPeriods();
        const exists = periods.some(
          (period) =>
            period.year === current.year && period.month === current.month,
        );
        return {
          kind: "qa_period_missing",
          count: exists ? 0 : 1,
          scope: "all",
          period: current,
        };
      },
    });
  }

  if (can(actor.role, "participants.readAll")) {
    sources.push({
      kind: "upcoming_birthday",
      // Fungsi yang sama dengan `GET /profiler/peserta/upcoming-birthdays`;
      // `participants.readAll` berarti tanpa batas peserta (scope `all`).
      load: async () => {
        const [nearest] = await getUpcomingBirthdays(1, null);
        if (!nearest) return null;
        return {
          kind: "upcoming_birthday",
          count: 1,
          scope: "all",
          birthday: {
            pesertaId: nearest.id,
            nama: nearest.nama,
            tglLahir: nearest.tgl_lahir,
            batchName: nearest.batch_name,
            daysUntil: nearest.daysUntil,
            age: nearest.age,
          },
        };
      },
    });
  }

  const results = await Promise.allSettled(sources.map((s) => s.load()));
  const items: HomeAttentionItem[] = [];
  let partial = false;
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      partial = true;
      console.error(
        `[home/attention] sumber ${sources[index]!.kind} gagal dimuat`,
        result.reason instanceof Error ? result.reason.message : result.reason,
      );
      return;
    }
    if (result.value && result.value.count > 0) items.push(result.value);
  });

  return { items, partial };
}
