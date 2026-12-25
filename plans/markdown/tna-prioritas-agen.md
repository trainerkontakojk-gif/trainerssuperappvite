# TNA: prioritas agen (tahap 1)

Mockup disetujui Fajar 2026-12-25. Tahap 2 ("Catat coaching", butuh tabel baru) belum dikerjakan.

## Requirement

- TNA terbuka di tab **Prioritas agen**: agen mana yang perlu coaching, dipantau, diperbaiki satu hal, atau dipertahankan. Kelas dan kelompok tetap ada di tab kedua.
- Dasarnya tiga periode SIDAK terakhir yang sudah ditutup, target 95, layanan agen saat ini. Aturan pertama yang cocok berlaku:
  1. **Coaching**: rata-rata < 95 dan minimal 2 dari 3 bulan < 95.
  2. **Pantau**: minimal 1 bulan < 95, atau rata-rata turun minimal 2 poin dari 12 periode sebelumnya (minimal 3 periode riwayat).
  3. **Perbaiki satu hal**: parameter yang sama, selain Proper Input, menjadi temuan tiga bulan berturut-turut.
  4. **Pertahankan**: sisanya. Tanpa tiga bulan lengkap: "Data belum cukup".
- Proper Input tetap masuk skor resmi, tetapi tidak dihitung sebagai temuan berulang. Pengecualian: layanan Pencatatan.
- Detail agen: fokus, skor 24 periode, tanda perubahan, parameter, pola kesalahan, tiket dan catatan QA, riwayat pelatihan.
- Perubahan daftar coaching (masuk, keluar beserta alasan) dibanding periode ditutup sebelumnya.
- Akses `tna.read` (admin, trainer). Tidak ada perubahan database.

## Design

- `services/sidak/agent-month-score.ts`: skor satu agen satu periode, dipakai EFEK dan prioritas agen.
- `services/tna/agent-months.ts`: baca temuan (cache per tahun SIDAK) menjadi skor dan temuan per agen, layanan, periode.
- `services/tna/agent-priority-rules.ts`: aturan kategori, fungsi murni.
- `services/tna/agent-priority.ts`: daftar, detail, dan perubahan daftar coaching.
- Rute: `GET /tna/agents`, `GET /tna/agents/coaching-changes`, `GET /tna/agents/:id`.
- Web: `/tna` (daftar dan perubahan daftar coaching), `/tna/agen/$id` (detail), `/tna/kelas` (halaman lama).
- Dashboard utama: item `coaching_changes` di `GET /home/attention`, hanya bila ada yang masuk atau keluar.

## Tasklist

- [x] Kontrak dan spec API
- [x] Perhitungan di server
- [x] Halaman daftar, detail, dan perpindahan rute
- [x] Nama kuadran matriks: "Skor rendah, banyak temuan"
- [x] Notifikasi di "Perlu perhatian" dashboard utama (Fajar 2026-12-25: seperti notifikasi yang sudah ada, bukan bagian baru)
