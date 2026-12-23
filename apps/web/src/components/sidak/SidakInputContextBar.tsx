import { Fragment, useMemo, type ReactNode } from "react";
import { Search } from "lucide-react";
import { formatWibDay, type QAIndicator, type QAPeriod } from "@trainers/types";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "@/components/ui/combobox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { SidakInputAgent } from "../../lib/sidak-input-agents";
import { SERVICE_LABELS } from "../../lib/scoring";
import { periodLabel, SERVICE_TYPES } from "./sidak-input.constants";

type ServiceType = QAIndicator["service_type"];

interface Props {
  folders: { id: string; name: string }[];
  folder: string | null;
  onFolderChange: (folder: string) => void;

  agents: SidakInputAgent[];
  agent: SidakInputAgent | null;
  loadingAgents: boolean;
  onAgentChange: (agent: SidakInputAgent) => void;

  periods: QAPeriod[];
  periodId: string | null;
  onPeriodChange: (periodId: string) => void;

  service: ServiceType | "";
  onServiceChange: (service: ServiceType) => void;
  /** Tim Mix: layanan wajib dipilih sebelum temuan dimuat. */
  serviceRequired: boolean;
}

const triggerClassName =
  "!h-[44px] w-full min-w-0 rounded-lg border-border bg-background px-3 text-label text-foreground hover:bg-muted/60 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40";

function normalize(value: string): string {
  return value
    .toLocaleLowerCase("id-ID")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function agentMeta(agent: SidakInputAgent): string {
  return [agent.tim, agent.batch_name].filter(Boolean).join(" · ");
}

type Step = "Folder" | "Agen" | "Periode" | "Layanan";

/** Kolom kosong pertama dalam urutan pengisian; `null` bila semua terisi. */
function nextStep(
  hasFolder: boolean,
  hasAgent: boolean,
  hasPeriod: boolean,
  hasService: boolean,
): Step | null {
  if (!hasFolder) return "Folder";
  if (!hasAgent) return "Agen";
  if (!hasPeriod) return "Periode";
  if (!hasService) return "Layanan";
  return null;
}

function Field({
  id,
  label,
  isNext,
  className = "",
  children,
}: {
  id: string;
  label: Step;
  isNext: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 ${className}`}>
      <div className="mb-1.5 flex min-w-0 items-center gap-2">
        <Label
          htmlFor={id}
          className="text-caption font-medium text-muted-foreground"
        >
          {label}
        </Label>
        {isNext ? (
          <span
            data-testid="sidak-input-next-step"
            data-field={label}
            className="truncate text-caption font-medium text-info"
          >
            ← Isi ini dulu
          </span>
        ) : null}
      </div>
      {children}
    </div>
  );
}

/**
 * Bar konteks audit: Folder, Agen (cari), Periode, Layanan dalam satu fieldset.
 * Presentasional; state dan pemuatan data dimiliki halaman.
 */
export default function SidakInputContextBar({
  folders,
  folder,
  onFolderChange,
  agents,
  agent,
  loadingAgents,
  onAgentChange,
  periods,
  periodId,
  onPeriodChange,
  service,
  onServiceChange,
  serviceRequired,
}: Props) {
  const folderItems = useMemo(
    () => folders.map((f) => ({ value: f.name, label: f.name })),
    [folders],
  );
  const periodItems = useMemo(
    () => periods.map((p) => ({ value: p.id, label: periodLabel(p) })),
    [periods],
  );
  const periodGroups = useMemo(() => {
    const byYear = new Map<number, QAPeriod[]>();
    for (const p of periods) {
      const list = byYear.get(p.year);
      if (list) list.push(p);
      else byYear.set(p.year, [p]);
    }
    return Array.from(byYear.entries())
      .sort(([a], [b]) => b - a)
      .map(([year, items]) => ({ year, items }));
  }, [periods]);
  const serviceItems = useMemo(
    () => SERVICE_TYPES.map((s) => ({ value: s, label: SERVICE_LABELS[s] })),
    [],
  );
  const sortedAgents = useMemo(
    () => [...agents].sort((a, b) => a.nama.localeCompare(b.nama, "id-ID")),
    [agents],
  );

  const hasAgent = agent !== null;
  const agentEmptyText = loadingAgents
    ? "Memuat daftar agen…"
    : "Tidak ada agen yang cocok.";
  const serviceHintId = "sidak-input-service-hint";
  const step = nextStep(
    folder !== null,
    hasAgent,
    periodId !== null,
    service !== "",
  );
  const nextAttr = (field: Step) => ({
    "data-next-step": step === field ? "true" : "false",
  });

  return (
    <fieldset className="min-w-0 space-y-3 border-0 p-0">
      <legend className="sr-only">Konteks audit</legend>
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.7fr)]">
        <Field
          id="sidak-input-folder"
          label="Folder"
          isNext={step === "Folder"}
          className="col-span-2 lg:col-span-1"
        >
          <Select
            items={folderItems}
            value={folder}
            onValueChange={(value) => {
              if (value !== null) onFolderChange(value);
            }}
          >
            <SelectTrigger
              id="sidak-input-folder"
              aria-label="Folder"
              {...nextAttr("Folder")}
              className={`${triggerClassName} sidak-next-step`}
            >
              <SelectValue placeholder="Pilih folder" />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectGroup>
                {folders.map((f) => (
                  <SelectItem key={f.id} value={f.name}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>

        <Field
          id="sidak-input-agent"
          label="Agen"
          isNext={step === "Agen"}
          className="col-span-2 lg:col-span-1"
        >
          <Combobox
            items={sortedAgents}
            value={agent}
            disabled={folder === null}
            autoHighlight
            isItemEqualToValue={(a: SidakInputAgent, b: SidakInputAgent) =>
              a.id === b.id
            }
            itemToStringLabel={(item: SidakInputAgent | null) =>
              item?.nama ?? ""
            }
            itemToStringValue={(item: SidakInputAgent | null) => item?.id ?? ""}
            filter={(item: SidakInputAgent, query: string) =>
              normalize(
                `${item.nama} ${item.tim ?? ""} ${item.batch_name ?? ""}`,
              ).includes(normalize(query))
            }
            onValueChange={(item: SidakInputAgent | null) => {
              if (item) onAgentChange(item);
            }}
          >
            <ComboboxTrigger
              id="sidak-input-agent"
              aria-label="Agen"
              {...nextAttr("Agen")}
              render={
                <Button
                  type="button"
                  variant="outline"
                  className="sidak-next-step !h-[44px] w-full justify-between px-3 font-normal"
                />
              }
            >
              <span className="inline-flex min-w-0 items-center gap-2">
                <Search
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
                {agent ? (
                  <span className="truncate">
                    {agent.nama}
                    {agent.tim ? (
                      <span className="text-muted-foreground">
                        {" "}
                        · {agent.tim}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="truncate text-muted-foreground">
                    Cari agen…
                  </span>
                )}
              </span>
            </ComboboxTrigger>
            <ComboboxContent
              align="start"
              className="group/combobox-content min-w-[min(22rem,calc(100vw-2rem))]"
            >
              <div className="border-b border-border p-1">
                <ComboboxInput
                  aria-label="Cari agen"
                  placeholder="Cari nama, tim, atau batch…"
                />
              </div>
              <ComboboxEmpty>{agentEmptyText}</ComboboxEmpty>
              <ComboboxList>
                {(item: SidakInputAgent) => (
                  <ComboboxItem key={item.id} value={item}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">
                        {item.nama}
                        {item.lastWorkingDate
                          ? ` · Hari terakhir ${formatWibDay(item.lastWorkingDate)}`
                          : ""}
                      </span>
                      <span className="mt-0.5 block truncate text-caption text-muted-foreground">
                        {agentMeta(item) || "-"}
                      </span>
                    </span>
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </Field>

        <Field
          id="sidak-input-period"
          label="Periode"
          isNext={step === "Periode"}
        >
          <Select
            items={periodItems}
            value={periodId}
            disabled={!folder || loadingAgents}
            onValueChange={(value) => {
              if (value !== null) onPeriodChange(value);
            }}
          >
            <SelectTrigger
              id="sidak-input-period"
              aria-label="Periode"
              {...nextAttr("Periode")}
              className={`${triggerClassName} sidak-next-step`}
            >
              <SelectValue placeholder="Pilih periode" />
            </SelectTrigger>
            <SelectContent align="start">
              {periodGroups.map((group, idx) => (
                <Fragment key={group.year}>
                  {idx > 0 ? <SelectSeparator /> : null}
                  <SelectGroup>
                    <SelectLabel>{group.year}</SelectLabel>
                    {group.items.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {periodLabel(p)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </Fragment>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field
          id="sidak-input-service"
          label="Layanan"
          isNext={step === "Layanan"}
        >
          <Select
            items={serviceItems}
            value={service === "" ? null : service}
            disabled={!hasAgent}
            onValueChange={(value) => {
              if (value !== null) onServiceChange(value as ServiceType);
            }}
          >
            <SelectTrigger
              id="sidak-input-service"
              aria-label="Layanan"
              aria-describedby={serviceRequired ? serviceHintId : undefined}
              aria-invalid={
                serviceRequired && service === "" ? true : undefined
              }
              {...nextAttr("Layanan")}
              className={`${triggerClassName} sidak-next-step`}
            >
              <SelectValue placeholder="Pilih layanan" />
            </SelectTrigger>
            <SelectContent align="start">
              <SelectGroup>
                {SERVICE_TYPES.map((s) => (
                  <SelectItem key={s} value={s}>
                    {SERVICE_LABELS[s]}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      </div>
      {serviceRequired ? (
        <p id={serviceHintId} className="text-label text-muted-foreground">
          Tim Mix menangani lebih dari satu layanan. Pilih layanan audit agar
          temuan tersimpan pada layanan yang benar.
        </p>
      ) : null}
    </fieldset>
  );
}
