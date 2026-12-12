# Redesign tampilan HP (mobile)

Lane D (significant UI redesign). Mockup disetujui Fajar 2026-12-12 ("Lanjut"):
https://claude.ai/artifact/7nTqn6ypMdYUv9LpqkZsed (salinan sumber `/mnt/project-files/telaah-mobile/`).

## Requirement

Di layar < 1024px isi halaman harus terlihat di layar pertama, navigasi satu pintu, dan semua halaman tetap terjangkau.

1. Tab bawah: tinggi 64px + safe area, penanda aktif berupa pil di belakang ikon, `aria-current="page"`, tombol terakhir "Menu" (bukan "Lainnya").
2. Menu layar penuh (dialog "Menu navigasi", judul "Menu"): cari halaman, baris akun ke `/account`, kisi modul 2 kolom (nama + deskripsi), halaman SIDAK, Administrasi dengan lencana, pilihan tema Terang/Gelap, Keluar.
3. Header ponsel: ikon menu kiri dihapus; avatar di kanan membuka Menu ("Buka menu navigasi").
4. SIDAK: strip tab sub-halaman yang bisa digeser ("Halaman SIDAK") di bawah header, < 1024px.
5. Tahap berikut: filter jadi satu tombol cakupan + lembar bawah; Ranking jadi daftar; detail agen ringkas; layar latihan penuh tanpa tab bawah.

## Design

- Model navigasi tetap satu sumber: `buildNavModel` (nav-config.ts). Menu, tab bar, dan strip SIDAK hanya merender.
- Tidak ada perubahan API, skema, atau akses: item tetap tersaring capability.
- Komponen: `MobileTabBar.tsx` (gaya baru), `MobileDrawer.tsx` (isi Menu baru), `AppHeader.tsx` (avatar pembuka), `SidakMobileTabs.tsx` (baru), `Layout.tsx` (padding bawah 64px, strip SIDAK).

## Tasklist

- [x] Tahap 1 (PR #182): tab bawah, Menu, header, strip SIDAK + E2E `mobile-shell.spec.ts`; spec lama yang menyebut "Lainnya" / isi drawer lama disesuaikan.
- [x] Tahap 2: `FilterSheet` — tombol cakupan + lembar bawah filter (Dashboard, Forecast, Ranking, Heatmap) + E2E `mobile-filter-sheet.spec.ts`.
- [x] Tahap 3: Ranking daftar ringkas (baris ±60px, temuan + skor tampil di HP), detail agen ringkas (foto 80px, aksi ikon, `AgentStatStrip`).
- [x] Tahap 4: Beranda dirapikan (dua aksi sebaris, baris Perlu perhatian ringkas + bisa diketuk). KETIK/PDKT/Telefun ternyata sudah layar penuh (overlay `fixed inset-0 z-[100]` di atas tab bawah z-40), tidak diubah.
