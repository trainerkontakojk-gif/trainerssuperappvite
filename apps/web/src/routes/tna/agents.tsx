import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useState } from "react";
import {
  VALID_SERVICE_TYPES,
  type ServiceType,
  type TnaAgentCategory,
  type TnaAgentPriority,
  type TnaAgentPriorityList,
} from "@trainers/types";
import StatePanel from "@/components/ui/state-panel";
import { Button } from "@/components/ui/button";
import { PersonPhoto } from "@/components/ui/person-photo";
import { cn } from "@/lib/utils";
import { useApi } from "../../hooks/useApi";
import { SERVICE_LABELS } from "../../lib/scoring";
import type { TnaAgentsSearch } from "../../router/tna";
import {
  agentTags,
  categoryHelp,
  categoryLabels,
  categoryTone,
  downloadAgentsXlsx,
  monthAbbr,
  monthRange,
  scoreText,
} from "./agent-priority-copy";
import { CoachingChanges } from "./CoachingChanges";
import { DataTable, Field, State, StatusDot, Surface } from "./shared";
import { TnaTabs } from "./TnaTabs";
import { selectClass, tnaLinkClass } from "./utils";

const isLow = (score: number | null, target: number) =>
  score !== null && score < target;

function AgentRow({
  agent: a,
  target,
}: {
  agent: TnaAgentPriority;
  target: number;
}) {
  return (
    <tr className="max-sm:relative">
      <td>
        <div className="flex items-center gap-3">
          <PersonPhoto
            name={a.nama}
            src={a.foto_url}
            personId={a.peserta_id}
            frame={a.photo_frame}
            size="md"
            alt=""
            lazy
          />
          <div className="min-w-0">
            <Link
              to="/tna/agen/$id"
              params={{ id: a.peserta_id }}
              className={cn(
                tnaLinkClass,
                // Baris bertumpuk di HP diketuk utuh lewat lapisan ::after.
                "inline-flex items-center max-sm:min-h-[44px] max-sm:after:absolute max-sm:after:inset-0",
              )}
            >
              {a.nama}
            </Link>
            <p className="text-caption text-fg2">
              {[SERVICE_LABELS[a.service_type], ...agentTags(a)].join(" · ")}
            </p>
          </div>
        </div>
      </td>
      <td data-label="Fokus" className="sm:max-w-[320px]">
        {a.focus?.name ?? "–"}
      </td>
      {a.months.map((m) => (
        <td
          key={m.month}
          data-label={monthAbbr(m)}
          className={cn(
            "num",
            isLow(m.score, target) && "font-semibold text-destructive-text",
          )}
        >
          {scoreText(m.score)}
        </td>
      ))}
      <td data-label="Rata-rata" className="num font-semibold">
        {scoreText(a.mean)}
      </td>
    </tr>
  );
}

/** TNA opens here: which agents need coaching, from closed SIDAK periods. */
export default function TnaAgentsPage() {
  const search = useSearch({ from: "/tna" });
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [downloadFailed, setDownloadFailed] = useState(false);
  const response = useApi<TnaAgentPriorityList>("/tna/agents", {
    reuseRecent: true,
  });
  const data = response.data;
  const category = search.kategori ?? "coaching";
  const update = (next: TnaAgentsSearch) =>
    navigate({ to: "/tna", search: { ...search, ...next }, replace: true });

  const wanted = name.trim().toLocaleLowerCase("id");
  const matching = (data?.agents ?? []).filter(
    (a) =>
      (!search.layanan || a.service_type === search.layanan) &&
      a.nama.toLocaleLowerCase("id").includes(wanted),
  );
  const count = (c: TnaAgentCategory) =>
    matching.filter((a) => a.category === c).length;
  const shown = matching.filter((a) => a.category === category);
  const categories = (Object.keys(categoryLabels) as TnaAgentCategory[]).filter(
    (c) =>
      c !== "data_kurang" ||
      c === category ||
      data?.agents.some((a) => a.category === c),
  );
  const services = VALID_SERVICE_TYPES.filter((s) =>
    data?.agents.some((a) => a.service_type === s),
  );
  const months = data?.agents[0]?.months;

  return (
    <Surface
      title="Prioritas agen"
      description="Agen yang perlu coaching, dipantau, atau cukup dipertahankan, dari skor QA tiga periode SIDAK terakhir yang sudah ditutup."
      meta={
        months
          ? `${monthRange(months[0]!, months[2]!)} · target ${data!.target}`
          : undefined
      }
      actions={
        data?.period && matching.length > 0 ? (
          <Button
            variant="outline"
            className="min-h-[44px]"
            onClick={() => {
              setDownloadFailed(false);
              downloadAgentsXlsx(data.period!, matching).catch(() =>
                setDownloadFailed(true),
              );
            }}
          >
            <Download data-icon="inline-start" aria-hidden="true" />
            Unduh Excel
          </Button>
        ) : undefined
      }
    >
      <TnaTabs current="agen" />
      {downloadFailed && (
        <StatePanel
          type="error"
          compact
          title="File Excel belum bisa dibuat"
          description="Coba unduh sekali lagi."
        />
      )}
      <State
        loading={response.loading}
        error={response.error}
        retry={response.refetch}
        skeleton={{ rows: 6, columns: 6 }}
      />
      {!response.loading && !response.error && data && !data.period && (
        <StatePanel
          type="empty"
          title="Belum ada periode SIDAK yang ditutup"
          description="Prioritas agen muncul setelah ada periode QA yang selesai dan berisi audit."
        />
      )}
      {!response.loading && !response.error && data?.period && (
        <>
          <div
            role="group"
            aria-label="Kategori"
            className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
          >
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === category}
                onClick={() =>
                  update({ kategori: c === "coaching" ? undefined : c })
                }
                className={cn(
                  "min-h-[44px] rounded-xl border bg-surface px-4 py-3 text-left transition-colors duration-150 hover:bg-muted focus-visible:outline-2 focus-visible:outline-foreground sm:min-w-[150px] sm:flex-1",
                  c === category
                    ? "border-foreground ring-1 ring-foreground"
                    : "border-border",
                )}
              >
                <StatusDot tone={categoryTone[c]}>{categoryLabels[c]}</StatusDot>
                <span className="block font-display text-h1 font-bold tabular-nums">
                  {count(c)}
                </span>
              </button>
            ))}
          </div>
          <CoachingChanges open={search.perubahan === true} />
          <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
            <Field label="Layanan">
              <select
                className={selectClass}
                value={search.layanan ?? ""}
                onChange={(e) =>
                  update({
                    layanan: (e.target.value || undefined) as
                      | ServiceType
                      | undefined,
                  })
                }
              >
                <option value="">Semua layanan</option>
                {services.map((s) => (
                  <option key={s} value={s}>
                    {SERVICE_LABELS[s]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cari nama agen">
              <input
                type="search"
                className={selectClass}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          </div>
          <section aria-label={categoryLabels[category]} className="space-y-3">
            <p className="max-w-[72ch] text-label text-fg2">
              {categoryHelp[category]}
            </p>
            {shown.length === 0 ? (
              <StatePanel
                type="empty"
                title="Tidak ada agen untuk pilihan ini"
                description="Ganti kategori, layanan, atau nama."
              />
            ) : (
              <DataTable label="Daftar agen">
                <thead>
                  <tr>
                    <th scope="col">Agen</th>
                    <th scope="col">Fokus</th>
                    {months!.map((m) => (
                      <th key={m.month} scope="col" className="num">
                        {monthAbbr(m)}
                      </th>
                    ))}
                    <th scope="col" className="num">
                      Rata-rata
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => (
                    <AgentRow key={a.peserta_id} agent={a} target={data.target} />
                  ))}
                </tbody>
              </DataTable>
            )}
          </section>
        </>
      )}
    </Surface>
  );
}
