# Tab Tren detail agen: dropdown seri, garis pembanding, design system v2

Permintaan Fajar 2026-12-11: pertahankan konsep tab Tren yang sekarang, ganti tombol filter seri dengan dropdown (Total dan parameter), tambah dropdown garis pembanding rata-rata tim atau layanan (garis putus-putus), lalu sesuaikan sisanya dengan design system baru. Mockup: https://claude.ai/artifact/1bP7fsomnnq6r58UL8Cmgs

Lane D (UI yang terlihat). Tanpa perubahan API atau database.

## Perubahan

- `AgentTrendTab.tsx`
  - Dropdown `Tampilkan` (`FilterSelect`) berisi Total temuan (bawaan), Total + semua parameter, dan tiap parameter.
  - Dropdown `Garis pembanding` berisi Rata-rata tim (bawaan), Rata-rata layanan, dan Tanpa garis.
  - Nilai garis = `comparisonTable` rata-rata tim/layanan untuk seri itu, dibagi jumlah bulan di grafik. Hasilnya garis datar, dengan keterangan di bawah grafik.
- `ParamTrendChart.tsx`: prop opsional `averageLine` (ReferenceLine putus-putus `--fg2`). Pemakai lain tidak terpengaruh.
- Design system v2:
  - Grafik tanpa kotak di dalam kartu.
  - Bagian dipisah dengan garis + jarak.
  - Judul h3 `text-h3`.
  - Angka `tabular-nums` tanpa mono.
  - Baris tabel belang.
  - Arah ditulis dengan `SidakStatusText`.
- `AgentComparisonTable.tsx`
  - Tanpa kartu bersarang.
  - Header satu baris di wilayah gulir yang bisa difokus.
  - Kalimat arti persen.
  - Header "Rata-rata layanan" / "% vs layanan".

## Tes

- E2E `sidak-agent-detail-tabs.spec.ts`
  - Nama grafik bawaan "Total temuan".
  - Pemilihan parameter lewat dropdown.
  - Tab dari dropdown ke tabel.
  - Kasus baru untuk dropdown dan garis pembanding (2,3 tim; 0,9 layanan; Tanpa garis).
- Tes vitest `agent-comparison-table.test.tsx` disesuaikan karena tata letak tabel itulah yang diubah.

## Catatan

Garis rata-rata yang naik turun per bulan butuh hitungan rata-rata tim per bulan di server. Itu bisa jadi tahap berikutnya.
