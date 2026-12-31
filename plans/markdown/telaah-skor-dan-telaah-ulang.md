# Telaah: skor tidak lengkap dan telaah ulang yang gagal

Lane C.

## Requirement

1. KETIK: jawaban AI tanpa lima skor yang sah tidak pernah disimpan sebagai telaah selesai.
2. PDKT: telaah ulang yang gagal tidak menghilangkan hasil dan skor lama, dan pengguna diberi tahu.
3. PDKT: saran telaah ulang hanya tampil bila pembaca punya tombolnya untuk telaah itu.

## Design

- KETIK: `normalizeKetikReviewScores` menolak aspek yang bukan angka berhingga (teks angka juga ditolak, seperti PDKT). Penolakan memakai jalur jawaban tidak sah yang sudah ada; tanpa cadangan atau percobaan baru.
- PDKT: bila `evaluation` sudah terisi, kegagalan mengembalikan baris ke `completed` dengan hasil dan `evaluation_completed_at` lama. `evaluation_error` menandai kegagalan telaah ulang. Semua pembaca status tetap benar tanpa diubah; tanpa migrasi.
- PDKT: `rerun` di `PdktReviewStage` adalah satu-satunya syarat untuk tombol dan sarannya. `isCompleteReview` tidak diperluas.

## Tasklist

- [x] RED lalu GREEN: `openai-ketik-pdkt-api.spec.ts`
- [x] RED lalu GREEN: `pdkt-resilience-api.spec.ts`, `pdkt-resilience.spec.ts`, `monitoring-sesi.spec.ts`
- [x] RED lalu GREEN: `pdkt-resilience.spec.ts`, `practice-staff-history-pdkt-review.spec.ts`
