/**
 * Process lifecycle for rolling deploys. "serving" until SIGTERM, then
 * "draining": /api/health answers 503 so the proxy stops sending new traffic,
 * while requests that still arrive are served normally. Only api-runtime
 * moves the state; the health route only reads it.
 */
export type ApiLifecycle = "serving" | "draining";

let lifecycle: ApiLifecycle = "serving";

export function getApiLifecycle(): ApiLifecycle {
  return lifecycle;
}

export function markApiDraining(): void {
  lifecycle = "draining";
}
