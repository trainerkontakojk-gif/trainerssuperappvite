/** Pesan untuk manusia saat server tidak bisa dihubungi (docs/design.md §5). */
export const NETWORK_ERROR_MESSAGE =
  "Server tidak bisa dihubungi. Periksa koneksi Anda, lalu coba lagi.";

/** Server membalas halaman, bukan data: salah alamat API atau sedang dipasang ulang. */
export const SERVER_UNAVAILABLE_MESSAGE =
  "Server belum siap. Coba lagi beberapa saat lagi.";

/**
 * `fetch` yang mengganti galat jaringan mentah ("Failed to fetch", "Load
 * failed") dengan {@link NETWORK_ERROR_MESSAGE}. Pembatalan disengaja
 * (`AbortError`) diteruskan apa adanya.
 */
export async function fetchOrNetworkError(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  try {
    return await fetch(input, init);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new Error(NETWORK_ERROR_MESSAGE, { cause: error });
  }
}
