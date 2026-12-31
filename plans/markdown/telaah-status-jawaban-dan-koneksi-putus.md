# Telaah: status jawaban dan koneksi putus

Lane C. Diminta Fajar, 2026-12-31. Tanpa migrasi, tanpa perubahan API.

## Requirement

1. KETIK dan Telefun: kalimat "Belum ada ..." hanya tampil untuk poin `unanswered`. Poin `answered`/`partial` tanpa kutipan yang terverifikasi menyebut bahwa kutipannya tidak ditemukan. Berlaku juga untuk hasil yang sudah tersimpan.
2. Telefun: koneksi putus, respons gateway, atau respons yang tidak terbaca bukan telaah gagal. Status sebenarnya ditanyakan ke server. Kegagalan yang jelas dari server tetap langsung tampil.
3. Hasil lama tetap terlihat selama dan sesudah telaah ulang, dan tidak pernah disebut hasil baru. POST penilaian tidak pernah dikirim ulang otomatis.

## Design

- Poin 1 di tampilan: satu kalimat bersama di `components/simulation/quoteMarks.tsx`. Layar sesi, Riwayat Admin & Trainer, dan cetak PDF memakai komponen yang sama.
- Poin 2 dan 3: satu union status dan reducer murni di `routes/telefun/components/reviewRunLifecycle.ts`, menggantikan lima state terpisah di `TelefunReviewStage`.
- Baris detail server sudah cukup untuk membedakan keadaan telaah ulang:
  - `processing`/`pending`: masih berjalan;
  - `completed`, `scoring_completed_at` berubah, dan isi penilaian berubah: hasil baru;
  - `completed` selain itu: hasil lama dipertahankan. Isi ikut dibandingkan karena pekerja scoring dapat menyelesaikan klaim basi dengan hasil lama dan waktu selesai baru.
- Menunggu memakai pemantau yang ada (jeda 2/5/10/15 detik, paling lama 120 detik). Pemantau yang sudah berhenti di status akhir dimulai lagi untuk percobaan baru sesi yang sama.

## Tasklist

- [x] E2E RED lalu GREEN untuk poin 1, termasuk `@hp`
- [x] E2E RED lalu GREEN untuk poin 2 dan 3, termasuk `@hp`
- [x] Review `thermo-nuclear`, unit web, typecheck, lint, build
