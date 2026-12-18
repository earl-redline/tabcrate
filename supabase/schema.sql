-- TabCrate database (Supabase / Postgres).
-- APPLIED on 2026-11-27 as migrations: create_catalogue_and_favorites, grant_table_privileges,
-- tighten_public_role_privileges, add_rights_holders, filter_options_function, add_enrichment_tracking,
-- add_title_tracking, add_internet_archive_audio, add_cover_flag, add_measured_at, add_sample_links, add_profiles_and_marketing_opt_in, add_bpm_key_suggestions,
-- add_play_history.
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
create index records_created_idx   on public.records (created_at);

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

-- grant_table_privileges + tighten_public_role_privileges
grant select, insert, update, delete on public.records to service_role;
grant select, insert, update, delete on public.favorites to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select on public.records to anon, authenticated;
grant select, insert, delete on public.favorites to authenticated;
revoke truncate, references, trigger on public.records, public.favorites from anon, authenticated;

-- add_rights_holders: who to contact for clearance, from Discogs credits.
-- Each entry: {"name": "...", "role": "Label" | "Phonographic Copyright (p)" | "Published By" | ..., "discogs_id": 123}
alter table public.records
  add column master_rights     jsonb  not null default '[]',
  add column publishing_rights jsonb  not null default '[]',
  add column writers           text[] not null default '{}';

create table public.rights_contacts (
  discogs_id        bigint primary key,
  name              text not null,
  emails            text[] not null default '{}',
  websites          text[] not null default '{}',
  parent_name       text,
  parent_discogs_id bigint,
  fetched_at        timestamptz not null default now()
);
alter table public.rights_contacts enable row level security;
create policy "rights contacts are public" on public.rights_contacts
  for select to anon, authenticated using (true);
grant select on public.rights_contacts to anon, authenticated;
grant select, insert, update, delete on public.rights_contacts to service_role;

-- filter_options_function: filter choices for the site, built from the data (with counts).
-- See the live definition with:  select pg_get_functiondef('public.filter_options'::regproc);
-- Returns {genres:[{name,n}], styles:[{name,genre,n}], talk:{style:n}, themes:{theme:n},
--          eras:[decade], regions:[{name,n}], sources:[...], total:n}
-- Executable by anon/authenticated/service_role; search_path = ''.

-- add_enrichment_tracking: when each record was last checked by the BPM/key steps.
alter table public.records
  add column mb_checked_at timestamptz,
  add column ab_checked_at timestamptz,
  add column gsb_checked_at timestamptz;
create index records_mb_pending_idx on public.records (id) where musicbrainz_recording_id is null and mb_checked_at is null;
create index records_ab_pending_idx on public.records (id) where musicbrainz_recording_id is not null and ab_checked_at is null;

-- add_title_tracking: original YouTube title, and when the title was checked against the release track list.
alter table public.records
  add column video_title text,
  add column title_checked_at timestamptz;
create index records_title_pending_idx on public.records (id) where title_checked_at is null;

-- Migration add_internet_archive_audio: Internet Archive audio records (one per audio file).
-- archive_id = "<item>/<file>" (unique); archive_item / archive_file build the play and page links;
-- license_url = the item's license (the loader only keeps public domain, CC0 and CC BY).
alter table public.records
  add column if not exists archive_item text,
  add column if not exists archive_file text,
  add column if not exists license_url text;
create index if not exists records_archive_item_idx on public.records (archive_item);

-- Migration add_cover_flag: covers of someone else's song (shown with a "Cover" label).
alter table public.records add column if not exists is_cover boolean not null default false;

-- Migration add_measured_at: when TabCrate measured BPM/key from the audio itself (Internet Archive only).
alter table public.records add column if not exists measured_at timestamptz;

-- Migration add_sample_links: "Samples / Sampled by" from MusicBrainz "samples material" relationships (CC0).
alter table public.records
  add column if not exists samples jsonb,
  add column if not exists sampled_by jsonb,
  add column if not exists samples_checked_at timestamptz;

-- Migration add_profiles_and_marketing_opt_in: one profile per account (made on sign-up by a trigger).
create table if not exists public.profiles (
  id                  uuid primary key references auth.users(id) on delete cascade,
  email               text not null,
  marketing_opt_in    boolean not null default false,
  marketing_opt_in_at timestamptz,
  is_admin            boolean not null default false,
  created_at          timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "own profile: read" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile: update" on public.profiles for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
grant select on public.profiles to authenticated;
grant update (marketing_opt_in, marketing_opt_in_at) on public.profiles to authenticated;
grant select, insert, update, delete on public.profiles to service_role;
revoke truncate, references, trigger on public.profiles from anon, authenticated;
-- Triggers on auth.users: handle_new_user() inserts the profile (marketing_opt_in from the sign-up metadata);
-- handle_user_email_change() keeps profiles.email in step. Both security definer, search_path ''.

-- Migration add_bpm_key_suggestions: user-suggested BPM/key corrections, approved by the owner.
create table if not exists public.bpm_key_suggestions (
  id          bigint generated always as identity primary key,
  record_id   bigint not null references public.records(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  bpm         numeric(5,1) check (bpm is null or bpm between 40 and 250),
  key_root    smallint check (key_root between 0 and 11),
  key_mode    text check (key_mode in ('maj', 'min')),
  note        text check (note is null or length(note) <= 300),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at  timestamptz not null default now(),
  reviewed_at timestamptz,
  check ((key_root is null) = (key_mode is null)),
  check (bpm is not null or key_root is not null)
);
-- Unique pending suggestion per (record, user); public.is_admin() (security definer, reads profiles.is_admin);
-- RLS: insert own pending, read own (admin reads all), admin updates status; column grants limit what users write.
-- Trigger apply_approved_suggestion(): on status -> approved, copies bpm / key onto records with source 'user'.

-- Migration add_play_history: History list, every record a signed-in user starts playing.
create table public.play_history (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  record_id  bigint not null references public.records(id) on delete cascade,
  played_at  timestamptz not null default now()
);
create index play_history_user_time_idx on public.play_history (user_id, played_at desc, id desc);
create index play_history_record_idx on public.play_history (record_id);
alter table public.play_history enable row level security;
create policy "own history: read" on public.play_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "own history: add" on public.play_history
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own history: retime" on public.play_history
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "own history: remove" on public.play_history
  for delete to authenticated using ((select auth.uid()) = user_id);
-- Users only send record_id; user_id and played_at always come from the defaults.
grant select, delete on public.play_history to authenticated;
grant insert (record_id) on public.play_history to authenticated;
grant update (played_at) on public.play_history to authenticated;
grant select, insert, update, delete on public.play_history to service_role;
revoke all on public.play_history from anon;
revoke truncate, references, trigger on public.play_history from authenticated;
-- Triggers (security invoker, search_path ''; row rules apply):
--   play_history_merge_repeat (before insert): same record as the user's latest entry -> move that entry's
--     played_at to now and skip the insert, so a record playing twice in a row keeps one entry.
--   play_history_trim (after insert): delete the user's entries beyond the newest 500.
-- See the live definitions with: select pg_get_functiondef('public.play_history_merge_repeat'::regproc);

-- Pending migration 20261212_music_coverage (full definition in migrations/20261212_music_coverage.sql).
-- public.enrichment_runs stores one summary per completed provider step. Admin-only SELECT via RLS.
-- public.music_coverage() checks public.is_admin() and returns music-only coverage and 14 days of activity.

-- Pending 20261213_research. See migrations/20261213_research.sql for the idempotent definition.
-- Private research_tasks, research_candidates, research_settings, research_cache, research_runs.
-- research_worker is service-only. research_admin checks is_admin before every action.
-- Manual approval fills only gaps. An approved field has source 'research'.

-- Analytics: applied 20261212_analytics (full definition in migrations/20261212_analytics.sql); 20261217_play_page
-- (plays may carry page = home | record) is in migrations/20261217_play_page.sql.
-- public.analytics_daily holds anonymous daily counts (no visitor ids, no IP addresses): RLS on, no grants.
-- record_events() is the public counting function; analytics_report() is admin-only and checks public.is_admin().

-- Pending 20261212_catalogue_growth (full definition in migrations/20261212_catalogue_growth.sql).
-- records_created_idx on records(created_at). catalogue_growth() is admin-only and returns daily running totals
-- from records.created_at, starting at 0 the day before the first record.
