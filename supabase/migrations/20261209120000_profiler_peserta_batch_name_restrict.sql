-- Folder yang masih berisi peserta tidak boleh terhapus (keputusan Fajar 2026-12-09).
--
-- profiler_peserta.batch_name dulu ON DELETE CASCADE ke profiler_folders(name),
-- dan qa_temuan / qa_dashboard_agent_period_summary / efek_participants
-- ber-cascade ke peserta. Menghapus folder, tim (parent_id cascade), atau tahun
-- (year_id cascade) ikut menghapus peserta dan seluruh temuan QA mereka.
-- RESTRICT membuat penghapusan itu gagal (23503) selama masih ada peserta;
-- ON UPDATE CASCADE tetap, agar ganti nama folder ikut ke peserta.
--
-- Nama constraint dicari dari kolomnya, bukan diasumsikan, karena skema
-- produksi pernah menyimpang dari replay migrasi.
do $$
declare
  fk record;
begin
  for fk in
    select c.conname
      from pg_constraint c
     where c.conrelid = 'public.profiler_peserta'::regclass
       and c.confrelid = 'public.profiler_folders'::regclass
       and c.contype = 'f'
  loop
    execute format('alter table public.profiler_peserta drop constraint %I', fk.conname);
  end loop;
end
$$;

alter table public.profiler_peserta
  add constraint profiler_peserta_batch_name_fkey
  foreign key (batch_name) references public.profiler_folders(name)
  on delete restrict on update cascade;
