# Redesign Dashboard SIDAK: waktu temuan, kuadran agen, tren seperti Forecast

Lane D (redesign UI yang signifikan; tanpa perubahan API, skema, atau akses). Mockup "Redesign Dashboard SIDAK — waktu & kuadran" disetujui Fajar 14 Des 2026 ("implementasikan ke dashboard asli … test usang dibuang/diperbarui … motion juga disesuaikan").

## Requirement

- Tren temuan mengikuti pola Forecast:
  - pemilih "Tampilkan" (Total temuan atau satu parameter);
  - proyeksi selalu tampil bila tersimpan;
  - anotasi periode berjalan ("Periode berjalan (Belum final)", "N temuan berjalan", gap ke proyeksi).
  - Chip "maksimal dua seri", "+N parameter lain", "Sembunyikan Semua", "Tampilkan 2 Parameter", dan toggle "Garis proyeksi" dihapus.
- Panel "Agen dengan temuan terbanyak" diganti dengan "Posisi agen":
  - empat kuadran dari `agent-quadrant.ts` (garis target QA 95 dan rata-rata temuan; sama dengan tab Matriks di Ranking);
  - jumlah agen per kuadran sebagai tombol `aria-pressed`;
  - plot titik ringkas;
  - daftar agen kuadran terpilih (bawaan Prioritas coaching), urut prioritas ranking, tiap baris menaut ke detail agen;
  - tautan ke Ranking.
- Data kuadran berasal dari `GET /sidak/ranking` dengan cakupan yang sama (layanan, tim, tahun, rentang bulan), karena `topAgents` dashboard dibatasi 20 agen.
- Panel "Pola temuan mingguan" menjadi "Kapan temuan terjadi" dengan tab Per hari, Per jam, dan Durasi panggilan. Tab mengikuti `SIDAK_TIME_SOURCE`:

  | Layanan                | Tab                                      |
  | ---------------------- | ---------------------------------------- |
  | Call                   | hari, durasi                             |
  | Chat, Pencatatan, SLIK | hari, jam                                |
  | Email, CSO, BKO        | hari saja, dengan alasan                 |
  | Semua layanan          | hari, jam (bar per layanan), durasi Call |

  Jam dan durasi memakai `/sidak/heatmap/time-profile` dengan filter tim dan bulan yang sama.

- Motion, memakai pola Beranda/Ranking:
  - penanda tab bergeser (`TabsIndicator`), isi tab memudar (`motion-panel`);
  - titik kuadran muncul berurutan (`matrix-dot`);
  - baris daftar agen naik berurutan;
  - tombol kuadran mengecil saat ditekan.
  - Semuanya mati dengan `prefers-reduced-motion: reduce`.

## Design

- **`dashboard.tsx`:**
  - Tren memakai `useForecastSeries`, `ForecastSeriesPicker`, dan `ParamTrendChart parameterRange showForecastAnnotations`.
  - Baris 1: Tren + `SidakParameterRanking`. Baris 2: `SidakDashboardQuadrant`. Baris 3: `SidakDashboardHeatmap` (lebar penuh).
- **`SidakDashboardQuadrant.tsx`** (baru): `buildMatrix` dengan `DEFAULT_MATRIX_SETTINGS`; komponen hanya menggambar.
- **`SidakHeatmapTimeProfile`** mendapat prop opsional `view` ("jam" | "durasi") dan `bare` (tanpa bingkai kartu, supaya tidak ada kartu di dalam kartu). Pemakai lama tidak berubah.
- **`TopAgentsTable.tsx`** dihapus karena tidak dipakai lagi.

## Tasklist

- [x] RED: spec hermetic baru `sidak-dashboard-redesign.spec.ts`.
- [x] Perbarui spec usang yang menguji chip, "Garis proyeksi", dan "Agen dengan temuan terbanyak".
- [x] GREEN: tren, kuadran, tab waktu, dan motion.
- [x] `thermo-nuclear`, `impeccable` audit, root `pnpm typecheck` / `pnpm lint` / `pnpm build`.
- [x] `docs/design.md`, CHANGELOG, dan job CI hermetic.
