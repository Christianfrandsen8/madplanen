-- Madplanen: photos of own recipes (kilde 'egen'), in the storage bucket opskrift-billeder.
-- One file per recipe, <opskrift.id>.jpg, made small on the phone (at most 1200 px, JPEG).
-- opskrift.billede_url holds the file's public URL. Other sites' recipes keep a link to the
-- site's own image in billede_url; those images are never copied here.
--
-- The bucket is public for reading (an <img> needs no sign-in, and works offline once cached);
-- the file names are random uuids. Only household members can upload, replace or delete.
-- Run in the MyMoney Supabase project after its supabase/schema.sql. Safe to run again.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('opskrift-billeder', 'opskrift-billeder', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "madplanen members upload photos" on storage.objects;
create policy "madplanen members upload photos" on storage.objects for insert to authenticated
  with check (bucket_id = 'opskrift-billeder' and public.is_household_member());

drop policy if exists "madplanen members replace photos" on storage.objects;
create policy "madplanen members replace photos" on storage.objects for update to authenticated
  using (bucket_id = 'opskrift-billeder' and public.is_household_member())
  with check (bucket_id = 'opskrift-billeder' and public.is_household_member());

drop policy if exists "madplanen members delete photos" on storage.objects;
create policy "madplanen members delete photos" on storage.objects for delete to authenticated
  using (bucket_id = 'opskrift-billeder' and public.is_household_member());

-- upsert reads the existing object first, so members need select on the bucket too.
drop policy if exists "madplanen members read photos" on storage.objects;
create policy "madplanen members read photos" on storage.objects for select to authenticated
  using (bucket_id = 'opskrift-billeder' and public.is_household_member());
