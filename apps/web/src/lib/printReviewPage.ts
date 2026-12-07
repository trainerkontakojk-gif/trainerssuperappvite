/**
 * Cetak satu halaman telaah persis seperti tampilannya di aplikasi; pengguna
 * menyimpannya sebagai PDF dari dialog cetak peramban.
 *
 * Selama dialog terbuka: hanya `root` yang tercetak (aturan `@media print`
 * di `index.css` membaca `data-print-root`), semua `<details>` di dalamnya
 * terbuka, tema terang dipakai, dan judul dokumen menjadi nama file usulan.
 * Semua dikembalikan saat `afterprint`.
 */
export function printReviewPage(root: HTMLElement, fileName: string): void {
  const html = document.documentElement;
  const title = document.title;
  const dark = html.classList.contains("dark");
  const closed = [
    ...root.querySelectorAll<HTMLDetailsElement>("details:not([open])"),
  ];

  root.setAttribute("data-print-root", "");
  for (const details of closed) details.open = true;
  html.classList.remove("dark");
  document.title = fileName;

  window.addEventListener(
    "afterprint",
    () => {
      root.removeAttribute("data-print-root");
      for (const details of closed) details.open = false;
      html.classList.toggle("dark", dark);
      document.title = title;
    },
    { once: true },
  );
  window.print();
}
