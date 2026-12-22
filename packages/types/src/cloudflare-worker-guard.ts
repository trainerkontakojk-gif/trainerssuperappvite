// Cloudflare adds `CF-Worker: <zone>` to every request a Worker makes, and the
// Worker cannot remove it. Phishing kits run free Workers as a reverse proxy in
// front of real sites, so the API and Telefun refuse any request that carries
// it. Browsers, Coolify/Caddy health checks and internal calls never send it.
// If the app is ever fronted on purpose by a Worker of our own, allow that
// Worker's zone here first.
export const CLOUDFLARE_WORKER_HEADER = "cf-worker";

export const CLOUDFLARE_WORKER_BLOCKED_BODY = {
  success: false,
  error: {
    code: "WORKER_PROXY_BLOCKED",
    message:
      "Akses lewat perantara Cloudflare Worker tidak diizinkan. Buka aplikasi langsung dari alamat resminya.",
  },
} as const;

export function isCloudflareWorkerRequest(
  value: string | readonly string[] | null | undefined,
): boolean {
  if (Array.isArray(value)) return value.some((v) => v.trim() !== "");
  return typeof value === "string" && value.trim() !== "";
}
