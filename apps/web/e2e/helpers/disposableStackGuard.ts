/**
 * Guard untuk pembersihan data di stack uji.
 *
 * Beberapa helper E2E menghapus baris milik akun uji lain (misalnya sisa run
 * yang mati sebelum `afterAll`). Itu hanya boleh terjadi di stack Supabase
 * sekali pakai milik tugas, tidak pernah di stack lokal Fajar yang dipakai
 * bersama (`apps/api/.env.integration`, port 54322). Loopback saja tidak cukup:
 * stack Fajar juga loopback, jadi pemanggil wajib menyatakan stack sekali pakai
 * secara eksplisit lewat `E2E_SUPABASE_WORKDIR`.
 */
export function disposableStackBlocker(
  workdir: string | undefined,
): string | null {
  if (!workdir || workdir.trim() === "") {
    return "E2E_SUPABASE_WORKDIR tidak diset; pembersihan sisa E2E hanya untuk stack sekali pakai dan dilewati.";
  }
  return null;
}
