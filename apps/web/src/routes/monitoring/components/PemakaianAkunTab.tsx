import { useEffect, useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import {
  ACCOUNT_USAGE_DAY_OPTIONS,
  type AccountUsageItem,
} from "@trainers/types";
import { Alert, AlertDescription } from "../../../components/ui/alert";
import { Button } from "../../../components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Skeleton } from "../../../components/ui/skeleton";
import { aiClient, unwrapResponse } from "../../../lib/api";
import { formatSessionDateTime, mapError } from "../utils/formatting";
import { UsagePanel } from "./usage/UsageParts";
import { formatCount, usageRoleLabel } from "./usage/totals";
import { rowMotion } from "@/components/motion/rowMotion";
import { CountUp } from "@/components/motion/CountUp";

/** Nama menu untuk bagian pertama alamat API (/api/v1/<menu>/...). */
const MODULE_LABELS: Record<string, string> = {
  admin: "Admin",
  ai: "Monitoring & AI",
  home: "Beranda",
  kegiatan: "Kegiatan",
  ketik: "KETIK",
  pdkt: "PDKT",
  practice: "Riwayat latihan",
  profiler: "Profiler",
  sidak: "SIDAK",
  telefun: "Telefun",
  tna: "TNA",
  latar_belakang: "Proses latar belakang",
  lainnya: "Lainnya",
};

const DAY_OPTIONS = ACCOUNT_USAGE_DAY_OPTIONS.map((days) => ({
  value: String(days),
  label: `${days} hari terakhir`,
}));

const th = "px-4 py-2.5 font-medium";
const td = "px-4 py-2 text-right tabular-nums";

function moduleLabel(module: string | null): string {
  if (!module) return "-";
  return MODULE_LABELS[module] ?? module;
}

/** Ukuran data dalam MB (atau KB bila kecil), format Indonesia. */
function formatBytes(bytes: number): string {
  if (bytes <= 0) return "-";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024)).toLocaleString("id-ID")} KB`;
  }
  const mb = bytes / (1024 * 1024);
  return `${mb.toLocaleString("id-ID", {
    maximumFractionDigits: mb < 10 ? 1 : 0,
  })} MB`;
}

function accountName(item: AccountUsageItem): string {
  if (!item.user_id) return `Tanpa akun (server ${item.instance ?? "lainnya"})`;
  return item.full_name || "Akun tanpa nama";
}

function rowKey(item: AccountUsageItem): string {
  return item.user_id ?? `server:${item.instance ?? "lainnya"}`;
}

function lastSeen(item: AccountUsageItem): string {
  return formatSessionDateTime(item.last_seen_at) ?? "-";
}

function UsageTable({ items }: { items: AccountUsageItem[] }) {
  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table
          aria-label="Pemakaian per akun"
          className="w-full min-w-[48rem] text-label"
        >
          <thead>
            <tr className="border-b border-border bg-muted/40 text-left text-caption text-muted-foreground">
              <th className={th}>Akun</th>
              <th className={`${th} w-24`}>Peran</th>
              <th className={`${th} w-28 text-right`}>Permintaan</th>
              <th className={`${th} w-28 text-right`}>Data dibaca</th>
              <th className={`${th} w-44`}>Menu terbanyak</th>
              <th className={`${th} w-48`}>Terakhir aktif</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr
                key={rowKey(item)}
                style={rowMotion(index)}
                className="motion-row border-b border-border/60 last:border-b-0"
              >
                <td
                  className={`max-w-80 truncate px-4 py-2 ${
                    item.user_id
                      ? "font-medium text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  {accountName(item)}
                </td>
                <td className="px-4 py-2 text-muted-foreground">
                  {item.user_id ? usageRoleLabel(item.role) : "-"}
                </td>
                <td className={td}>{formatCount(item.requests)}</td>
                <td className={`${td} font-semibold`}>
                  {formatBytes(item.bytes_read)}
                </td>
                <td className="px-4 py-2 text-muted-foreground">
                  {moduleLabel(item.top_module)}
                </td>
                <td className="px-4 py-2 text-muted-foreground">
                  {lastSeen(item)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul
        aria-label="Pemakaian per akun"
        className="divide-y divide-border md:hidden"
      >
        {items.map((item, index) => (
          <li
            key={rowKey(item)}
            style={rowMotion(index)}
            className="motion-row flex min-h-[44px] flex-col gap-1 px-4 py-3"
          >
            <span className="flex items-start justify-between gap-3">
              <span
                className={`min-w-0 break-words ${
                  item.user_id
                    ? "font-medium text-foreground"
                    : "text-muted-foreground"
                }`}
              >
                {accountName(item)}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">
                {formatBytes(item.bytes_read)}
              </span>
            </span>
            <span className="text-label text-muted-foreground">
              {formatCount(item.requests)} permintaan ·{" "}
              {moduleLabel(item.top_module)} · {lastSeen(item)}
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

export function PemakaianAkunTab() {
  const [days, setDays] = useState<number>(ACCOUNT_USAGE_DAY_OPTIONS[0]);
  const [items, setItems] = useState<AccountUsageItem[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const data = await unwrapResponse(
          await aiClient["monitoring/account-usage"].$get({
            query: { days: String(days) },
          }),
        );
        if (!cancelled) setItems(data.items);
      } catch (err) {
        if (!cancelled) setError(mapError(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [days, attempt]);

  const totals = useMemo(() => {
    const list = items ?? [];
    return {
      bytes: list.reduce((sum, item) => sum + item.bytes_read, 0),
      requests: list.reduce((sum, item) => sum + item.requests, 0),
      accounts: list.filter((item) => item.user_id).length,
    };
  }, [items]);

  return (
    <div className="mt-6 flex flex-col gap-4" aria-busy={loading}>
      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Select
          items={DAY_OPTIONS}
          value={String(days)}
          onValueChange={(value, details) => {
            if (value === null || details.reason === "none") return;
            setDays(Number(value));
          }}
        >
          <SelectTrigger
            aria-label="Rentang waktu"
            className="min-h-[44px] md:w-48"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DAY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error ? (
        <Alert variant="destructive" className="items-center">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setAttempt((n) => n + 1)}
            className="ml-auto min-h-[44px]"
          >
            Coba lagi
          </Button>
        </Alert>
      ) : null}

      {loading && !items ? (
        <div
          role="status"
          className="flex items-center gap-2 py-6 text-label text-muted-foreground"
        >
          <Skeleton className="size-4 rounded-full" />
          Memuat pemakaian…
        </div>
      ) : items ? (
        <>
          <dl
            aria-label="Ringkasan pemakaian"
            className="grid grid-cols-1 gap-3 sm:grid-cols-3"
          >
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              <dt className="text-label text-muted-foreground">Data dibaca</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                <CountUp value={totals.bytes} format={formatBytes} />
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              <dt className="text-label text-muted-foreground">Permintaan</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                <CountUp value={totals.requests} format={formatCount} />
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-card px-4 py-3">
              <dt className="text-label text-muted-foreground">Akun aktif</dt>
              <dd className="text-xl font-semibold tabular-nums text-foreground">
                <CountUp value={totals.accounts} format={formatCount} />
              </dd>
            </div>
          </dl>
          <UsagePanel
            title="Per akun"
            aside={`${formatCount(items.length)} baris`}
          >
            {items.length ? (
              <UsageTable items={items} />
            ) : (
              <div className="grid justify-items-center gap-2 px-5 py-10 text-center">
                <p className="font-semibold text-foreground">
                  Belum ada pemakaian tercatat
                </p>
                <p className="text-label text-muted-foreground">
                  Angka muncul di sini paling lambat 5 menit setelah akun
                  membuka aplikasi.
                </p>
              </div>
            )}
          </UsagePanel>
          <p className="text-label text-muted-foreground">
            Data dibaca adalah data yang diambil server API dari Supabase untuk
            akun itu. Angkanya mendekati, tidak sama persis, dengan egress di
            dashboard Supabase. Foto dan file yang dibuka langsung dari browser,
            serta panggilan suara Telefun, belum ikut terhitung.
          </p>
        </>
      ) : null}
    </div>
  );
}
