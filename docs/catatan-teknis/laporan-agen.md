# Laporan agen SIDAK (HTML, Excel, PDF)

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Isi laporan bersama

Kode: `apps/web/src/utils/agentReportModel.ts`

Model bersama laporan agen SIDAK (HTML dan Excel).

Semua keputusan "bagaimana laporan dibaca manusia" hidup di sini, sekali:

- **Kamus label.** Layanan (`call` → `Call`), jabatan (`cca` → `CCA`),
  kategori (`non_critical` → `Non-critical`), nilai temuan, nama bulan, dan
  format angka Indonesia. Tidak ada format yang boleh menulis kode mentah.
- **Cakupan.** Header laporan menyatakan layanan + tahun + bulan terpilih
  sekali. Seksi hanya menulis cakupan bila memang berbeda dari header
  (tiket = bulan terpilih, akar masalah = s.d. bulan terpilih, benchmark =
  cakupan yang dideklarasikan backend).
- **Kesimpulan Utama.** Ringkasan deterministik dari angka yang sudah ada —
  tidak ada AI, tidak ada angka baru, tidak ada hitung ulang skor.
- **Arah baik/buruk.** Untuk jumlah temuan, LEBIH SEDIKIT dari rata-rata
  adalah baik; untuk skor, LEBIH TINGGI adalah baik.

Semua angka melewati `finiteNumber`, jadi `NaN`/`Infinity` dari payload
runtime tidak pernah sampai ke dokumen.

## Laporan HTML

Kode: `apps/web/src/utils/agentReportHtml.ts`

Laporan HTML agen SIDAK — satu stylesheet, satu kerangka markup, satu dataset
untuk KEDUA varian: `static` (dokumen baca, semua bagian terbuka) dan
`interactive` (tab dan disclosure). Perbedaannya hanya perilaku, tidak isi.

Urutan baca: identitas → **Kesimpulan Utama** → Ringkasan (posisi, skor bulan
terpilih, rekap bulanan, tiket, akar masalah) → Perkembangan Skor → Tren
Temuan (total, tabel per parameter, perbandingan) → Detail Temuan (per
parameter) → catatan kaki.

Aturan yang dijaga di sini:

- Label, cakupan, kesimpulan, dan arah baik/buruk berasal dari
  `agentReportModel.ts` — satu definisi untuk HTML dan Excel.
- Cakupan ditulis sekali di header; seksi hanya menulis cakupan yang berbeda.
- Satu metrik skor satu grafik, dengan sumbu yang di-zoom dan garis target.
  Jumlah temuan per parameter ditampilkan sebagai tabel, bukan garis yang
  saling menimpa.
- Varian statis tidak punya kontrol yang tidak bisa bekerja offline. Varian
  interaktif hanya memakai tab (APG, roving tabindex) dan `<details>`.
  `@media print` membuka kembali semua panel dan semua disclosure.
- Dokumen offline: CSS inline, tanpa font/link/script/gambar remote. Semua
  teks data di-escape, termasuk di atribut.

## Laporan Excel

Kode: `apps/web/src/utils/agentReportXlsx.ts`

Laporan agen SIDAK sebagai workbook Excel (.xlsx).

Menggantikan CSV multi-seksi dan Markdown: satu sheet per bagian laporan,
baris header tebal dan beku, filter otomatis, lebar kolom yang pas, dan angka
yang tersimpan sebagai angka sehingga bisa langsung diolah. Label dan
kesimpulan memakai `agentReportModel`, jadi isinya sama dengan HTML.

Keamanan formula: setiap teks ditulis sebagai nilai string sel. `exceljs`
hanya membuat sel formula dari objek `{ formula }`, yang tidak pernah dipakai
di sini — jadi catatan temuan yang diawali `=`, `+`, `-`, atau `@` tetap teks
dan tidak pernah dievaluasi spreadsheet.

`exceljs` (dependency web yang sudah ada) diimpor dinamis supaya hanya dimuat
saat pengguna memilih Excel.

## Halaman PDF

Kode: `apps/web/src/utils/agentReportPdfLayout.ts`

Dokumen A4 dengan paginasi.

Semua koordinat dalam mm dan `y` selalu tepi ATAS baris berikutnya, jadi satu
blok = "pastikan ruang -> gambar -> majukan `y`". Setiap baris yang melewati
batas bawah membuat halaman baru secara otomatis, sehingga tidak ada kondisi
yang bisa menggambar di luar area cetak.

`doc` sengaja terekspos: meter skor, kotak inisial, dan grafik tren lebih
jujur digambar langsung ke kanvas daripada dipaksakan ke dalam API paragraf.

## Karakter yang tidak bisa dicetak di PDF

Kode: `apps/web/src/utils/agentReportPdfText.ts`

Penanda satu titik kode yang tidak bisa dicetak: `U+` + 4-6 digit heksa huruf
besar, jadi `[U+4E2D]`.

Bentuk ini dipilih karena memenuhi empat syarat sekaligus, tanpa menambah
dependency dan tanpa font eksternal:

1. **Terlihat.** Penanda dicetak seperti teks biasa, jadi pembaca laporan
   tahu ada karakter yang tidak ikut tercetak — bukan mengira datanya
   bersih.
2. **Bisa dicari.** Seluruhnya ASCII, jadi mencari `[U+4E2D]` di pembaca PDF
   mana pun bekerja seperti mencari teks biasa.
3. **Tidak ambigu.** Tidak ada teks lain di dokumen ini yang memakai kurung
   siku + `U+` + heksa, sehingga penanda selalu berarti "satu titik kode".
4. **Dapat dibalik.** `parseInt(heksa, 16)` mengembalikan karakter aslinya
   persis, jadi bukti yang tidak bisa dicetak tetap bisa dipulihkan, bukan
   hanya dicatat sebagai "ada yang hilang".

Notasi titik kode Unicode ini lazim dibaca, jadi tidak ada format baru yang
harus dipelajari pembaca. Batasan yang tersisa dicatat di
`docs/feature-agent-detail-export-csv-md-html.md`.
