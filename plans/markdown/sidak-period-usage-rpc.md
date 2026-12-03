# SIDAK Periode QA: agregasi pemakaian

## Requirement

`GET /sidak/periods/usage` dengan `sidak.config.manage` mengembalikan
`QAPeriodUsage[]` dalam satu RPC. Sertakan semua periode dalam urutan tahun dan
bulan terbaru, dengan hitungan eksak setiap baris temuan dan setiap versi aturan
yang berlaku dari periode tersebut. Periode kosong mendapat nol. Kegagalan
database harus menghasilkan respons error yang aman untuk pengguna.

## Design

- `get_qa_period_usage()` mengagregasi kedua tabel detail secara terpisah dan
  menggabungkan hasilnya dengan `qa_periods` lewat dua `LEFT JOIN`. Satu nilai
  JSONB berisi array terurut menghindari batas baris PostgREST untuk hasil tabel.
- Fungsi SQL `STABLE`, `SECURITY INVOKER`, dengan `search_path` kosong dan nama
  tabel berkualifikasi. RPC backend mendapat `EXECUTE` untuk `service_role`.
  `PUBLIC`, `anon`, dan `authenticated` tidak mendapat `EXECUTE`. Daftarkan
  signature di guard D5.1/D5.9. Migration dan rollback tidak menulis data.
- Service menggunakan RPC tanpa fallback. Daftar periode tetap memakai cache
  sendiri. DELETE tetap memeriksa dua hitungan terbaru untuk ID yang diminta.

## Tasklist

- [x] Buktikan RED untuk round trip di Playwright API, lalu buktikan hitungan,
      akses, kegagalan RPC, isolasi daftar periode, dan pengecekan DELETE.
- [x] Tambahkan migration dan rollback. Periksa replay, ACL, dan hasil fixture
      sintetis. Jalankan pemeriksaan Lane D dan catat batas verifikasi lokal.
- [ ] Setelah persetujuan deployment, terapkan migration di target dan verifikasi
      RPC tersedia untuk backend sebelum push API ke `main` yang memicu auto-deploy.
      Untuk rollback, pulihkan API lama dahulu, baru jalankan rollback SQL.

### Verifikasi lokal

Siapkan workdir Supabase disposable dengan seluruh migration, tanpa seed dan
dengan `api.max_rows` bernilai `10`. Spec memakai 12 periode lintas tahun, sehingga
batas baris tetap berlaku pada daftar biasa sementara respons RPC berisi semua
periode. Gunakan project dan port loopback terisolasi.

```sh
E2E_SUPABASE_WORKDIR=/path/to/disposable pnpm --dir apps/web exec playwright test \
  --config=playwright.api.config.ts --project sidak-period-usage-real-backend \
  --reporter=line --workers=1
```
