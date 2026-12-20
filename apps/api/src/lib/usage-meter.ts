/**
 * Pemakaian data per akun (plans/markdown/account-usage-monitoring.md).
 *
 * Supabase melaporkan egress per proyek, bukan per akun. Hampir semua data
 * dibaca lewat API ini dengan kunci service role, jadi log Supabase hanya
 * melihat "server". Modul ini menghitung, di dalam proses API, berapa byte
 * yang dibaca dari Supabase untuk setiap permintaan, lalu menjumlahkannya per
 * hari (WIB), akun, dan modul.
 *
 * Supaya pencatatan tidak menambah beban, angka disimpan di memori dan dikirim
 * ke `record_api_usage` sekali tiap beberapa menit sebagai ringkasan, bukan
 * satu baris per klik. Bacaan di luar permintaan user (pekerja latar seperti
 * KETIK review dan Telefun scoring) dicatat tanpa akun dengan modul
 * `latar_belakang`.
 *
 * Setiap permintaan juga menambah lamanya (`duration_ms`) dan, bila butuh 1
 * detik atau lebih, satu `slow_requests`, supaya kecepatan tiap modul bisa
 * dibandingkan sebelum dan sesudah perubahan (plans/markdown/ukur-kecepatan-api.md).
 */

import { AsyncLocalStorage } from "node:async_hooks";

export const BACKGROUND_MODULE = "latar_belakang";
const MAX_MODULE_LENGTH = 40;
/** Batas jumlah kunci di memori kalau flush gagal berkali-kali. */
const MAX_PENDING_KEYS = 5_000;
/** Permintaan selama ini atau lebih dihitung lambat. */
export const SLOW_REQUEST_MS = 1_000;

interface RequestMeter {
  module: string;
  userId: string | null;
  bytes: number;
  /** true setelah permintaan selesai dicatat; byte susulan langsung masuk. */
  closed: boolean;
}

interface Bucket {
  day: string;
  userId: string | null;
  module: string;
  requests: number;
  bytes: number;
  durationMs: number;
  slowRequests: number;
  lastSeenAt: string;
}

export interface UsageRow {
  day: string;
  user_id: string | null;
  module: string;
  requests: number;
  bytes: number;
  duration_ms: number;
  slow_requests: number;
  last_seen_at: string;
}

const storage = new AsyncLocalStorage<RequestMeter | "skip">();
let pending = new Map<string, Bucket>();

/** Tanggal WIB (YYYY-MM-DD), sama dengan cara aplikasi membaca hari kerja. */
export function wibDay(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}

/** `/api/v1/sidak/...` menjadi `sidak`; jalur lain menjadi `lainnya`. */
export function moduleFromPath(path: string): string {
  const match = /^\/api\/v1\/([a-z0-9-]+)/i.exec(path);
  return (match?.[1]?.toLowerCase() ?? "lainnya").slice(0, MAX_MODULE_LENGTH);
}

function add(
  userId: string | null,
  module: string,
  requests: number,
  bytes: number,
  durationMs = 0,
  now = new Date(),
) {
  const day = wibDay(now);
  const key = `${day}|${userId ?? ""}|${module}`;
  const slow = requests > 0 && durationMs >= SLOW_REQUEST_MS ? 1 : 0;
  const bucket = pending.get(key);
  if (bucket) {
    bucket.requests += requests;
    bucket.bytes += bytes;
    bucket.durationMs += durationMs;
    bucket.slowRequests += slow;
    bucket.lastSeenAt = now.toISOString();
    return;
  }
  if (pending.size >= MAX_PENDING_KEYS) return;
  pending.set(key, {
    day,
    userId,
    module,
    requests,
    bytes,
    durationMs,
    slowRequests: slow,
    lastSeenAt: now.toISOString(),
  });
}

function countBytes(
  bytes: number,
  meter: RequestMeter | "skip" | undefined = storage.getStore(),
) {
  if (!Number.isFinite(bytes) || bytes <= 0) return;
  if (meter === "skip") return;
  if (!meter) {
    add(null, BACKGROUND_MODULE, 0, bytes);
    return;
  }
  if (meter.closed) add(meter.userId, meter.module, 0, bytes);
  else meter.bytes += bytes;
}

/**
 * Jalankan satu permintaan HTTP di dalam meteran. `resolveUser` dibaca setelah
 * handler selesai, karena middleware auth baru mengisi user di tengah jalan.
 */
export async function meterRequest(
  path: string,
  resolveUser: () => string | null,
  next: () => Promise<void>,
): Promise<void> {
  const meter: RequestMeter = {
    module: moduleFromPath(path),
    userId: null,
    bytes: 0,
    closed: false,
  };
  const startedAt = performance.now();
  try {
    await storage.run(meter, next);
  } finally {
    meter.userId = resolveUser();
    meter.closed = true;
    const durationMs = Math.max(0, Math.round(performance.now() - startedAt));
    add(meter.userId, meter.module, 1, meter.bytes, durationMs);
  }
}

function bodyWithCounter(body: ReadableStream<Uint8Array>) {
  const meter = storage.getStore();
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        // Stream bisa dibaca di luar konteks pemanggil, jadi pakai meter asal.
        countBytes(chunk.byteLength, meter);
        controller.enqueue(chunk);
      },
    }),
  );
}

/**
 * Pengganti `fetch` untuk klien Supabase. Ukuran diambil dari
 * `content-length` (ukuran yang benar-benar dikirim Supabase, termasuk
 * kompresi). Kalau header itu tidak ada, isi respons dihitung saat dibaca.
 */
export const meteredFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const length = Number(response.headers.get("content-length"));
  if (Number.isFinite(length) && length > 0) {
    countBytes(length);
    return response;
  }
  if (!response.body) return response;
  return new Response(bodyWithCounter(response.body), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
};

/** Ambil semua angka yang menunggu dan kosongkan antrean. */
export function takePendingUsage(): UsageRow[] {
  const rows = [...pending.values()].map((bucket) => ({
    day: bucket.day,
    user_id: bucket.userId,
    module: bucket.module,
    requests: bucket.requests,
    bytes: bucket.bytes,
    duration_ms: bucket.durationMs,
    slow_requests: bucket.slowRequests,
    last_seen_at: bucket.lastSeenAt,
  }));
  pending = new Map();
  return rows;
}

function restore(rows: UsageRow[]) {
  for (const row of rows) {
    const key = `${row.day}|${row.user_id ?? ""}|${row.module}`;
    const bucket = pending.get(key);
    if (bucket) {
      bucket.requests += row.requests;
      bucket.bytes += row.bytes;
      bucket.durationMs += row.duration_ms;
      bucket.slowRequests += row.slow_requests;
    } else if (pending.size < MAX_PENDING_KEYS) {
      pending.set(key, {
        day: row.day,
        userId: row.user_id,
        module: row.module,
        requests: row.requests,
        bytes: row.bytes,
        durationMs: row.duration_ms,
        slowRequests: row.slow_requests,
        lastSeenAt: row.last_seen_at,
      });
    }
  }
}

/** Nama server yang mencatat, supaya baris latar belakang bisa dibedakan. */
export function usageInstance(
  env: Record<string, string | undefined> = process.env,
): string {
  const named = env.API_USAGE_INSTANCE?.trim();
  if (named) return named.slice(0, MAX_MODULE_LENGTH);
  if (env.COOLIFY_RESOURCE_UUID || env.COOLIFY_CONTAINER_NAME) return "coolify";
  if (env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_SERVICE_ID) return "railway";
  if (env.RENDER_SERVICE_ID) return "render";
  return "lainnya";
}

type RpcClient = {
  rpc(
    fn: "record_api_usage",
    args: { p_instance: string; p_rows: UsageRow[] },
  ): PromiseLike<{ error: unknown }>;
};

/**
 * Kirim ringkasan ke database. Kalau gagal, angka dikembalikan ke antrean
 * untuk dicoba lagi pada flush berikutnya; tidak pernah melempar error.
 */
export async function flushApiUsage(
  client: RpcClient,
  instance = usageInstance(),
): Promise<{ sent: number; ok: boolean }> {
  const rows = takePendingUsage();
  if (!rows.length) return { sent: 0, ok: true };
  try {
    // The builder only sends when awaited, so await inside the skip context.
    const { error } = await storage.run(
      "skip",
      async () =>
        await client.rpc("record_api_usage", {
          p_instance: instance,
          p_rows: rows,
        }),
    );
    if (error) throw error;
    return { sent: rows.length, ok: true };
  } catch {
    restore(rows);
    console.warn(
      JSON.stringify({ event: "api_usage.flush_failed", rows: rows.length }),
    );
    return { sent: 0, ok: false };
  }
}

export interface ApiUsageFlusherHandle {
  stop(): Promise<void>;
}

/** Flush berkala. `stop` melakukan flush terakhir saat server dimatikan. */
export function startApiUsageFlusher(
  client: RpcClient,
  intervalMs = 5 * 60_000,
): ApiUsageFlusherHandle {
  const timer = setInterval(() => void flushApiUsage(client), intervalMs);
  timer.unref?.();
  return {
    async stop() {
      clearInterval(timer);
      await flushApiUsage(client);
    },
  };
}
