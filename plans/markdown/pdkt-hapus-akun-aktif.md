# Hapus email PDKT hanya untuk akun aktif (Lane D)

## Requirement

- `soft_delete_pdkt_mailbox_item` hanya melihat `profiles.role`. Pendaftar bisa meminta role trainer dan tetap `pending`, dan akun yang dihapus tetap menyimpan role-nya. Keduanya bisa menghapus email mana pun lewat RPC langsung bila tahu ID-nya.
- Akun belum disetujui, dihapus, atau habis masa aktif ditolak dengan `42501`. Aturan untuk akun aktif tidak berubah.

## Design

- Role diambil dari `app_internal.active_profile_role()`, helper yang sama dengan policy `require_active_account`.
- Tanda tangan fungsi dan grant tetap; EXECUTE tidak dicabut (`docs/architecture.md`, kontrak fungsi exposed).
- Role terdampak: `authenticated`. `anon` tetap ditolak oleh `auth.uid()`. API memakai JWT pengguna dan sudah menolak akun nonaktif, jadi urutan pasang migrasi dan API bebas.
- Tidak ada data yang diubah. Rollback mengembalikan fungsi lama dan membuka celahnya lagi.

## Tasklist

- [x] `pdkt-mailbox-delete-active-account-api.spec.ts` RED (project `db-guard-real-backend`, jalan di CI)
- [x] Migrasi `20261226030000_pdkt_soft_delete_active_account.sql` dan rollback, GREEN
- [ ] Fajar menyetujui merge dan pemasangan migrasi di production
