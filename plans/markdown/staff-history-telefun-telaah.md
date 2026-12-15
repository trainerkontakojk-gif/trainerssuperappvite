# Riwayat Admin & Trainer: sesi dibuka di layar Telaah (Telefun, KETIK, PDKT)

## Requirement

Laporan Fajar (15 Des): di tab Riwayat **Admin & Trainer** (`/telefun/history?cakupan=staf`), sesi yang diklik tampil berbeda dari "Semua panggilan". Tidak ada tombol unduh, dan transkrip Telefun tidak muncul.

Penerimaan:

- Klik sesi Telefun di tab Admin & Trainer membuka layar Telaah yang sama dengan riwayat sendiri. Layar itu memuat pemutar rekaman dengan "Unduh rekaman", transkrip per baris, "Unduh transkrip", "Unduh PDF", dan panel hasil telaah beserta catatan trainer.
- Kontrak tab tetap **hanya-baca** (wiki `telefun-module`): ada label "Hanya baca". Tidak ada "Latihan lagi", "Telaah ulang", "Mulai/Analisis ulang", dan formulir "Tambah catatan", dan catatan tidak bisa dihapus.
- "Kembali ke riwayat" kembali ke daftar dengan filter yang sama.

## Design

- Penyebab: `StaffHistory` merender `SessionReview` milik Monitoring. Untuk Telefun, panel itu hanya membaca transkrip dari kolom `transcript`/`voice_assessment.transcript` dan tidak punya unduhan.
- `StaffHistory` memuat sesi Telefun lewat `GET /telefun/history/:id` (`getTelefunSession` + `mapTelefunSessionRow`). Endpoint itu sudah mengizinkan peran `telefun.manage` (admin, trainer), yaitu peran yang sama dengan `practice.history.staff.read`, jadi hak akses tidak bertambah. Rekaman (`telefun.recording.read`), anotasi, dan ringkasan coaching juga sudah terbuka untuk peran yang sama.
- Sesi itu dirender dengan `TelefunReviewStage` yang dimuat lazy, ditambah prop `readOnly` dan `backLabel`. `onPracticeAgain` dan `onWatchScoring` kini opsional.
- `ReplayAnnotator.onAddAnnotation` dan `TelefunReviewStatus.onAnalyze` kini opsional. Bila kosong, formulir atau tombolnya tidak tampil.
- KETIK (commit kedua): detail dan telaah KETIK hanya melayani pemilik (`read_ketik_review` dengan aktor = pemanggil), jadi `practice-history.ts` menambah `GET /history/ketik/:id/sesi` dan `GET /history/ketik/:id/telaah`. Keduanya memeriksa `practice_staff_history`, lalu membaca atas nama pemilik, pola yang sama dengan detail staf lama. `KetikReviewStage` mendapat `readOnly`, `backLabel`, `reviewReads`, dan `onPracticeAgain` opsional; `useKetikReviewStatus` menerima sumber baca.
- PDKT (commit ketiga): detail staf lama mengembalikan `config: null` demi melindungi kunci jawaban, persona, dan routing penerima. Proyeksi pemilik (`toFullRow` di `history-service.ts`) sudah membuang ketiganya, jadi `GET /history/pdkt/:id/sesi` mengembalikan proyeksi itu lewat `readPdktHistoryItem` (dipisah dari `fetchPdktHistoryItem`), dengan `user_email: null`. `StaffHistory` membangun item replay dengan `buildReplayMailboxItem(mapHistoryRow(row))`, seperti Riwayat saya, lalu merender `PdktWorkspaceHeader` (fokus, `readOnly`) dan `PdktReviewStage` dalam lapisan layar penuh. `onRetry`, `practiceLabel`, dan `isStartingPractice` kini opsional; tanpa `onRetry` tombol Mulai telaah/Telaah ulang/Coba lagi tidak tampil. `inboxLabel` mengganti label tombol kembali.
- Penanda "Hanya baca" kini satu komponen `apps/web/src/components/ReadOnlyBadge.tsx` untuk ketiga modul.
- Cabang `SessionReview` di `StaffHistory` dihapus karena ketiga modul kini memakai layar Telaah. Rute `GET /practice/history/:module/:id` tidak lagi dipanggil web; dibiarkan, keputusan hapus menunggu Fajar.
- CI: langkah hermetik "Monitoring, Kegiatan dan Riwayat latihan" dulu memanggil `practice-staff-history.spec.ts`, sehingga spec Telefun/KETIK baru tidak ikut jalan. Kini ketiga spec Telaah staf didaftarkan.

## Tasklist

- [x] E2E RED `apps/web/e2e/practice-staff-history-telefun-review.spec.ts` (gagal di kode lama: transkrip tidak ada)
- [x] Mode hanya-baca di `TelefunReviewStage`, `ReplayAnnotator`, `TelefunReviewStatus`
- [x] `StaffHistory` membuka Telefun di layar Telaah
- [x] Kasus Telefun di `practice-staff-history.spec.ts` dipindah ke spec baru (perilaku sengaja diubah)
- [x] Regresi: `practice-staff-history`, `telefun-review-pdf`, `telefun-history`, `telefun-flow-telaah-recording`, `telefun-flow-telaah-analysis`, `telefun-annotation-lifecycle`
- [x] KETIK: spec API `practice-staff-history-api.spec.ts` (RED 404 → GREEN), spec browser `practice-staff-history-ketik-review.spec.ts` (RED → GREEN), regresi `ketik-flow-telaah`, `ketik-review-pdf`, `ketik-history-browser`
- [x] PDKT: spec API (RED 404 → GREEN), spec browser `practice-staff-history-pdkt-review.spec.ts` (RED di UI lama → GREEN), `practice-staff-history.spec.ts` dihapus (kasus terakhirnya dipindah, termasuk cek kolom pelaksana, filter `q`, dan kembali ke daftar), regresi `pdkt-flow-telaah`, `pdkt-flow-riwayat`, `pdkt-flow-navigation`, `pdkt-review-pdf`, `pdkt-resilience` (66 lulus)
