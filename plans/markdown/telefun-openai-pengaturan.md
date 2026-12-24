# Telefun OpenAI dan Pengaturan, 24 Desember 2026

Lane D, biaya AI dan komponen lintas modul.

## Requirement
Gunakan Astra dan Terra sebagai bawaan pascapanggilan, hormati pilihan Monitoring dan model live. Lindungi WPM dari teks parsial. Hitung pemakaian yang dilaporkan walau hasil gagal. Pangkas biaya dan benahi Pengaturan tiga modul hingga 320 px.

## Design
Validasi harga sebelum memanggil OpenAI. Batasi output dan percobaan. Gunakan satu laporan dengan coaching bila kebijakan cocok, simpan hanya setelah klaim selesai. Jaga waktu asli anotasi dan hindari pekerjaan ulang. Uji provider simulasi dengan FFmpeg asli. Pisahkan validasi rekaman nyata dari tes sintetis. Pakai reducer penyimpanan, orientasi sesuai layar, tab ringkas, aksi pulihkan sekunder.

## Tasklist
- RED lalu GREEN Playwright API dan HP, cek screenshot dan keyboard desktop.
- Tinjau biaya, batas klaim dan isolasi data, periksa tipe, lint, build.
- Sebelum aktivasi cek migration harga, akses model, bandingkan skor vs QA dan biaya per sesi termasuk kegagalan. Rollback melalui pilihan Gemini di Monitoring atau revert kode. Tidak ada mutasi produksi.

## Verifikasi setelah PR 240

Implementasi memakai alur bersama di `telefun-scoring.ts`. Transkrip kosong, penanda tidak jelas, atau estimasi awal di luar 90–240 WPM meminta Astra menyalin audio dalam permintaan yang sama. Jangan menafsirkan ambang ini sebagai nilai minimum atau maksimum. Transkrip yang keliru tetapi masih tampak wajar bisa lolos.

- API simulasi dengan FFmpeg asli. RED menunjukkan tiga permintaan. GREEN menguji dua permintaan tanpa kebijakan tersimpan, penolakan tanpa harga, kegagalan berbiaya, penggunaan ulang anotasi dan klaim worker yang kalah. Gemini dan SumoPod tetap punya jalur uji sendiri.
- Impeccable. Sebelum perubahan, tab terakhir KETIK di 320 px melewati panel 22 px. Sesudahnya tidak ada luapan, keempat label terlihat, menu pulihkan meminta konfirmasi dan tombol panah mengikuti orientasi. Desktop tetap memakai daftar vertikal. Tes dilakukan sebelum penggabungan basis #240 yang tidak mengubah komponen web.
- Tinjauan kontrak. Catat rekomendasi gabungan hanya setelah RPC menerima klaim. Tolak hasil tanpa bukti kata yang dapat dihitung. Pertahankan waktu rekaman penuh pada anotasi. Checksum membuktikan konsistensi anotasi dan ringkasan saja, bukan identitas model atau rekaman.

## Pengukuran lanjutan dengan otorisasi provider

Gunakan pasangan rekaman yang sama untuk kedua konfigurasi beserta transkrip dan skor independen trainer. Sertakan mikrofon pelan, kebisingan, jeda panjang, ucapan lambat dan transkrip terputus. Hindari identitas peserta di laporan. Untuk tiap pasangan, catat model dan tingkat berpikir, durasi audio terkirim, WPM manual dan hasil, selisih absolut kelima indikator, jumlah panggilan, biaya dari usage dan tagihan, latensi, kegagalan serta pengulangan. Jumlahkan laporan, coaching, dan semua percobaan per sesi, pisahkan anotasi sesuai permintaan dan biaya percakapan langsung. Bandingkan median biaya per sesi selesai, galat per indikator dan tingkat gagal. Jangan mengambil kesimpulan penghematan total dari durasi audio sintetis.
