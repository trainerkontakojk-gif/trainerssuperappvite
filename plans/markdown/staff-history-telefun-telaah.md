# Riwayat Admin & Trainer: sesi Telefun dibuka di layar Telaah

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
- KETIK dan PDKT masih memakai `SessionReview` (di luar cakupan perubahan ini).

## Tasklist

- [x] E2E RED `apps/web/e2e/practice-staff-history-telefun-review.spec.ts` (gagal di kode lama: transkrip tidak ada)
- [x] Mode hanya-baca di `TelefunReviewStage`, `ReplayAnnotator`, `TelefunReviewStatus`
- [x] `StaffHistory` membuka Telefun di layar Telaah
- [x] Kasus Telefun di `practice-staff-history.spec.ts` dipindah ke spec baru (perilaku sengaja diubah)
- [x] Regresi: `practice-staff-history`, `telefun-review-pdf`, `telefun-history`, `telefun-flow-telaah-recording`, `telefun-flow-telaah-analysis`, `telefun-annotation-lifecycle`
