# Latihan KLASIK Walk-in (Formulir Pendaftaran iDebKu)

Lane C. Mengimplementasikan alur latihan Walk-in KLASIK dalam bahasa Indonesia yang mengikuti enam layar pada `Walkin.pdf` (`ref-1.png`–`ref-6.png`).

## Requirement

- **Integrasi landing & dialog mulai (`/klasik`)**:
  - `KlasikStartDialog` mengaktifkan pilihan mode `Walk-in` di samping `Verifikasi data` (bawaan tetap `Verifikasi data` agar alur verifikasi yang sudah ada tetap terjaga).
  - Memilih `Walk-in` tidak memerlukan paket kasus dan langsung membuka `/klasik?tahap=walk-in` dalam mode layar penuh imersif (`useImmersiveScreen`).
  - Teks status di landing `/klasik` diperbarui dari "Walk-in menyusul" menjadi informasi bahwa Walk-in dan Verifikasi data sudah tersedia.
- **Enam layar formulir Walk-in (simulasi lokal, tanpa pengiriman eksternal, tanpa PII asli)**:
  1. **Layar 1 — Cek Ketersediaan Layanan**:
     - Jenis Debitur (`Perseorangan`, `Badan Usaha`, `Debitur Meninggal Dunia`), Kewarganegaraan/Perusahaan (`Warga Negara Indonesia (WNI)`, `Warga Negara Asing (WNA)`, atau jenis badan usaha), Jenis Identitas Debitur (`KTP`, `Paspor`, `NPWP`), Nomor Identitas Debitur, serta Captcha Keamanan simulasi (dengan tombol muat ulang kode).
     - Tombol `Kembali` dan `Selanjutnya` dengan validasi kolom wajib dan kecocokan captcha simulasi.
  2. **Layar 2 — Konfirmasi Pre-Registrasi (Modal)**:
     - Ikon peringatan oranye, teks `"Apakah anda yakin melakukan Pre-Registrasi :"`, dan `"No Identitas : <nomor>"`.
     - Tombol `Ya` (lanjut ke Langkah 2 dan memulai batas waktu dalam WIB) dan `Batal` (kembali ke Langkah 1).
  3. **Layar 3 — Data Registrasi**:
     - Judul langkah 2 dengan batas waktu dalam WIB pendaftaran (`BATAS WAKTU PENDAFTARAN`).
     - 14 kolom dalam 2 kolom: Jenis Identitas & Nomor Identitas (read-only dari Langkah 1), Nama Lengkap, Jenis Kelamin, Tempat Lahir, Tanggal Lahir, Alamat, Provinsi, Kabupaten/Kota, Alamat Lain (opsional), Alamat Email Aktif, Nomor Handphone, Tujuan Permohonan Informasi Debitur, Nama Ibu Kandung.
     - Tombol `Kembali` dan `Selanjutnya` dengan validasi kolom wajib.
  4. **Layar 4 — Unggah Dokumen Pendukung**:
     - Unggah Identitas Asli (KTP) + tombol `Panduan Swafoto` (membuka modal panduan).
     - Unggah Foto Diri dengan Identitas Asli (disertai foto peraga fiktif buatan AI).
     - Unggah Foto Diri Mengikuti Gambar Berikut (4 atau 5 jari di samping atau di bawah wajah, dipilih acak sekali per latihan, disertai foto peraga fiktif buatan AI).
     - Validasi tipe `.jpg`/`.jpeg`/`.png` dan ukuran maksimal 4 MB per berkas, dengan pratinjau `File` (`URL.createObjectURL` yang dibersihkan).
  5. **Layar 5 — Konfirmasi Registrasi**:
     - Ringkasan read-only 14 kolom data registrasi dan pratinjau 3 foto yang diunggah.
     - Peringatan email aktif dan instruksi tombol `Kembali`, kotak centang persetujuan syarat & ketentuan OJK, serta tombol `Ajukan Permohonan`.
  6. **Layar 6 — Pendaftaran Berhasil (Modal)**:
     - Ikon centang hijau, `"Pendaftaran Berhasil"`, `"Nomor Pendaftaran Online Anda :"` dengan kode pendaftaran simulasi (`WI/{PS|MD|BU}/DPLK/ddmmyy/` diikuti 14 angka acak, tanggal WIB).
     - Tombol `Salin Kode Pendaftaran` (menyalin ke clipboard dengan umpan balik status) dan `Tutup` (menutup modal / kembali atau mereset simulasi).
- **Kepatuhan & Aksesibilitas**:
  - Pemberitahuan jelas bahwa ini simulasi pelatihan lokal KLASIK, bukan situs resmi OJK/iDebKu.
  - Nomor identitas dan data pemohon dalam tes bersifat fiktif; tidak ada permintaan ke jaringan eksternal.
  - Mendukung desktop dan HP (`@hp`) tanpa overflow horizontal dan memenuhi kontras teks.

- **Pembaruan 30 Desember 2026**: pilihan paket dihapus dari dialog mulai, dialog bisa digulir di layar pendek, dan verifikasi memakai format nomor yang sama (`formatKlasikRegistration`). Untuk kasus tersimpan, 14 angkanya tetap dan unik per nomor kasus.

- **Diganti 30 Desember 2026**: isian dan foto kini disimpan di server dan alurnya bisa berlanjut ke verifikasi. Kontrak yang berlaku: `klasik-alur-walkin.md`.

## Design

- **Satu reducer eksplisit (`apps/web/src/routes/klasik/walkin/walkinState.ts`)**:
  - Union status: `step1`, `confirming-pre-register`, `step2`, `step3`, `step4`, `submitted`, `expired`.
  - Menyimpan `draft` bertipe kuat (`WalkinDraft` termasuk `File | null` untuk tiga slot dokumen), `captchaCode`, `deadlineAt`, `consentAccepted`, `registrationCode`, `copyStatus`, dan `errors` validasi.
  - `walkinReducer` mengatur perpindahan tahap, validasi, batas waktu, persetujuan, dan hasil salin kode (`COPY_RESULT`).
- **Komponen UI (`apps/web/src/routes/klasik/walkin/`)**:
  - `WalkinPractice.tsx`: kerangka portal publik iDebKu simulasi (header dengan `INFORMASI`, `FAQ`, `Selesai latihan`, keterangan simulasi lokal, stepper/card, dan footer merah gelap OJK simulasi).
  - `WalkinStep1.tsx`, `WalkinStep2.tsx`, `WalkinStep3.tsx`, `WalkinStep4.tsx`, `WalkinModals.tsx` (konfirmasi pre-registrasi, panduan swafoto, pendaftaran berhasil, dan modal info/FAQ ringkas).
- **Rute & Layar Imersif**:
  - `apps/web/src/router/practice.ts`: `klasikRoute.validateSearch` menerima `tahap: "walk-in"`.
  - `apps/web/src/components/layout/useImmersiveScreen.ts`: mengembalikan `true` untuk `tahap === "walk-in"`.

## Tasklist

1. Buat `apps/web/e2e/klasik-walkin.spec.ts` (desktop lengkap 6 layar + `@hp` responsif) dan jalankan RED.
2. Perbarui `apps/web/e2e/klasik-landing.spec.ts` dan `apps/web/e2e/klasik-verifikasi.spec.ts` yang terdampak pengaktifan Walk-in.
3. Implementasikan `walkinState.ts`, komponen `walkin/*`, integrasi `KlasikStartDialog.tsx`, `routes/klasik/index.tsx`, `router/practice.ts`, dan `useImmersiveScreen.ts` hingga semua tes GREEN.
4. Perbarui `.github/workflows/ci.yml` dan `docs/decisions.md` bila diperlukan, lalu jalankan `typecheck`, `lint`, unit test web, dan `build`.
