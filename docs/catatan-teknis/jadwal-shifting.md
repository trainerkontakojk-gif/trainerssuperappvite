# Jadwal shifting WFM

Penjelasan panjang yang dulu ditulis sebagai komentar kode. Peringatan singkatnya tetap ada di kode, dengan tautan ke bagian di sini. Kalau perilakunya berubah, ubah juga bagian ini.

## Membaca data WFM

Kode: `apps/api/src/services/sidak/wfm-schedule.ts`

Adapter read-only server-side untuk jadwal shifting WFM Dash Pro.
Key Supabase hanya dibaca dari env backend, dikirim dalam header TLS, dan
tidak pernah masuk URL, log, respons, atau bundle frontend. Query dibatasi
satu tanggal ATAU satu bulan (maksimal 31 hari per permintaan), satu tabel,
proyeksi kolom minimum, serta GET saja.
Tanpa konfigurasi valid atau jika upstream gagal, endpoint gagal tertutup;
kegagalan tidak pernah disamarkan sebagai jadwal kosong.

## Zona waktu tanpa nilai bawaan

Kode: `apps/api/src/services/sidak/wfm-schedule.ts`

Zona waktu HANYA dipakai untuk memilih tanggal default saat parameter
`date` tidak dikirim.

SENGAJA TIDAK ADA DEFAULT. Zona waktu resmi WFM belum dikonfirmasi, jadi
menyematkan satu tebakan di sini akan diam-diam menentukan tanggal yang
di-query untuk seluruh pengguna, dan salah satu hari = satu hari jadwal yang
salah ditampilkan sebagai data yang benar. Kalau `date` tidak dikirim dan
`WFM_SCHEDULE_TIMEZONE` kosong/tidak dikenal, adapter gagal tertutup dengan
`WFM_NOT_CONFIGURED`.

## Memilih tanggal

Kode: `apps/api/src/services/sidak/wfm-schedule.ts`

Tanggal efektif yang akan di-query.

Dua jalur, dan pemisahan itu disengaja:

1. **`date` eksplisit** → dipakai apa adanya. Zona waktu TIDAK dibutuhkan, dan
   tidak dikonfigurasi pun tetap aman: tanggal yang di-query adalah persis yang
   dikirim pengguna. Zona waktu hanya menjadi jangkar untuk jendela rentang
   `±maxDateOffsetDays` yang kasar; tanpa jangkar terkonfigurasi, UTC dipakai
   untuk jendela itu saja (selisihnya hitungan jam, jauh di bawah jendela
   puluhan hari) dan tidak pernah mengubah tanggal yang dikueri.
2. **`date` tidak dikirim** → backend harus memilih "hari ini", dan itu tidak
   punya dasar tanpa zona waktu. Tidak dikonfigurasi/tidak dikenal berarti gagal
   tertutup dengan `WFM_NOT_CONFIGURED` — bukan diam-diam memakai zona tebakan.

Bentuk input yang salah tetap jadi `WfmScheduleInputError` (400) dan diperiksa
lebih dulu, supaya permintaan dengan `date` rusak tidak dilaporkan sebagai
masalah konfigurasi server.

## Memilih bulan

Kode: `apps/api/src/services/sidak/wfm-schedule.ts`

Bulan efektif beserta rentang hari yang akan di-query.

Aturannya sengaja sama dengan pilihan tanggal, hanya hitungannya diganti
menjadi bulan:

1. **`month` eksplisit** → dipakai apa adanya; zona waktu tidak dibutuhkan.
   Bentuk salah tetap `WfmScheduleInputError` (400) dan diperiksa lebih
   dulu, supaya input rusak tidak dilaporkan sebagai masalah konfigurasi.
2. **`month` tidak dikirim** → backend memilih bulan berjalan pada zona waktu
   yang dikonfigurasi; tanpa zona waktu yang valid, gagal tertutup dengan
   `WFM_NOT_CONFIGURED`, bukan menebak.

Rentang `from..to` SELALU satu bulan penuh (28–31 hari), dan bulannya wajib
beririsan dengan jendela `±maxDateOffsetDays` dari tanggal berjalan — jadi
satu permintaan tidak pernah menarik data bulan yang jauh di luar jendela
yang sama yang membatasi query harian.

## Halaman jadwal

Kode: `apps/web/src/routes/sidak/jadwal-shifting.tsx`

`/sidak/jadwal-shifting` — tampilan read-only jadwal shifting WFM Dash Pro
dalam DUA format:

1. **Hari ini** — satu tabel detail jadwal untuk tanggal terpilih, dengan
   pilihan bagian layanan (Semua, Call, Digital Chat, Email, Leader).
2. **Kalender** — satu bulan penuh untuk empat bagian itu, lengkap dengan
   hitungan masuk/libur per tanggal dan detail nama pada tanggal terpilih.

Batas yang halaman ini pegang:

- Read-only. Tidak ada POST/PUT/DELETE, tidak ada sinkron ke database
  Trainers, tidak ada pemanggilan AI.
- Tidak pernah menyentuh WFM/GAS langsung. Satu-satunya panggilan keluar
  adalah `sidakClient["jadwal-shifting"]` dan
  `sidakClient["jadwal-shifting/month"]`, dan `apiKey`/`apiUrl`/credential
  WFM tidak pernah masuk ke browser.
- Kegagalan upstream ditampilkan sebagai state gagal. Halaman ini tidak
  pernah mengubahnya menjadi "tidak ada jadwal".
- Zona waktu TIDAK dihitung di sini. Tanggal, bulan, dan rentang yang
  ditampilkan selalu datang dari backend (`data.date`, `data.month`,
  `data.from`, `data.to`), jadi UI tidak pernah mengarang "hari ini" yang
  beda dari sumber.
- Filter bagian murni di klien: data sudah diambil untuk seluruh bagian,
  jadi mengganti bagian tidak memicu pembacaan baru ke upstream.

## Kenapa matriks agen x hari

Kode: `apps/web/src/components/sidak/jadwal-shifting/MonthMatrix.tsx`

Format kedua: MATRIKS agen × hari.

Barisnya agent, kolomnya tanggal-tanggal bulan terpilih, dan tiap sel berisi
kode shift apa adanya dari WFM (`H`, `S1`–`S4`, `TBCCI`, `CUTI`, `OFF`).
Kolom paling kanan menghitung rekap dari kode yang benar-benar terbaca.

Kenapa matriks, bukan grid tanggal 7 kolom: data WFM adalah satu baris per
(agen, tanggal). Grid tanggal hanya bisa menampilkan JUMLAH per hari, sehingga
nama orang dan kode shift-nya hilang — padahal justru itulah yang dicari
saat bikin jadwal. Matriks juga membuat pola mingguan tiap orang terbaca
sekilas, karena baris agen berdampingan horizontal.

## Kolom rekap tidak menempel

Kode: `apps/web/src/components/sidak/jadwal-shifting/MonthMatrix.tsx`

Empat angka rekap, satu blok. Satu `<td>` — bukan empat `<td>` sticky.

Rekap TIDAK sticky. Empat kolom sticky `right-0` saling menumpuk pada offset
yang tidak menambah lebar tabel (judul saling menutupi), dan satu blok sticky
selebar 10rem menutupi tanggal terakhir saat tabel digulir ke ujung. Karena
rekap berada di ujung tabel, mengikutinya saat scroll adalah perilaku yang
wajar: yang wajib selalu terlihat adalah kolom identitas (kiri) dan header.

## Filter bagian layanan

Kode: `apps/web/src/components/sidak/jadwal-shifting/SectionFilter.tsx`

Filter bagian layanan.

Dipakai sebagai **select**, bukan rail pill: state-nya satu nilai tunggal
(string), jadi yang benar adalah label + selector. Rail pill untuk empat
tombol pendek cuma menambah noise dan memakan lebar — terutama karena
"Semua layanan" bersama "Digital Chat" jauh lebih lebar daripada rata-rata
pilihan lain, sehingga rail terlihat tidak seimbang.

## Urutan baris

Kode: `apps/web/src/components/sidak/jadwal-shifting/schedule-sections.ts`

Urutkan setiap baris sendiri, bukan melalui grouping, agar tabel tidak
bergantung pada urutan sumber WFM. Bagian layanan adalah kunci PALING LUAR:
seluruh baris satu layanan tampil berurutan lebih dulu, baru layanan
berikutnya. Bagian yang dikenal memakai peringkat `SCHEDULE_SECTIONS` tanpa
membedakan kapitalisasi; nilai sumber tetap dirender apa adanya dan bagian
lain tetap tampil di belakang.

`breakStartOf` (opsional) menyisipkan jam istirahat setelah shift: di dalam
satu layanan dan shift yang sama, orang yang break lebih dulu tampil lebih
dulu, baru diurutkan per TL dan nama. Kalender bulanan tidak mengirim
`breakStartOf` karena barisnya memang tidak membawa aktivitas.

## Bentuk data yang boleh sampai ke browser

Kode: `packages/types/src/sidak-schedule.ts`

Kontrak read-only untuk `GET /api/v1/sidak/jadwal-shifting`.

Kontrak ini adalah SATU-SATUNYA bentuk yang boleh menyentuh browser. Field
upstream WFM yang tidak ada di sini (`nik`, identitas WFM, alasan aktivitas,
swap, konfigurasi sistem) tidak pernah didefinisikan, jadi tidak bisa bocor
hanya karena lupa dibuang.

Sumber: plans/markdown/sidak-jadwal-shifting.md (gate checkpoint 2026-09-28).
Field upstream yang terverifikasi: `nama`, `tl`, `shift`, `shift_prev`,
`activities`, `date`, `channel`.
