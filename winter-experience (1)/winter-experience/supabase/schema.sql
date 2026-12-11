-- Winter Experience: run this whole file once in Supabase > SQL Editor.
-- It is safe to run again; every statement is idempotent.

-- 1. Content table -----------------------------------------------------------
-- Exactly two rows exist:
--   'draft' : what the editor (/admin) autosaves while you work
--   'live'  : the published copy that visitors see at /
-- The content column holds the version 2 JSON model (settings + pages, each page
-- with its own text, photo/video and music). Content saved by the first version
-- of this project is upgraded automatically by the app, nothing to migrate here.
create table if not exists public.site_content (
  id         text primary key check (id in ('draft', 'live')),
  content    jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

insert into public.site_content (id)
values ('draft'), ('live')
on conflict (id) do nothing;

-- Keep updated_at honest, whatever the client sends.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists site_content_touch on public.site_content;
create trigger site_content_touch
  before update on public.site_content
  for each row execute function public.touch_updated_at();

-- 2. Row Level Security -------------------------------------------------------
alter table public.site_content enable row level security;

-- Visitors (anon key) can read ONLY the published copy. The draft stays private.
drop policy if exists "public reads live" on public.site_content;
create policy "public reads live"
  on public.site_content
  for select
  to anon, authenticated
  using (id = 'live');

-- The signed-in admin can read and write both rows.
-- (Disable public sign-ups in Authentication so only your own user exists.)
drop policy if exists "admin full access" on public.site_content;
create policy "admin full access"
  on public.site_content
  for all
  to authenticated
  using (true)
  with check (true);

-- 3. Media bucket ---------------------------------------------------------------
-- One public bucket holds photos, videos and music, so the visitor page can load
-- files by URL. Only the signed-in admin can upload, replace or delete.
-- 50 MB per file. Note: the Free plan caps every upload at 50 MB project-wide.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  52428800,
  array[
    'image/jpeg', 'image/png', 'image/webp',
    'video/mp4', 'video/webm', 'video/quicktime',
    'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
    'audio/wav', 'audio/x-wav', 'audio/ogg'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Public buckets serve files by URL without any policy. These policies control
-- who may write to, and list, the bucket through the API.
drop policy if exists "admin list" on storage.objects;
create policy "admin list"
  on storage.objects
  for select
  to authenticated
  using (bucket_id = 'media');

drop policy if exists "admin upload" on storage.objects;
create policy "admin upload"
  on storage.objects
  for insert
  to authenticated
  with check (bucket_id = 'media');

drop policy if exists "admin update" on storage.objects;
create policy "admin update"
  on storage.objects
  for update
  to authenticated
  using (bucket_id = 'media')
  with check (bucket_id = 'media');

drop policy if exists "admin delete" on storage.objects;
create policy "admin delete"
  on storage.objects
  for delete
  to authenticated
  using (bucket_id = 'media');
