# SIDAK Logic and Scoring

Dokumen ini menjelaskan logika bisnis SIDAK yang dipakai saat ini: sumber data, pemisahan row audit, rumus skor, dan cara metrik dashboard/ranking dihitung.

## Istilah Dasar

- `nilai` adalah nilai hasil audit per indikator dengan rentang `0` sampai `3`.
- `nilai = 3` berarti tidak ada temuan pada indikator tersebut.
- `nilai < 3` berarti ada temuan dan nilai makin kecil berarti kualitas makin buruk.
- `bobot` adalah kontribusi indikator di dalam kategori atau mode skor tertentu.
- `rule version` adalah snapshot indikator dan bobot yang berlaku untuk service dan periode tertentu.
- `audit presence` adalah row yang dipakai untuk membuktikan agent benar-benar diaudit, termasuk clean session phantom-only.
- `finding` adalah row countable yang benar-benar menambah jumlah temuan.

## Alur Data

1. Row temuan dikelompokkan per sesi, biasanya memakai `no_tiket`.
2. Kalau `no_tiket` kosong, implementasi memakai key fallback berbasis waktu atau periode.
3. Row dipartisi menjadi tiga bucket:
   - `auditPresenceRows`: semua row yang mewakili audit valid.
   - `scoreRows`: row real jika ada, atau phantom-only jika satu sesi memang hanya punya phantom.
   - `findingRows`: hanya row real yang countable.
4. Skor sesi dihitung dari `scoreRows`.
5. Skor agent dihitung dari kumpulan skor sesi.
6. Dashboard dan ranking memakai `auditPresenceRows` untuk populasi audit, lalu `findingRows` untuk total defect.

## Rumus Skor Sesi

Ada tiga mode skor:

| Mode          | Rumus                                                              |
| ------------- | ------------------------------------------------------------------ |
| `flat`        | `score = (sum((nilai / 3) * bobot) / sum(bobot)) * 100`            |
| `no_category` | Sama seperti `flat`                                                |
| `weighted`    | Hitung skor per kategori dulu, lalu gabungkan dengan bobot service |

### Mode `weighted`

```
nonCriticalScore = (sum((nilai / 3) * bobot non-critical) / sum(bobot non-critical)) * 100
criticalScore = (sum((nilai / 3) * bobot critical) / sum(bobot critical)) * 100
finalSessionScore = (nonCriticalScore * non_critical_weight) + (criticalScore * critical_weight)
```

Jika satu kategori tidak punya indikator, skor kategori itu dianggap `100`.

### Struktur dan Bobot SLIK

SLIK memakai mode `weighted` dengan porsi:

- Non Critical Error: `40%`
- Critical Error: `60%`

Setiap sub-parameter disimpan sebagai item penilaian mandiri. Field
`parameter_group` menyimpan parameter utama, sedangkan `name` menyimpan nama
sub-parameter. Parameter tanpa sub-parameter tetap memakai `name` dan
`parameter_group = null`.

Bobot item SLIK adalah bobot relatif di dalam kategorinya. Contoh:

- `Kesesuaian Data` berbobot `15%` di Non Critical.
- Bobot akhirnya adalah `15% × 40% = 6%`.

Nilai SLIK tetap mengikuti skala SIDAK `0–3`. Nilai rekomendasi `1` pada
matriks referensi diperlakukan sebagai nilai `3` (Sesuai) di SIDAK. Data input
dan template Excel tidak memakai skala biner terpisah.

Contoh satu sesi: jika item Critical berbobot `15%` mendapat nilai `0` dan
semua item lain mendapat nilai `3`, maka:

- Critical Score = `85`
- Non Critical Score = `100`
- Skor sesi = `(85 × 60%) + (100 × 40%) = 91`
- Dengan empat slot padding bernilai `100`, skor agent = `98.2`

## Rumus Skor Agent

Skor agent tidak langsung mengambil satu sesi, tetapi merata-ratakan sesi yang paling buruk dulu.

1. Hitung skor untuk setiap sesi.
2. Urutkan skor sesi dari yang paling rendah ke yang paling tinggi.
3. Ambil maksimal 5 skor terburuk.
4. Jika jumlah sesi kurang dari 5, isi sisa slot dengan `100`.
5. Rata-ratakan 5 nilai itu.

```
finalAgentScore = (s1 + s2 + s3 + s4 + s5) / 5
```

`s1..s5` adalah lima skor sesi hasil sampling setelah padding.

### Sesi yang boleh dipilih

Pengaturan global "Pemilihan 5 tiket terburuk" di halaman Parameter QA (tabel `sidak_scoring_policy`, `GET/PUT /sidak/scoring-policy`) menentukan sesi mana yang masuk langkah 2:

- **Nilai terburuk riil** (`nilai_terburuk`, bawaan): semua sesi di sheet periode.
- **Ikuti aturan QA** (`aturan_qa`): sesi dengan tanggal layanan sebelum awal periode dilewati. Awal periode adalah tanggal 1 bulan periode, kecuali Januari yang mulai 16 Desember tahun sebelumnya karena Desember ditutup tanggal 15 (`getSidakPeriodStartDate`). Jadi tiket 30 November di sheet Desember dilewati, sedangkan tiket 20 Desember di sheet Januari tetap dipilih. Belum ada batas akhir: tiket setelah tanggal 15 yang tercatat di sheet Desember tetap dipilih. Sesinya tetap tersimpan, tetap dihitung di jumlah sesi, dan temuannya tetap tampil di rincian parameter, tetapi tidak ikut skor akhir maupun skor kategori. Sesi tanpa tanggal layanan tetap dipilih; bila baris satu tiket bertanggal berbeda, tanggal paling akhir yang dipakai.

Web memakai aturan yang sama di dua tempat yang menghitung sendiri: skor sementara di Input Temuan (pilihan dikirim `GET /sidak/resolved-input-config` sebagai `sessionSelection`, ringkasan sesi menyebut jumlah tiket yang dilewati) dan daftar 5 tiket terburuk di detail agen (pilihan dikirim `GET /sidak/agents/:id` sebagai `sessionSelection`). Batas dan aturan "tanggal paling akhir" ada di `getSidakSessionCutoff` dan `isSidakSessionBeforeCutoff` (`packages/types/src/sidak-scoring-policy.ts`).

Skor sementara Input Temuan (`apps/web/src/lib/scoring.ts`) memakai cara hitung yang sama dengan API: skor tiap sesi dari temuan sesi itu sendiri, rata-rata 5 sesi terendah, skor kategori dari nilai terendah tiap parameter. `sidak-session-selection-api.spec.ts` membandingkan keduanya.

## Rumus Clean Session

Clean session tetap dihitung sebagai audit valid, tetapi tidak menambah defect.

- `auditPresenceRows` ikut menambah populasi audited.
- `scoreRows` dipakai untuk skor; kalau satu sesi hanya punya phantom, phantom tetap dipakai supaya skor sesi tidak hilang.
- `findingRows` hanya row real yang countable.

Konsekuensinya:

- clean session bisa membuat `score = 100`
- clean session bisa membuat `findingsCount = 0`
- clean session tidak boleh menambah total defect, pareto, donut, atau ranking defect

### Presentasi Sesi Phantom pada Agent Detail

Endpoint `GET /sidak/agents/:id` mengembalikan dua koleksi yang berbeda:

- `temuan` hanya berisi row audit riil dan menjadi sumber aksi edit/hapus.
- `phantomSessions` berisi row `is_phantom_padding = true` agar histori clean
  session tetap dapat ditampilkan tanpa menjadikannya temuan biasa.

Frontend mengelompokkan `phantomSessions` berdasarkan `period_id` dan
`no_tiket`, lalu menampilkannya sebagai **Sesi tanpa temuan** dengan skor `100`
dan jumlah parameter. Phantom tidak memiliki tombol edit/hapus dan tidak
menambah jumlah temuan.

## Logika Workspace Data (Data Report)

Berbeda dengan dashboard yang menghitung populasi audit secara luas (termasuk clean session), Workspace Data (`/sidak/reports-data`) dirancang sebagai alat kerja perbaikan kualitas.

- **Scope akses**: Leader hanya menerima row dari peserta yang disetujui dan layanan pada allowlist aksesnya; filter layanan otomatis diterapkan saat tidak memilih satu layanan. Permintaan peserta atau layanan di luar scope ditolak.
- **Eksklusi Phantom**: Row `is_phantom_padding = true` tidak pernah ditampilkan di tabel maupun ekspor Excel.
- **Findings-Only**: Hanya row yang memiliki data temuan riil DAN saran perbaikan yang ditampilkan.
- **Tujuan**: Memungkinkan trainer/leader untuk melakukan audit detail dan coaching fokus pada area yang bermasalah saja.
- **Filter dan tampilan**: Per Layanan dan Per Individu menyediakan filter Parameter berdasarkan indikator aktif; Per Individu mewajibkan pemilihan agen. Bulan ditampilkan sebagai nama Januari–Desember. Tahun default mengikuti kalender Asia/Jakarta; awal rentang default Januari dan akhir rentang default bulan berjalan (tahun lampau berakhir Desember). Untuk tahun berjalan, bulan setelah bulan berjalan tidak bisa dipilih dan nilai scope yang melewatinya dipangkas. Rentang terbalik ditolak. Hasil yang tidak lagi cocok setelah filter berubah tidak ditampilkan. Tabel desktop dan daftar mobile menampilkan Temuan serta Rekomendasi lengkap dari input QA.
- **Dataset hasil dan ekspor**: Hitungan, pagination, tampilan, dan Excel memakai baris actionable yang sama; kolom Rekomendasi di layar diekspor dengan header `Seharusnya` demi kompatibilitas. Ketiga sel yang dinormalisasi di layar juga diekspor dengan nilai yang sama persis: `No. Tiket` dipangkas spasi tepinya (atau `-` bila `null`, kosong, atau bukan string), `Temuan` dipangkas, dan `Seharusnya` dipangkas. Paritas format ketiga sel dijaga dengan membaca bentuk fakta yang sama (`toRowFacts`) di layar dan saat ekspor; kesamaan kumpulan baris saja tidak cukup untuk menjamin paritas format. Normalisasi ini tidak mengubah header `Seharusnya`, nama worksheet `Data Laporan`, kolom lain, pemilihan baris, count, filter, atau pagination.
- **Bukti regresi**: `apps/web/e2e/sidak-reports-data-*.spec.ts` menguji alur halaman dan unduhan Excel dengan API/auth mock serta guard jaringan fail-closed di dev-server lokal. Paritas sel dibuktikan dengan membaca file `.xlsx` yang benar-benar diunduh lalu membandingkannya sel-per-sel dengan teks yang terlihat di UI pada baris yang sama, termasuk nomor tiket ber-spasi serta nomor tiket `null`/kosong; baris yang dibuang (phantom, Temuan kosong, Rekomendasi kosong) tetap tidak ikut ke file. Delapan kontrak unit yang dapat diamati pada halaman telah dipindahkan ke E2E; satu unit untuk fallback helper `getReportFindingText` pada teks hanya-spasi tetap dipertahankan karena baris tersebut dikeluarkan sebelum render halaman. E2E tidak membuktikan backend atau database produksi.

## Tim agen per periode QA

Temuan dihitung untuk tim agen **pada periode QA temuan itu**, jadi memindahkan agen tidak mengubah angka periode sebelumnya. Rentang Jan–Des menjumlahkan temuan tiap periode ke folder leader saat itu. Dashboard, ranking, heatmap, prediksi tren tim, Laporan data, dan Laporan Manajemen memakai aturan ini; forecast per agen memakai tim pada periode yang diproyeksikan, dan perbandingan, slide, serta quickview agen memakai tim pada akhir rentang yang dilihat. Daftar agen dan pengecualian staf tetap mengikuti profil saat ini.

Pilihan tim di Dashboard, ranking, dan Forecast mengikuti rentang bulan: folder yang sudah ditinggalkan semua orang hanya muncul untuk periode saat masih berisi (`apps/api/src/services/sidak/folder-options.ts`). Di Input, daftar agen dan layanan bawaan mengikuti tim agen pada periode yang dipilih.

Tim terbaru ada di `profiler_peserta`, tim lama di `profiler_team_history` ([`database.md`](database.md)). Resolver tunggalnya `apps/api/src/services/sidak/period-teams.ts`.

## Laporan Manajemen

`POST /api/v1/sidak/reports/management` menyediakan data untuk workbook sembilan sheet yang dibuat browser dengan urutan tetap: **Ringkasan**, **Rekap Tim**, **Rekap Leader**, **Rekap Agen**, **Pareto**, **Critical**, **Tindak Lanjut**, **Detail Temuan**, dan **Cakupan Audit**. Endpoint mengikuti scope SIDAK pemanggil, service allowlist, pengecualian peserta, serta filter arsip (`showArchived`) yang sama dengan Dashboard untuk metrik Fase 1–2. Akun terhapus dan akun nonaktif tanpa riwayat resign berlaku dikeluarkan secara default dan disertakan saat `showArchived=true`. Untuk peserta dengan riwayat kerja, penonaktifan login tidak menghapus kontribusi audit yang sah. Relasi akun memakai `profiler_peserta.akun_id`; arsip tahunan Profiler adalah pengelompokan tahun/folder, bukan status arsip peserta. Metadata di setiap sheet menyebut filter efektif dan waktu tarik dalam Asia/Jakarta. Filter Parameter hanya membatasi Detail Temuan, dan metadata menyatakannya.

Populasi Ringkasan/Rekap memakai audit presence dari Dashboard (termasuk sesi phantom-only); temuan/Pareto hanya memakai temuan countable; Critical hanya memuat finding countable non-phantom dengan kategori dari rule version historis dan menyertakan Bulan; Detail Temuan hanya memuat baris non-phantom dengan Temuan dan Rekomendasi. Rekap Leader mengambil snapshot scope leader SIDAK yang approved, mengirisnya dengan scope pemanggil dan allowlist layanan leader (daftar layanan kosong berarti semua layanan dalam laporan), lalu menggunakan baris report yang sama tanpa fetch temuan per leader; jumlah agen scope mengecualikan staf SIDAK saat ini dan akun arsip kecuali `showArchived=true`. Temuan staf di bulan auditnya tetap masuk angka leader, sehingga `Agen diaudit` bisa melebihi jumlah agen scope, dan pemanggil leader hanya menerima bloknya sendiri. Tindak Lanjut memasukkan skor periode <95, dua penurunan skor berturut-turut yang memerlukan tiga bulan kalender berdekatan dan sama-sama diaudit, atau parameter countable yang sama pada sedikitnya dua bulan berbeda; satu bulan tanpa audit memutus rantai penurunan. Daftar agen tidak diduplikasi dan top-3 parameter diurutkan jumlah desc, critical lebih dulu, lalu nama. PDF eksekutif memuat filter/waktu tarik, KPI pembanding, tren, parameter, perbandingan tim/leader, dan tindak lanjut; PDF tidak menyertakan teks tiket, temuan, atau rekomendasi mentah. Bulan tanpa audit ditampilkan sebagai `–` dan tidak masuk denominator. Total rentang dan subtotal kuartal memakai pembobotan audit-periode seperti ringkasan Dashboard: rata-rata skor = `Σ(avgAgentScore × totalAudited) / Σ(totalAudited)`, compliance = `Σ(compliance) / Σ(totalAudited) × 100`, dan zero-error menghitung ulang jumlah agent tanpa temuan per periode dari `round(zeroErrorRate / 100 × totalAudited)`, lalu membagi jumlah itu dengan total audit-periode. Nilai persen/skor dibulatkan dua desimal; compliance tiap periode tetap memakai skor agen yang belum dibulatkan dengan ambang `≥95`. `Agen diaudit` pada total rentang tetap jumlah agent unik. Berbeda dengan total tim, Rekap Agen menyajikan mean skor periode yang diaudit per agent serta `x/N bulan ≥95`. Periode tahun berjalan mengikuti `getSidakOpenPeriod` dalam WIB, termasuk Januari yang berjalan sejak 16 Desember. Kuartal/Semester yang mencakup bulan berjalan hanya memuat bulan sampai bulan berjalan (dilabeli `berjalan — data sementara`); pembanding subtotalnya tetap satu kuartal penuh sebelumnya. Delta hanya tersedia bila seluruh bulan pembanding memiliki periode dan audit; bila tidak, nilainya kosong (`–`).

**Cakupan Audit** memakai snapshot peserta dalam scope pemanggil saat laporan ditarik, termasuk filter agen pada mode individu. Pengecualian SIDAK dan soft-delete akun berlaku setiap saat. `showArchived=true` menyertakan akun nonaktif yang belum dihapus. Hitung penyebut per bulan. Hanya peserta yang bekerja sepanjang periode QA masuk pembilang dan penyebut cakupan. Audit parsial tetap masuk kinerja, dengan penanda parsial di Excel. Lewati bulan tanpa masa kerja. Sesi mengikuti pengelompokan Ringkasan per layanan, agen, periode, dan tiket (dengan fallback), termasuk sesi phantom-only. Cakupan menjumlahkan sesi lintas layanan yang diizinkan dan mengikuti filter layanan saat dipilih.

Excel menampilkan `Target 5 sesi/agen/bulan`, ringkasan bulanan, dan jumlah sesi per agen termasuk agen tanpa audit. Agen di bawah target sudah memiliki 1–4 sesi; agen tanpa sesi dihitung terpisah. Persentase cakupan adalah agen diaudit dibagi agen aktif. Persentase tanpa penyebut dan sel agen-bulan tanpa sesi ditampilkan dengan `–`. Penyebut `x/N` bulan mencapai target hanya menghitung bulan wajib audit. Jika N nol, tampilkan tanda pisah. Tabel PDF hanya menampilkan angka bulanan tanpa daftar nama. Target ini mengukur pelaksanaan audit dan terpisah dari penghitungan skor.

## Metrik Dashboard Dan Ranking

| Metrik           | Rumus                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `totalAgents`    | Jumlah agent dengan audit presence                                                                  |
| `totalDefects`   | Jumlah `findingRows` countable (kartu **Total temuan**)                            |
| `totalTickets`   | Tiket dengan ≥1 `findingRows` countable, dihitung per periode (kartu **Tiket dengan temuan**) |
| `zeroErrorRate`  | `(agent tanpa findingRows / totalAgents) * 100`                                                     |
| `avgAgentScore`  | `sum(finalAgentScore) / totalAgents`                                                                |
| `complianceRate` | `(agent dengan score >= 95 / totalAgents) * 100`                                                    |

`totalTickets` memakai aturan satuan `tiket` yang sama dengan heatmap SIDAK (`countFindingTickets()` di `apps/api/src/services/sidak/shared-constants.ts`): nomor tiket yang sama dihitung sekali, sedangkan baris tanpa nomor tiket dihitung satu tiket per baris karena tidak bisa dikelompokkan. Untuk rentang bulan, total adalah jumlah tiket per periode, sama seperti `totalDefects`. Bukti regresi: `apps/web/e2e/sidak-dashboard-kpi-api.spec.ts` (backend nyata + Supabase lokal).

> [!NOTE]
> Dashboard SIDAK menghitung summary endpoint dari row `qa_temuan` secara real-time memakai scoring engine aplikasi. Materialized view/cache summary tidak menjadi sumber kebenaran untuk response dashboard karena formula SQL/cache dapat tertinggal dari rule-version, grouping sesi, dan `isCountableFinding()`.

## Delta KPI Dashboard

Persentase kenaikan/penurunan (delta) di KPI Dashboard dihitung dari dua periode QA terakhir yang sudah selesai di data tren (sparkline). Periode yang masih berjalan (`insights.runningPeriod`) tidak ikut dibandingkan, karena datanya belum penuh. Unit delta disesuaikan dengan jenis metrik:

1. **Metrik Count** (`total-defects` dan `total-tickets`): Delta ditampilkan sebagai persentase relatif terhadap periode sebelumnya. Rumusnya: `((current - previous) / previous) * 100`.
2. **Metrik Persen** (`avg-score` dan `compliance`): Delta ditampilkan sebagai perubahan poin persentase (poin) absolut agar operator tidak bingung. Rumusnya: `current - previous` (dengan nilai mutlak untuk magnitudo).
3. **Kepatuhan (Compliance)**: Delta kepatuhan dihitung menggunakan `complianceRate` (persentase) alih-alih `complianceCount` (jumlah agen) agar konsisten dengan nilai utama KPI.

### Pembanding target dan volume per agen diaudit

Keterangan ini melengkapi delta (bukan menggantinya) dan ada di balik ⓘ tiap kartu KPI:

- **Rata-rata skor**: target QA 95.
- **Agen memenuhi target**: jumlah agen dengan skor 95 ke atas. Untuk rentang multi-bulan, jumlah itu rata-rata per bulan.
- **Total temuan**: temuan per agen diaudit = `total / totalAudited` dari dua `periodMetrics` terakhir yang sudah selesai. Angka ini tidak ditampilkan bila hanya ada satu periode selesai atau salah satu penyebut nol.

## Contoh Hitung

### Contoh 1 - Sesi Weighted

Asumsi service memakai bobot `critical = 0.50` dan `non-critical = 0.50`.

| Indikator | Kategori     | Bobot | Nilai |
| --------- | ------------ | ----- | ----- |
| A         | non-critical | 2     | 3     |
| B         | non-critical | 1     | 2     |
| C         | critical     | 1     | 0     |

Hitungan:

- `nonCriticalScore = ((3/3 * 2) + (2/3 * 1)) / 3 * 100 = 88.89`
- `criticalScore = ((0/3 * 1) / 1) * 100 = 0`
- `finalSessionScore = (88.89 * 0.50) + (0 * 0.50) = 44.44`

### Contoh 2 - Sampling 5 Sesi

Kalau skor sesi agent adalah `44.44`, lalu tidak ada sesi lain:

- skor sesi terurut: `44.44`
- setelah padding: `44.44, 100, 100, 100, 100`
- `finalAgentScore = 88.89`

Artinya satu sesi buruk tidak langsung menjadi skor final agent, karena SIDAK mengambil 5 sesi terburuk lalu rata-ratanya.

### Contoh 3 - Clean Session Phantom-Only

Kalau satu periode hanya berisi phantom padding:

- `auditPresenceRows = 1`
- `scoreRows = 1`
- `findingRows = 0`
- skor sesi = `100`
- `findingsCount = 0`

Hasilnya tetap masuk audited population, tetap tampil di ranking, tetapi tidak menambah defect.

## Catatan Praktis

- `weighted`, `flat`, dan `no_category` punya rumus dasar yang berbeda pada level sesi.
- Snapshot rule version harus dipakai untuk periode yang sudah dipublish agar skor historis tidak berubah.
- Jika data temuan real dan phantom bercampur dalam sesi yang sama, hitungan skor dan defect harus mengikuti row real saja.
- Gunakan `docs/SIDAK_SCORING_GUARDRAILS.md` untuk perubahan yang menyentuh scoring atau agregasi SIDAK.
- **Tampilan UI**: Halaman input (`/sidak/input`) adalah satu layar kerja: bar konteks (Folder, Agen yang bisa dicari, Periode, Layanan) di atas ringkasan sesi dan daftar temuan. Mengganti konteks tidak membutuhkan langkah mundur; di mobile bar konteks menjadi satu kolom (Periode + Layanan dua kolom).
- **Tim Mix**: Karena satu tim Mix dapat menangani beberapa layanan, layanan audit wajib dipilih eksplisit setelah agent dipilih. Sistem tidak lagi otomatis menyimpan sesi Mix sebagai CSO.

### Security Scoping

| Layer   | Mekanisme                                                                                                                       | File                               |
| ------- | ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| Route   | `requireRole("admin", "trainer", "leader")`                                                                                     | `dashboard.ts`                     |
| Route   | Guard `accessibleAgentIds.includes(agentId)` → 403 sebelum resolve filter atau panggil service                                  | `dashboard.ts` baris 77–88         |
| Service | Guard `!accessibleAgentIds.includes(agentId)` → throw sebelum query peserta atau folder                                         | `agent-quickview.ts` baris 152–157 |
| Service | `resolveScopedServiceType()` memfilter service_type sesuai `allowedServices`                                                    | `access-scope.ts`                  |
| Service | `getDashboardData()` dan `generateSidakAgentForecast()` meneruskan `agent_ids`, `allowedServiceTypes`, dan `accessibleAgentIds` | `agent-quickview.ts` baris 192–234 |

Agent di luar akses tidak boleh ikut numerator, denominator, maupun payload scope mana pun.

## Agent Detail Root Cause Diagnosis

Halaman `/sidak/agents/$id` menampilkan diagnosis akar masalah berbasis aturan dari data temuan SIDAK. Proses ini **tidak memakai AI** dan tidak mengubah skor. Backend mengevaluasi seluruh keyword registry untuk setiap temuan dan memilih klaster dengan jumlah keyword match terbanyak. Priority registry hanya menjadi tie-breaker ketika jumlah match sama.

### Aturan

- Temuan `is_phantom_padding=true` tidak dipakai untuk diagnosis.
- Temuan `nilai` 0–3 dipakai selama memiliki evidence teks (`ketidaksesuaian`, `sebaiknya`).
- `nilai = 3` (rekomendasi) tetap dipertimbangkan untuk diagnosis coaching.
- Jika satu temuan cocok beberapa klaster, sistem memilih klaster dengan jumlah keyword match terbanyak; jika jumlahnya sama, priority lebih tinggi menang, lalu urutan registry menjadi tie-break terakhir.
- Jika tidak ada keyword yang cocok, temuan masuk ke `lainnya`.
- Klaster diurutkan berdasarkan jumlah temuan, jumlah tiket terdampak, jumlah temuan critical, priority, lalu label secara alfabetis.
- Evidence teks diambil dari `ketidaksesuaian`, lalu `sebaiknya`, lalu fallback ke nama parameter.
- Setiap klaster juga mengekspos `ticketReferences` (nomor tiket unik per `no_tiket + periodId`, dengan `periodLabel` dan jumlah temuan per tiket) untuk keperluan audit checking di UI. Field ini **opsional** dan tidak mengubah `affectedTickets` maupun clustering (tetap deterministic, non-AI). Tiket tanpa `no_tiket` dikecualikan dari daftar, dan jumlah reference per klaster dibatasi ke 12 agar payload/UI tetap ringan.

> Keyword yang saling mengandung tetap dihitung sebagai match terpisah. Contoh:
> `pada appk` dapat cocok dengan `appk` dan `pada appk`. Perubahan ke weighted
> phrase specificity berada di luar kontrak matcher saat ini.
