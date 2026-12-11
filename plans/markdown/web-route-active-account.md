# Guard route web untuk akun yang belum aktif

## Requirement

- Akun `pending`, yaitu akun yang belum disetujui, tidak bisa membuka halaman aplikasi lewat tautan langsung atau refresh. Akun itu selalu diarahkan ke `/waiting-approval`, sesuai `docs/auth-rbac.md` ("Login akun `pending` harus selalu berakhir di `/waiting-approval`").
- Status yang tidak dikenali juga diperlakukan sebagai belum aktif (default deny). Status lama `approved` tetap dinormalisasi menjadi `active` dan tetap bisa masuk.
- Akun `inactive`/`rejected` dan akun yang dihapus tetap mengikuti alur yang sudah ada.
- `/account` dan `/reset-password` tetap hanya membutuhkan sesi, supaya pengguna yang belum aktif masih bisa mengurus akunnya.

## Temuan

- `requireCapability` di `apps/web/src/router.tsx` hanya menolak `inactive` dan akun yang dihapus. Role akun `pending` sudah terisi sesuai permintaan signup, jadi akun itu lolos ke route yang izinnya dimiliki role tersebut, misalnya `/pdkt`.
- `requireAuth` (`/ketik`, `/ketik/history`, `/telefun`, `/telefun/history`, `/account`) dan `guardStaffHome` (`/dashboard`) sama sekali tidak memeriksa status.
- API sudah menolak semua status selain `active` (`apps/api/src/middleware/auth.ts`). Begitu pula RLS akun aktif (`20261211003400`). Celahnya ada di web: halaman dan data cache web bisa tampil walaupun API menolak.

## Design

- Buat satu helper `requireActiveProfile(profile)` di router, dipakai oleh `requireCapability`, `guardStaffHome`, dan `requireAuth`. Urutannya: profil kosong → `/`, akun dihapus atau `inactive` → `/waiting-approval` (perilaku yang ada), masa aktif habis → akhiri sesi, status selain `active` → `/waiting-approval`.
- Ganti nama guard sesi-saja untuk `/account` menjadi `requireSession`.

## Tasklist

- [x] RED: `account-pending-routes.spec.ts` (hermetic) dengan akun `pending` ke `/pdkt`, `/pdkt?ruang=1`, `/ketik`, `/telefun`, dan `/dashboard` diarahkan ke `/waiting-approval`. Akun `approved` (legacy) tetap masuk ke `/pdkt`.
- [x] GREEN: helper guard, lalu jalankan spec auth/shell yang relevan sebagai regresi.
- [x] `thermo-nuclear`, `pnpm typecheck`, `pnpm lint`, `pnpm build`, `git diff --check`, `graphify update .`, CHANGELOG.

## Catatan verifikasi

- Route KETIK dan Telefun kini membaca profil sebelum dimuat. Dua fixture tes menyesuaikan hal ini. `telefun-flow-telaah-recording.spec.ts` menambahkan origin Supabase E2E ke CSP `connect-src` produksi yang ditirunya, karena origin itu menggantikan `https://*.supabase.co`. `telefun-review-pdf.spec.ts` membaca judul halaman setelah telaah selesai dimuat, bukan saat route masih berjalan.
- Profil yang gagal dibaca di `requireAuth` dan `guardStaffHome` kini diarahkan ke `/`, sama dengan perilaku `requireCapability` yang sudah ada.
