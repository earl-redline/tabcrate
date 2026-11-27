-- TabCrate database (Supabase / Postgres).
-- APPLIED on 2026-11-27 as migration "create_catalogue_and_favorites".
-- Keep this file in sync with the live database when the schema changes.
--
-- Design:
--  * records: one row per playable record or voice clip (one YouTube video = one record).
--  * genres / styles / themes are text lists on each record, so a new style or theme is just a new word.
--  * bpm / key are null when unknown; bpm_source / key_source say where a value came from
--    (acousticbrainz, deezer, getsongbpm, user).
--  * dig_order is a random number used for fast random digging.
--  * favorites: per signed-in user.

create table public.records (
  id                bigint generated always as identity primary key,
  kind              text not null check (kind in ('music', 'talk')),
  artist            text not null,
  title             text not null,
  release_title     text,
  year              int,
  country           text,
  region            text,
  label             text,
  genres            text[] not null default '{}',
  styles            text[] not null default '{}',
  themes            text[] not null default '{}',
  source            text not null,
  youtube_id        text unique,
  archive_id        text unique,
  discogs_release_id bigint,
  discogs_master_id  bigint,
  musicbrainz_recording_id uuid,
  deezer_track_id   bigint,
  bpm               numeric(5,1) check (bpm is null or bpm between 20 and 300),
  bpm_source        text,
  key_root          smallint check (key_root between 0 and 11),
  key_mode          text check (key_mode in ('maj', 'min')),
  key_source        text,
  dig_order         double precision not null default random(),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  check ((key_root is null) = (key_mode is null))
);

create index records_kind_idx      on public.records (kind);
create index records_year_idx      on public.records (year);
create index records_bpm_idx       on public.records (bpm);
create index records_key_idx       on public.records (key_root, key_mode);
create index records_region_idx    on public.records (region);
create index records_source_idx    on public.records (source);
create index records_dig_order_idx on public.records (dig_order);
create index records_genres_idx    on public.records using gin (genres);
create index records_styles_idx    on public.records using gin (styles);
create index records_themes_idx    on public.records using gin (themes);
create index records_discogs_idx   on public.records (discogs_release_id);
create index records_mbid_idx      on public.records (musicbrainz_recording_id);

create table public.favorites (
  user_id    uuid not null references auth.users(id) on delete cascade,
  record_id  bigint not null references public.records(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, record_id)
);
create index favorites_record_idx on public.favorites (record_id);

alter table public.records   enable row level security;
alter table public.favorites enable row level security;

create policy "catalogue is public" on public.records
  for select to anon, authenticated using (true);
create policy "own favorites: read" on public.favorites
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own favorites: add" on public.favorites
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own favorites: remove" on public.favorites
  for delete to authenticated using ((select auth.uid()) = user_id);
