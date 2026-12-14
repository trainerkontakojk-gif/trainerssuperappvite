import type { TnaParameterDetail } from "@trainers/types";
import { deriveAgentRootCauses } from "../sidak/agent-root-causes";
import type { ListTnaParametersArgs } from "./parameters";
import { getTnaParameterAnalysis } from "./analysis";
import { listTnaPrograms } from "./read-service";
import { withProfilerPhotoUrls } from "../profiler-photo-storage";
export { TnaIndicatorNotFoundError } from "./analysis";

export async function getTnaParameterDetail(
  args: Omit<ListTnaParametersArgs, "listingScope"> & { indicatorId: string },
): Promise<TnaParameterDetail> {
  const { metrics, findings, period } = await getTnaParameterAnalysis(args);
  const clusters = deriveAgentRootCauses({
    temuan: findings.map((row) => ({
      ...row,
      service_type: args.serviceType,
      nilai: row.nilai ?? 3,
      is_phantom_padding: row.is_phantom_padding === true,
      tahun: period.year,
    })),
    indicators: [
      {
        id: args.indicatorId,
        service_type: args.serviceType,
        name: metrics.parameterName,
        category: metrics.category,
        bobot: 1,
        has_na: false,
      },
    ],
    periodById: new Map([[period.id, period]]),
    serviceType: args.serviceType,
  });
  const affected = new Map<
    string,
    TnaParameterDetail["affected_agents"][number]
  >();
  for (const row of findings) {
    const agent = affected.get(row.peserta_id);
    if (agent) agent.findings++;
    else
      affected.set(row.peserta_id, {
        peserta_id: row.peserta_id,
        nama: row.profiler_peserta?.nama ?? null,
        tim: row.profiler_peserta?.tim ?? null,
        foto_url: null,
        photo_frame: null,
        findings: 1,
      });
  }
  await attachAgentPhotos(args.supabase, affected);
  const tickets = new Map<
    string,
    TnaParameterDetail["sample_tickets"][number]
  >();
  for (const row of findings) {
    const ticket = row.no_tiket?.trim();
    if (!ticket || tickets.has(ticket.toUpperCase())) continue;
    tickets.set(ticket.toUpperCase(), {
      id: row.id,
      peserta_id: row.peserta_id,
      no_tiket: ticket,
      ketidaksesuaian: row.ketidaksesuaian,
      sebaiknya: row.sebaiknya,
    });
    if (tickets.size === 10) break;
  }
  const programs = await listTnaPrograms(args.supabase);
  return {
    metrics,
    affected_agents: [...affected.values()].sort(
      (a, b) =>
        b.findings - a.findings || a.peserta_id.localeCompare(b.peserta_id),
    ),
    clusters,
    sample_tickets: [...tickets.values()],
    suggested_programs: programs.filter(
      (program) =>
        (program.service_types.length === 0 ||
          program.service_types.includes(args.serviceType)) &&
        program.trigger_clusters.some((cluster) =>
          clusters.some((result) => result.clusterId === cluster),
        ),
    ),
  };
}

/**
 * Foto Profiler agen terdampak, dibaca dengan klien pengguna yang sama dengan
 * temuannya lalu ditandatangani. Foto hanya hiasan: bila gagal dibaca, daftar
 * tetap tampil dengan inisial.
 */
async function attachAgentPhotos(
  supabase: Parameters<typeof getTnaParameterDetail>[0]["supabase"],
  affected: Map<string, TnaParameterDetail["affected_agents"][number]>,
) {
  type PhotoRow = {
    id: string;
    foto_url: string | null;
    photo_frame: TnaParameterDetail["affected_agents"][number]["photo_frame"];
  };
  const ids = [...affected.keys()];
  const found: PhotoRow[] = [];
  // Potong per 100 id supaya URL PostgREST tetap pendek.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase
      .from("profiler_peserta")
      .select("id, foto_url, photo_frame")
      .in("id", ids.slice(i, i + 100));
    if (error) {
      console.warn("[tna] affected agent photos unavailable", {
        code: error.code,
      });
      return;
    }
    found.push(...((data ?? []) as PhotoRow[]));
  }
  if (!found.length) return;
  const rows = await withProfilerPhotoUrls(found);
  for (const row of rows) {
    const agent = affected.get(row.id);
    if (!agent) continue;
    agent.foto_url = row.foto_url ?? null;
    agent.photo_frame = row.photo_frame ?? null;
  }
}
