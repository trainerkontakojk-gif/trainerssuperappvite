-- Kembali ke ON DELETE CASCADE: menghapus folder kembali ikut menghapus peserta
-- dan temuan QA mereka. Hanya jalankan bila memang ingin perilaku lama.
alter table public.profiler_peserta
  drop constraint if exists profiler_peserta_batch_name_fkey;

alter table public.profiler_peserta
  add constraint profiler_peserta_batch_name_fkey
  foreign key (batch_name) references public.profiler_folders(name)
  on delete cascade on update cascade;
