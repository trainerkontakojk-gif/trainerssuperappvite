# SIDAK — Parameter QA v2: porsi skor, tanda perubahan, garis waktu versi

Status: dikerjakan 2026-12-11. Mockup "Parameter QA usulan desain" disetujui Fajar 2026-12-11.
Lane D (significant UI redesign pada halaman yang mengubah aturan skor). Hanya `apps/web`;
tanpa perubahan database, API, atau rumus skor.

## Requirement

Halaman `/sidak/settings` sudah rapi (rencana `sidak-settings-redesign.md`), tetapi tiga hal
yang dibutuhkan admin tidak terlihat:

1. **Porsi skor akhir.** "Empati 30%" berarti 30% dari kategori Non-critical. Dengan bobot
   kategori 40/60 itu hanya 12% dari skor. Angka ini hanya muncul untuk SLIK.
2. **Jumlah bobot per kategori.** `scoreSession` di `apps/api/src/lib/scoring.ts` membagi
   dengan jumlah bobot kategori, jadi jumlah 95% atau 110% diam-diam dinormalkan. Tidak ada
   peringatan.
3. **Perubahan draft dibanding versi berlaku** baru terlihat di dialog Publish.

Selain itu riwayat versi memakan sepertiga lebar (berubah jadi Select di HP, urutan waktu
hilang) dan di HP daftar parameter baru muncul setelah ±1,5 layar.

### Acceptance criteria

1. Riwayat versi = garis waktu di atas detail (`nav` "Riwayat versi"), urut periode efektif
   lalu nomor versi, kiri ke kanan; satu komponen untuk desktop dan HP (bergulir
   horizontal); Select "Versi" dihapus. Tiap butir: `v{n} · {status}`, "Mulai {periode}",
   `aria-current` pada yang terpilih.
2. Kepala versi: "Efektif mulai {periode} · dibuat {tanggal}" (+ "· disalin dari v{n}" bila
   ada). Untuk draft yang punya versi berlaku pembanding: satu baris "Dibanding v{n} yang
   berlaku: …" (bobot kategori, ditambah, dihapus, diubah). Pembanding sama dengan dialog
   Publish (`findEffectiveBaseline` periode draft) dan diff memakai `diffRuleVersions`.
3. Bobot kategori = satu bilah Non-critical | Critical (slider native transparan di atasnya,
   nama "Bobot Non-critical") + kotak angka; simpan tetap sekali per commit
   (`useCategoryWeightDraft`). Mode Flat menyebut bahwa bobot kategori tidak mengubah skor.
4. Tabel parameter: Parameter | Bobot | Porsi skor | N/A | Ambang | aksi (draft). Baris kepala
   kategori "{n}% dari skor akhir"; baris jumlah per kategori dengan peringatan bila bukan
   100%; kategori kosong menyebut porsinya selalu dihitung penuh. Porsi skor mengikuti
   `scoreSession` (weighted per kategori; flat/no_category atas semua parameter).
5. Di draft: baris "Baru di versi ini", "Bobot a% → b%" / "Diubah: …", dan baris versi
   berlaku yang dihapus ("Dihapus dari v{n}", dicoret). Bobot bisa diketik langsung di tabel
   (PUT parameter yang sudah ada, sekali saat blur/Enter bila berubah).
6. Di HP (container < ±588px) tiap parameter dua baris: nama + tanda + N/A/ambang, lalu bobot
   dan porsi skor; tanpa overflow horizontal; kontrol ≥44px.
7. Dialog tambah/edit: petunjuk "≈ n% dari skor akhir" di bawah bobot; Urutan pindah ke bawah.
8. Teks sistem "Urutan #n" dan "Tertaut ke parameter lama" tidak tampil di baris.

### Non-goals

Perubahan API, skema, rumus skor, alur publish; validasi wajib 100% (tetap peringatan saja).

## Design

- `settings/utils.ts`: `computeScoreShares(version, indicators)` dan `estimateIndicatorShare`.
- `settings/hooks/useRuleIndicators.ts`: hook muat parameter sebuah versi (dipindah dari
  `PublishRuleDialog`, dipakai dialog dan halaman).
- `RuleVersionList.tsx` → `RuleVersionTimeline`; `RuleVersionHeader.tsx` (meta + ringkasan
  diff); `CategoryWeightsSection.tsx` (bilah); `RuleIndicatorsSection.tsx` (tabel);
  `IndicatorFormDialog.tsx` (petunjuk porsi).
- Satu permintaan tambahan `GET /rule-versions/:id/indicators` untuk versi berlaku, hanya saat
  draft terpilih.

## Tasklist

- [x] RED: `apps/web/e2e/sidak-settings.spec.ts` kasus 2a–2e; kasus 1a, 1g, 1i, 1k disesuaikan
      karena tampilan itulah yang diubah.
- [x] GREEN: komponen di atas.
- [x] typecheck, lint, build web.
- [ ] E2E browser lokal (Chrome) — belum bisa dijalankan di lingkungan cloud (unduhan browser
      diblokir); jalankan `pnpm --dir apps/web exec playwright test sidak-settings.spec.ts --reporter=line --workers=1`.
