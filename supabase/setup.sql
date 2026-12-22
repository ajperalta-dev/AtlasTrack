create table if not exists public.atlas_libraries (owner uuid primary key references auth.users on delete cascade, trips jsonb not null);
alter table public.atlas_libraries enable row level security;
grant select, insert, update, delete on public.atlas_libraries to authenticated;
create policy "Biblioteca personal" on public.atlas_libraries for all to authenticated using ((select auth.uid())=owner) with check ((select auth.uid())=owner);
insert into storage.buckets(id,name,public) values('atlas-media','atlas-media',false) on conflict do nothing;
create policy "Multimedia personal" on storage.objects for all to authenticated using (bucket_id='atlas-media' and (storage.foldername(name))[1]=(select auth.uid())::text) with check (bucket_id='atlas-media' and (storage.foldername(name))[1]=(select auth.uid())::text);
