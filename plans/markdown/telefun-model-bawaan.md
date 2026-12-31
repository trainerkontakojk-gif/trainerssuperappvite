# Model panggilan Telefun di Monitoring

Lane C. Mockup disetujui Fajar 2026-12-31 ("Setuju, jadi bawaan").

## Requirement

- Admin dan trainer memilih model suara Telefun di Monitoring → Model, baris "Panggilan Telefun". Agen dan leader mendapat 403.
- Pilihan itu menjadi bawaan semua user mulai panggilan berikutnya, juga di halaman Telefun yang sudah terbuka.
- User masih bisa memilih model lain untuk akunnya. Setiap perubahan bawaan, termasuk "Pakai bawaan", mengganti pilihan lama.
- Sebelum bawaan pernah diatur, pilihan user tidak berubah. Penugasan yang sudah dibuat memakai model tersimpannya.
- Sakelar "Pangkas konteks panggilan panjang" ditandai "Khusus Gemini Live".

## Design

- Tugas `telefun_live` di `AI_TASKS`, memakai tabel dan RPC `ai_model_policy` yang ada. Tanpa migrasi. Pilihannya `TELEFUN_LIVE_MODELS`.
- Revisi bawaan = id baris audit terakhir tugas itu. Reset menghapus baris kebijakan tetapi tetap menulis audit, jadi revisi selalu maju.
- `GET /telefun/settings` mengirim `telefunDefaultModelId` dan `telefunModelDefaultRevision`. `PUT` menyimpan revisi yang dikirim balik. Model milik user hanya dipakai bila revisinya sama dengan revisi sekarang, jadi simpanan dari halaman lama tidak menahan model lama.
- Kebijakan dibaca langsung, tanpa cache 60 detik. Gagal membaca menghasilkan galat, bukan diam-diam memakai model lain.
- Web membaca ulang pengaturan saat Mulai ditekan. Coba lagi setelah gagal tersambung memakai konfigurasi panggilan yang sama.
- GPT-Live dan Eleven Realtime ditagih per menit dengan tarif di kode, jadi dianggap sudah punya harga.

## Tasklist

- [x] RED: API nyata, layar Pengaturan Telefun
- [x] Tipe, API, web
- [x] Tes panggilan berikutnya dan Monitoring, termasuk `@hp`
- [x] Dokumentasi, keputusan, changelog
