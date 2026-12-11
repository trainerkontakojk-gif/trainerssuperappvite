# Design system v2: foto orang dan aturan yang belum ditulis

Lane C (perubahan tampilan lintas modul + satu field tambahan opsional di respons API, tanpa migrasi). Mockup "Design system v2 dan foto" disetujui Fajar 2026-12-11 (`/mnt/project-files/telaah-design-system/index.html`).

## Requirement

- Foto orang di Forecast SIDAK dan Profiler terlalu kecil. Root aplikasi 14px, jadi `size-6` hanya 21px: baris Forecast dan tabel peserta 21px, kartu peserta 28px, profil 84px.
- Satu skala foto untuk seluruh aplikasi, selalu bulat, inisial dua huruf, foto daftar dimuat saat terlihat.
- SIDAK (Forecast, kartu agen, profil agen) memakai posisi foto (`photo_frame`) yang diatur di Profiler; sekarang selalu potongan tengah.
- `docs/design.md` belum punya bagian Warna dan Tipografi, serta aturan foto, tombol, formulir, status, keadaan muat/kosong/gagal, radius/bayangan, dialog vs halaman. `docs/design-guidelines.md` bertentangan dengan aplikasi (Profiler ungu, blob, `rounded-3xl`, label kapital renggang).

## Design

- `Avatar` (`components/ui/avatar.tsx`): ukuran `xs 24 · sm 32 · md 40 · lg 56 · xl 80 · 2xl 120 · 3xl 160` dalam px. `default` = sm.
- `PersonPhoto` (`components/ui/person-photo.tsx`): Avatar + posisi foto (`getPhotoFrame`), inisial dua huruf, `loading="lazy"` untuk daftar.
- Pemakaian: Forecast baris agen md; kartu agen SIDAK md; profil agen SIDAK 2xl (desktop 160); tabel peserta md; kartu peserta ringkas lg, nyaman xl; daftar di dialog Statistik md; profil peserta dan KTP saya 2xl.
- API: `forecast.ts` dan `agent-directory.ts` ikut memilih `photo_frame`; tipe `SidakAgentForecastEntry`, `AgentDirectoryEntry`, dan `AgentDetailData.peserta` mendapat `photo_frame?` opsional. Snapshot lama tanpa field tetap valid.
- Dokumen: `docs/design.md` bagian 2 Warna, 3 Tipografi, dan komponen baru; `docs/design-guidelines.md` menjadi penunjuk.

## Tasklist

- [x] RED: `e2e/person-photo-size.spec.ts` (Forecast, daftar agen SIDAK, kartu/tabel/profil Profiler, KTP saya) dan kasus baru di `sidak-forecast-cross-year-api.spec.ts`.
- [x] GREEN: Avatar, PersonPhoto, pemakaian, API.
- [x] Dokumen.
- [ ] Tahap berikut (PR terpisah): token tipografi bernama dan migrasi bertahap `text-[13px]`.
