import type { AuthError } from "@supabase/supabase-js";
import { NETWORK_ERROR_MESSAGE } from "./api/network-error";

export const PASSWORD_HINT =
  "Minimal 8 karakter, dengan 1 huruf besar dan 1 angka.";

/**
 * Aturan kata sandi baru (daftar, ganti, atur ulang). Jangan dipakai saat
 * masuk: akun lama boleh punya kata sandi yang lebih pendek.
 */
export function newPasswordProblem(password: string): string | null {
  return password.length >= 8 && /[A-Z]/.test(password) && /[0-9]/.test(password)
    ? null
    : "Kata sandi minimal 8 karakter, dengan 1 huruf besar dan 1 angka.";
}

const RATE_LIMITED =
  "Terlalu banyak percobaan. Tunggu beberapa menit, lalu coba lagi.";
const SESSION_ENDED = "Sesi Anda berakhir. Silakan masuk lagi.";

const MESSAGES: Record<string, string> = {
  invalid_credentials: "Email atau kata sandi tidak cocok.",
  email_not_confirmed:
    "Email Anda belum dikonfirmasi. Buka tautan di email konfirmasi, lalu masuk lagi.",
  user_banned: "Akun Anda tidak dapat diakses. Silakan hubungi admin.",
  email_address_invalid: "Alamat email tidak valid. Periksa penulisannya.",
  signup_disabled:
    "Permintaan akses sedang ditutup. Silakan hubungi admin.",
  weak_password: "Kata sandi terlalu lemah. Pakai kata sandi yang lebih panjang.",
  same_password: "Kata sandi baru harus berbeda dari kata sandi lama.",
  over_request_rate_limit: RATE_LIMITED,
  over_email_send_rate_limit: RATE_LIMITED,
  session_expired: SESSION_ENDED,
  session_not_found: SESSION_ENDED,
};

/** Pesan untuk manusia; teks asli Supabase tidak pernah diteruskan. */
export function authErrorMessage(
  error: Pick<AuthError, "code" | "name">,
  fallback: string,
): string {
  if (error.name === "AuthRetryableFetchError") return NETWORK_ERROR_MESSAGE;
  if (error.name === "AuthSessionMissingError") return SESSION_ENDED;
  return MESSAGES[error.code ?? ""] ?? fallback;
}
