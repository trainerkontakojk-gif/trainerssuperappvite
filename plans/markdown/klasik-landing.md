# Laman KLASIK (Kelas Layanan & Simulasi SLIK)

Lane C. Nama dan dua mode latihan disepakati Fajar 2026-12-29. Hanya frontend; kasus, kunci jawaban, dan penilaian sejak itu pindah ke API (`klasik-pengaturan.md`).

## Requirement

- `/klasik` memakai struktur landing KETIK/PDKT/Telefun: hero di laptop, `LandingMobile` di bawah 1024px, "Contoh telaah" yang bisa dipilih.
- Dua mode dijelaskan: Walk-in (roleplay tatap muka) dan Verifikasi data (identitas, kecocokan data, kelengkapan dokumen iDeb).
- "Mulai simulasi" membuka pilihan peserta dan jenis latihan. Verifikasi data tersedia; Walk-in tampil nonaktif karena butuh roleplay AI.
- Verifikasi mengikuti susunan iDebKu: daftar, data diri dan Dukcapil berdampingan, dokumen, Setuju/Tolak/Batal, alasan penolakan, lalu telaah.
- Di antrean hanya menu Layanan Online dan filter Status Pendaftaran yang aktif (bawaan "Sedang Dalam Antrian Verifikasi"); menu dan filter lain abu-abu. Memilih baris tidak membukanya; harus lewat Proses, juga di HP. (Fajar 2026-12-29)
- Kode nomor pendaftaran: awalan OL (online) atau WI (walk-in), lalu PS (perseorangan), MD (debitur meninggal dunia), atau BU (badan usaha). (Fajar 2026-12-29)
- Semua permohonan fiktif. Data dan foto pemohon asli tidak masuk repo.
- Belum ada backend: hasil hanya di memori, tanpa riwayat dan skor.
- Sampai hasil latihan tersimpan, hanya admin dan trainer yang melihat menu dan membuka rute (`klasik.landing`).
- Bukan cakupan: Walk-in, penilaian AI, riwayat, API, database, landing publik.

## Design

- Pratinjau memakai `SampleCaseTabs`; walk-in berupa percakapan, verifikasi berupa tabel acuan vs dokumen dengan keputusan.
- Contoh tidak memakai skor karena aspek penilaian KLASIK belum diputuskan; slot skor diisi hasil telaah.
- Versi ringkas dengan aturan `deslop-ui` dicoba dan ditolak Fajar 2026-12-29 karena terlalu polos; tampilan mengikuti KETIK, PDKT, dan Telefun.
- `LandingMobile.tools` menjadi opsional: modul tanpa alat tidak merender navigasi kosong.
- Token baru `--module-klasik`.
- Permintaan Fajar 2026-12-29: layar verifikasi semirip mungkin dengan iDebKu. Kerangka aplikasi disembunyikan (`useImmersiveScreen`), dan `.idebku` di `index.css` menimpa token warna dan huruf (Poppins). Selalu tema terang. Tanpa logo resmi; foto berupa ilustrasi. Hijau, merah, dan jingga sedikit lebih tua demi kontras 4.5:1.
- Tahap ada di URL (`tahap`, `permohonan`) agar tombol kembali bekerja; nama peserta tidak masuk URL.
- Status pengerjaan satu reducer di `verification/attempt.ts`: checking, confirming-approval, rejecting, confirming-rejection, submitted, opening-discussion, discussing. Setelah mengirim, kunci tidak tampil; dibuka lewat "Bahas jawaban" saat permohonan selesai dibuka lagi (Fajar 2026-12-29). Setuju dan Tolak selalu dikonfirmasi; formulir penolakan hanya punya Tolak dan Batal Tolak (Fajar 2026-12-29).
- Kunci jawaban tidak ada di web: `POST /klasik/cases/:id/review` menilainya saat "Bahas jawaban" ditekan (`klasik-pengaturan.md`).

## Tasklist

1. `klasik-landing.spec.ts` dan `klasik-verifikasi.spec.ts` (termasuk `@hp`) RED.
2. Capability, rute, navigasi, token, halaman sampai GREEN.
3. Perbarui matriks navigasi dan daftar modul yang memang berubah.
4. Tinjauan, typecheck, lint, build.
