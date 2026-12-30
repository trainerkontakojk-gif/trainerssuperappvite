import { useLocation } from "@tanstack/react-router";

/**
 * Layar latihan verifikasi KLASIK meniru iDebKu, lengkap dengan menunya
 * sendiri, jadi sidebar, kepala, dan tab bawah aplikasi disembunyikan.
 */
export function useImmersiveScreen(): boolean {
  const { pathname, search } = useLocation();
  return (
    pathname === "/klasik" &&
    "tahap" in search &&
    (search.tahap === "verifikasi" ||
      search.tahap === "walk-in" ||
      search.tahap === "alur")
  );
}
