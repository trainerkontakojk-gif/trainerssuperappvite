import { HTTPException } from "hono/http-exception";
import type { ZodError } from "zod";

/**
 * An error whose message was written for the person using the app and is safe
 * to return to the client as is. Never build its message from a database,
 * provider, or library error; keep those on `cause` for the server log.
 */
export class UserFacingError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

/**
 * The message a route may send to the client for `err`: the error's own text
 * when it is a `UserFacingError` (or a Hono `HTTPException`), otherwise
 * `fallback`. Database and provider text therefore never reaches the client.
 */
export function publicErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof UserFacingError || err instanceof HTTPException)
    return err.message;
  return fallback;
}

/**
 * Request validation text. Zod issue messages come from this codebase's own
 * schemas, so they are safe to return; they never carry database text.
 */
export function validationMessage(
  error: Pick<ZodError, "issues">,
  fallback: string,
): string {
  return error.issues[0]?.message ?? fallback;
}

export function validationDetails(
  error: Pick<ZodError, "issues">,
): { path: string; message: string }[] {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}
