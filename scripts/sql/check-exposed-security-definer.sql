-- Read-only. Fungsi SECURITY DEFINER di schema yang diekspos (public, graphql_public)
-- yang bisa dijalankan anon atau authenticated, dengan tanda apakah body-nya
-- memeriksa pemanggil. Dipakai saat cek keamanan untuk peringatan advisor
-- "Function executable by anon/authenticated" yang sudah diterima
-- (docs/decisions.md, 2026-12-19; docs/architecture.md "Peringatan advisor yang sudah diterima").
-- Baris dengan cek_pemanggil = false dan bukan trigger perlu dilaporkan, kecuali
-- fungsi itu hanya meneruskan ke fungsi lain yang memeriksa (lihat kolom catatan).
with f as (
  select
    n.nspname as schema,
    p.proname as nama,
    pg_get_function_identity_arguments(p.oid) as argumen,
    p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype) as trigger,
    has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
    has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated,
    p.prosrc ~* '(auth\.(uid|role|jwt)\s*\(|request\.jwt\.claims|assert_service_role|is_admin|is_admin_or_trainer|has_role|current_user_role|get_auth_role|is_super_admin|is_approved_trainer|active_profile_role)' as cek_pemanggil,
    p.prosrc ~* 'submit_pdkt_mailbox_reply_with_(subject|outcome)' as meneruskan_ke_pdkt
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef
    and n.nspname in ('public', 'graphql_public')
    and p.prokind = 'f'
    and not exists (
      select 1 from pg_depend d
      where d.objid = p.oid and d.deptype = 'e'
    )
)
select
  schema, nama, argumen, trigger, anon, authenticated, cek_pemanggil,
  case
    when trigger then 'trigger, tidak dipanggil langsung'
    when cek_pemanggil then 'memeriksa pemanggil'
    when meneruskan_ke_pdkt then 'meneruskan ke RPC balasan PDKT yang memeriksa auth.uid()'
    else 'LAPORKAN: tidak terlihat cek pemanggil'
  end as catatan
from f
where anon or authenticated
order by (not cek_pemanggil and not trigger and not meneruskan_ke_pdkt) desc, schema, nama;

-- Ringkasan jumlah (bandingkan dengan angka di docs/decisions.md):
-- select count(*) filter (where anon) as anon, count(*) filter (where authenticated) as authenticated from (<query di atas tanpa order by>) x;
