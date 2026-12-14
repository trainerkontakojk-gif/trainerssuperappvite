import { UserFacingError } from "../../lib/user-facing-error";

export class ScopeUnavailableError extends UserFacingError {
  readonly code = "SCOPE_UNAVAILABLE";
  readonly status = 503;
  constructor() {
    super("Scope akses tidak dapat diverifikasi. Silakan coba lagi.");
  }
}
