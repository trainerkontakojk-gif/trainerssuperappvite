# SIDAK — Detail agen mengikuti design system v2 (`/sidak/agents/$id`)

Status: SELESAI DI KODE (2026-12-11), menunggu review dan merge oleh Fajar. Lane D (UI redesign signifikan).

## Requirement

Terapkan mockup "Detail agen SIDAK" yang disetujui Fajar ke halaman detail agen,
mengikuti `docs/design.md` v2 (token tipografi, `PersonPhoto`, status titik + kata,
angka koma desimal). Hanya tampilan: tidak ada perubahan data, hook, endpoint,
atau ekspor laporan.

Acceptance criteria:

- Sidebar profil tanpa ikon dekoratif: foto bulat (`2xl`/`3xl`), nama `h1`, satu
  paragraf "peran · tim" dan "batch · masa kerja" (tanpa "Batch Batch"), aksi
  `Input audit`, `Unduh laporan`, `Muat ulang profil agen`.
- "Posisi agen" (skor terbaru, peringkat "7 dari 42", forecast, pelatihan) sebagai
  baris label–nilai: di sidebar pada desktop, bagian pertama Ringkasan di layar sempit.
- Tahun dan Layanan di baris tab (kanan di desktop, di atas tab di layar sempit,
  menempel saat digulir); rentang bulan pindah ke tab Tren, filter bulan dan cari
  ke tab Temuan.
- Ringkasan: `Skor per bulan` dengan kalimat jumlah bulan di bawah target, grafik
  batang netral (bulan terpilih penuh, angka berwarna status), lalu blok bulan
  terpilih yang menggabungkan bahan coaching, tiket pengurang, dan akar masalah,
  dengan tombol `Salin bahan coaching`. `AgentCoachingBrief` dihapus.
- Tab Temuan tanpa kartu, badge, dan ikon dekoratif; Kritis/Non-kritis dan sesi
  tanpa temuan memakai titik + kata.
- Judul `h2` semua tab memakai `text-h2` agar konsisten.
- Target sentuh 44px, forced colors, keyboard tab, dan gulir grafik tetap.

## Design

- Komponen baru: `AgentPositionSummary`, `SidakStatusText`, hook `useMediaQuery`.
- `AgentPerformanceQuickview` mengekspor `PositionRow` untuk baris label–nilai.
- `AgentProfileSidebar` menerima `details` (node) menggantikan `latestScore`/`quickview`.
- `SidakAgentDetailTabs` menerima `scope` menggantikan `toolbar`.
- `ContextControlBar` hanya memuat Tahun dan Layanan; `TrendRangeFilter` dan
  `TemuanFilters` diekspor terpisah dan dipasang di panel masing-masing.
- `formatSidakScore` (id-ID, satu desimal) dipakai di skor, grafik, dan label aria.

Penyimpangan dari mockup yang disengaja:

- Grafik bulan tetap bisa digulir di layar sentuh (kolom 44px), sesuai kontrak sentuh.
- Garis bawah tab tidak bergeser (tetap `::after` per tab agar terlihat di forced colors).
- Urutan pilihan Tahun lalu Layanan (mockup: Layanan lalu Tahun).

## Tasklist

- [x] Sidebar, Posisi agen, blok bulan, grafik, tab, dan route
- [x] Tab Temuan dan ukuran judul tab lain
- [x] Spec E2E detail agen diperbarui ke teks dan struktur baru
- [x] `docs/design.md` bagian Detail Agen (SIDAK)
- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`
- [ ] E2E web (belum bisa dijalankan di lingkungan agen: unduhan Chrome diblokir proxy)
- [ ] Review dan merge oleh Fajar
