# SIDAK: heatmap, forecast, dan data laporan

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Heatmap: siapa melihat apa

Kode: `apps/api/src/routes/sidak/heatmap.ts`

Heatmap ketidaksesuaian.

Akses: admin, trainer, dan leader. Nama mode `qa` di sini TIDAK berarti role
`qa` punya akses — itu hanya menandai kolom tanggal (tanggal sampel).

Scoping per role:

- admin/trainer: seluruh data, query memakai user JWT sehingga RLS berlaku.
- leader: HANYA agent dalam scope-nya (`getAccessibleSidakFilters`), dengan
  service_type dibatasi `allowedServices`. RLS `read_admin_trainer` memang
  menolak leader, jadi jalur leader memakai service-role PLUS filter scope
  app-side. Jangan pernah bergantung pada RLS untuk leader.

Kegagalan query selalu menjadi error, bukan heatmap kosong.

## Heatmap: aturan hitung

Kode: `apps/api/src/services/sidak/heatmap-service.ts`

Agregasi heatmap ketidaksesuaian SIDAK.

Aturan agregasi yang harus selalu benar:

- Hanya baris dengan `is_countable` yang dihitung, supaya heatmap
  tidak menghitung sesi yang memang complies.
- Satuan `parameter` menghitung satu baris = satu temuan. Satuan `tiket`
  menghitung distinct `no_tiket` per hari; baris tanpa nomor tiket tetap
  dihitung per baris karena tidak bisa dikelompokkan.

Phantom padding SELALU dikeluarkan: sesi tanpa temuan adalah artefak
penskoran, bukan ketidaksesuaian.

Query memakai client yang diberikan pemanggil. Admin/trainer memakai user JWT
(`createUserClient`) supaya RLS berlaku; leader memakai service-role PLUS
`scope` app-side karena RLS memang menolak leader. Tidak ada fallback diam
dari RLS ke service-role: pemanggil yang menentukan, dan kegagalan query
selalu menjadi error, bukan daftar kosong.

## Heatmap: tampilan kalender

Kode: `apps/web/src/components/sidak/SidakHeatmapCalendar.tsx`

Kalender setahun dalam satu kisi (gaya kontribusi). Bawaannya ringkas:
minggu menyambung tanpa angka tanggal. Sakelar "Tampilkan tanggal" memisah
tiap bulan dengan jeda dan menulis angka tanggal di kotak (minimal 22px).
Setiap hari tetap `<button>` dengan `aria-label` tanggal dan jumlah temuan,
jadi jumlahnya terbaca lewat fokus, hover (`title`), dan pembaca layar,
tidak hanya warna. Kotak minimal 21px (jarak antar-pusat 24px) di semua
perangkat; bila kisi tidak muat, ia digeser ke samping dan dibuka di
tanggal terpilih atau temuan terakhir. Kisi ber-role `grid`: satu baris per
hari dalam minggu, tiap tombol hari di dalam `gridcell` ber-`aria-selected`.

## Forecast: perubahan laju temuan agen

Kode: `apps/api/src/services/sidak/forecast-method.ts`

Findings rate of the last three periods minus the rate of the periods
before them, with a Poisson rate-test z. Each period counts with its
`weights` entry as exposure (December is half a month), so a rate is
findings per full month; without weights every period counts as 1.
Findings per agent-month behave like Poisson counts (variance near the mean,
no month-to-month autocorrelation), so a change only counts when it is too
large for sampling noise. A 2026-12-09 backtest on prod data
(docs/forecasting-sidak.md) found this rule right more often than the SES
level shift against the backtest error. The shift needs one earlier period
and `z` needs two; below that each is 0.

## Cakupan bersama halaman analitik

Kode: `apps/web/src/hooks/useSidakScope.ts`

Cakupan bersama halaman analitik SIDAK: layanan, tahun, rentang bulan, dan
tim/folder.

Sumber kebenaran adalah query URL (`?layanan=call&tahun=2026&dari=1&sampai=10
&tim=…`), jadi tautan bisa dibagikan dan tombol kembali bekerja. Cakupan
terakhir juga disimpan di `sessionStorage` supaya ikut terbawa ketika pindah
halaman lewat sidebar (yang tidak membawa query). Urutan: URL → sesi →
bawaan (layanan `call`, tahun berjalan, Januari s.d. bulan ini, tim belum
dipilih).

## Tim bawaan

Kode: `apps/web/src/hooks/useSidakDefaultTeam.ts`

Tim bawaan SIDAK untuk kunjungan yang belum memilih tim (`tim` kosong).

Tim dipilih dari `/sidak/folders`, daftar tim yang sudah di-scope untuk
leader, SEBELUM halaman memuat datanya, jadi data dimuat sekali dan langsung
dengan tim bawaan. Tanpa kecocokan (atau bila daftar gagal dimuat) halaman
memuat "Semua tim" dan `tim` tetap kosong. Bila layanan berubah selagi `tim`
kosong (mis. layanan leader yang terkunci), tim dicari ulang untuk layanan
itu.

## Porsi parameter di skor akhir

Kode: `apps/web/src/routes/sidak/settings/utils.ts`

Porsi tiap parameter di skor akhir, mengikuti `scoreSession` di
`apps/api/src/lib/scoring.ts`: pada mode berbobot nilai kategori dibagi jumlah
bobot kategorinya lalu dikali porsi kategori; pada mode flat dan tanpa
kategori semua parameter dibagi jumlah bobot seluruhnya (porsi kategori tidak
dipakai). Kategori kosong tetap dihitung penuh oleh server.

## Data laporan: penanda cakupan katalog

Kode: `apps/web/src/routes/sidak/reports-data.tsx`

Hasil katalog parameter untuk SATU cakupan tertentu.

`scope` dicatat di sisi pemanggil — bukan diturunkan dari hook — supaya
snapshot bisa dibandingkan dengan cakupan yang sedang tampil. Tanpa penanda
itu, respons cakupan lama yang tiba belakangan (atau data lama yang masih
tertahan selama request berikutnya berjalan) ikut terbaca sebagai katalog
cakupan baru; di situlah pilihan yang masih valid ikut terhapus.

## Data laporan: pilihan parameter

Kode: `apps/web/src/routes/sidak/reports-data.tsx`

Opsi `<select>` Parameter dari katalog indikator AKTIF.

`formatQAIndicatorName` sudah menempelkan `parameter_group` ke nama
("Compliance — Kepatuhan prosedur"), jadi grup tidak dikarang ulang di sini.
Nama yang sama di layanan berbeda (mis. "Akurasi informasi produk" ada di
Call dan Chat) baru diberi prefiks label layanan KETIKA daftar yang sedang
tampil melintasi lebih dari satu layanan — hanya di situation itu user tidak
punya select Layanan sebagai konteks. Saat satu layanan sudah dipilih,
prefiks itu jadi bacaan berulang, jadi dihilangkan demi menjaga daftar
tetap ringkas.

Nilai tetap `id` (UUID) dari backend, bukan nama: nama tidak unik dan
tidak boleh jadi kunci filter.

## Data laporan: mengambil katalog

Kode: `apps/web/src/routes/sidak/reports-data.tsx`

Katalog parameter mengikuti CAKUPAN filter yang sedang terlihat: Per
Layanan yang sudah memilih satu layanan memanggil katalog aktif layanan itu
saja, sedangkan "Semua Layanan" — dan Per Individu yang tidak punya select
Layanan sama sekali — memakai seluruh katalog aktif. Path hanya berubah
saat cakupannya berubah, jadi katalog tidak pernah diminta ulang tanpa
alasan. Katalog ini hanya indikator AKTIF: parameter yang sudah
dinonaktifkan tidak bisa dipilih, dan filter ini sengaja tidak dipulihkan
lewat ID basi.

Katalog diambil lewat `fetchApi` + snapshot ber-`scope`, bukan `useApi`:
hook itu sengaja menahan `data` lama selama request berikutnya berjalan,
jadi tidak ada satu pun render yang bisa membuktikan respons tersebut
milik cakupan yang sedang aktif. Di sini setiap snapshot membawa cakupan
yang memintanya, sehingga "katalog ini untuk scope mana?" selalu terjawab.

## Data laporan: kapan pilihan dibuang

Kode: `apps/web/src/routes/sidak/reports-data.tsx`

Parameter terpilih harus selalu masih ada di katalog yang sedang tampil, dan
itu baru bisa dipastikan setelah katalog BARU BERHASIL selesai: pilihan
dibuang hanya kalau UUID-nya terbukti tidak ada di sana (Call → Email, atau
katalog aktif berubah). Katalog yang GAGAL tidak membuktikan apa pun — daftar
kosong karena request-nya error bukan daftar kosong karena parameternya tidak
ada, jadi pilihan harus tetap disimpan untuk dicoba lagi. Selama transisi,
UUID itu juga tidak boleh terlihat sebagai pilihan dan tidak boleh ikut
ter-`value` maupun terkirim.

## Data laporan: isi file Excel

Kode: `apps/web/src/routes/sidak/reports-data.tsx`

`results` sudah terseleksi (tanpa phantom, Temuan + Rekomendasi terisi),
jadi export memakai dataset yang sama dengan layar. Header `Seharusnya`
dipertahankan untuk kompatibilitas file.

`No. Tiket`, `Temuan`, dan `Seharusnya` diambil dari `toRowFacts` — bentuk
fakta yang sama dengan tabel desktop dan daftar mobile. Tiga sel itu
dinormalisasi di sana (nomor tiket dipangkas, atau `-` bila kosong/
tidak ada; Temuan dan Rekomendasi dipangkas), jadi file tidak boleh menulis
field mentah: dari situ spasi tepi ikut masuk dan tiket kosong menjadi sel
kosong. Kolom lain apa adanya di bawah ini.
