# Heatmap SIDAK — distill (kurangi teks)

- **Tanggal:** 2026-12-07. **Baseline:** `f8f1dd13` (`main`).
- **Risk lane:** Lane D — significant UI redesign (`docs/AGENT_WORKFLOW.md` §1). Tanpa perubahan API, schema, atau akses.
- **Keputusan Fajar (2026-12-07):** mockup distill disetujui; "Semua layanan" di Per jam = bar bertumpuk per layanan (klik = pilih layanan); berlaku di halaman Heatmap dan tab Heatmap detail agen.

## Requirement

Halaman Heatmap terlalu banyak teks: peringatan "bukan tingkat kesalahan" diulang 3×, 7 kartu insight + narasi mengulang angka yang sudah terlihat di kalender, label filter dan kalimat penjelas panjang.

Acceptance:

1. Header: satu kalimat terlihat yang memuat "volume temuan, bukan tingkat kesalahan" dan dasar tanggal; penjelasan lanjutan di tombol ⓘ (popover, bisa dibuka keyboard/sentuh).
2. Filter: tetap 4 kontrol berlabel ≥44px (combobox untuk Layanan/Tahun); opsi mode `Tanggal layanan` / `Tanggal sampel`.
3. Strip angka (tanpa kartu): Total temuan, Hari dengan temuan (`n / hari kalender`), Puncak (tombol; memilih tanggal puncak di kalender), Rata-rata per hari aktif, Tanpa tanggal (sublabel "semua tahun · di luar kalender").
4. Kalender tetap kontraknya (grid, label, toggle tanggal, legenda, target 24px). Tanggal terpilih tampil sebagai satu baris di bawah kalender (`heatmap-selected-day`), tidak tampil sebelum ada pilihan.
5. `SidakHeatmapInsights` (narasi + 7 kartu) dihapus dari halaman dan detail agen.
6. Per hari: bar horizontal Sen–Min, angka + % di ujung, puncak ditebalkan; tanpa kalimat penjelas.
7. Per jam (mode Agent):
   - Satu layanan berjam: judul arti jam + ⓘ (catatan volume), satu baris arti jam WIB, matriks hari×jam, bar bertumpuk Pagi/Siang/Sore/Luar jam dengan rentang, jumlah, %, lalu "Belum diisi".
   - Semua layanan: satu baris per layanan (bar bertumpuk + "belum diisi"); di halaman Heatmap baris = tombol yang memilih layanan itu. Legenda sekali. Catatan "Email, CSO, dan BKO tanpa analisa jam."
   - Layanan tanpa jam: pesan + alasan tetap.
   - Durasi panggilan (hanya Call; keputusan Fajar 2026-12-07: Call tidak punya jam, layanan lain tidak punya durasi): saat Call dipilih langsung terbuka; pada semua layanan dilipat (`<details>` "Lihat rincian durasi") dengan "< 1 menit perlu dicek: n" dan "Belum diisi" tetap terlihat; isi lipatan = bar bertumpuk 4 kategori.
   - Mode QA: "Jam hanya tersedia untuk tanggal layanan." (opsi mode kini bernama Tanggal layanan/Tanggal sampel).
8. Tata letak desktop: Per hari dan Per jam berdampingan (≥lg); di HP bertumpuk tanpa overflow horizontal halaman.

Non-goals: perubahan API/data, dashboard `SidakWeekdayBars` (vertikal) tetap, warna skala kalender tetap.

## Design

- Mockup acuan: artifact sesi 2026-12-07 (scratchpad `heatmap-redesign.html`).
- Komponen baru: `SidakHeatmapStats` (strip angka), `InfoTip` (popover ⓘ), `StackedShare` (bar bertumpuk + legenda) di `SidakHeatmapTimeProfile.tsx`.
- Warna bar bertumpuk netral (`foreground` 100/60/35/15%), bukan skala merah — kategori jam bukan intensitas.
- Token tetap: Outfit/Inter, `--surface/--border/--fg2`, `--sidak-heatmap-*`.

## Tasklist

- [ ] RED: perbarui E2E `sidak-heatmap.spec.ts`, `sidak-heatmap-time.spec.ts`, `sidak-analytics-polish.spec.ts`, `sidak-agent-heatmap.spec.ts`, `sidak-agent-detail-tabs.spec.ts` ke kontrak baru; jalankan, pastikan gagal karena UI lama.
- [ ] GREEN: halaman, strip angka, bar hari, profil waktu, detail agen; hapus `SidakHeatmapInsights.tsx`.
- [ ] Gates: lint, typecheck, build root; thermo-nuclear; impeccable audit + detector.
- [ ] `docs/design.md` bagian Heatmap bila kontrak tampilan berubah; CHANGELOG.
