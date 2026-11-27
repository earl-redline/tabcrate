-- TabCrate database (Supabase / Postgres). DRAFT for step 2: not applied yet.
-- Paste into Supabase: SQL Editor -> New query -> Run.
--
-- Design notes:
--  * records: one row per record or voice clip.
--  * tags: every filterable label (genre, style, dialogue type, theme...) lives in ONE table,
--    so new filters or themes are new rows, not new columns.
--  * favorites: per signed-in user.

create table if not exists records (
  id           bigint generated always as identity primary key,
  kind         text not null check (kind in ('music', 'talk')),
  artist       text not null,
  title        text not null,
  year         int,
  region       text,
  label        text,
  source       text not null,               -- 'YouTube (via Discogs)', 'Internet Archive', ...
  discogs_release_id bigint,
  youtube_id   text,
  bpm          numeric(5,1),                -- null = unknown
  key_root     smallint check (key_root between 0 and 11),
  key_mode     text check (key_mode in ('maj', 'min')),
  bpm_key_source text,                      -- 'getsongbpm', 'user', 'analysis'
  created_at   timestamptz not null default now()
);

create table if not exists tags (
  id    bigint generated always as identity primary key,
  type  text not null check (type in ('genre', 'style', 'dialogue_type', 'theme')),
  name  text not null,
  unique (type, name)
);

create table if not exists record_tags (
  record_id bigint not null references records(id) on delete cascade,
  tag_id    bigint not null references tags(id) on delete cascade,
  primary key (record_id, tag_id)
);

create table if not exists favorites (
  user_id    uuid not null references auth.users(id) on delete cascade,
  record_id  bigint not null references records(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, record_id)
);

-- Speed up the common filters.
create index if not exists records_kind_idx on records (kind);
create index if not exists records_bpm_idx on records (bpm);
create index if not exists records_key_idx on records (key_root, key_mode);
create index if not exists records_year_idx on records (year);
create index if not exists record_tags_tag_idx on record_tags (tag_id);

-- Security: anyone can read the catalogue; only you (via the service key) can change it;
-- each user can only see and change their own favorites.
alter table records enable row level security;
alter table tags enable row level security;
alter table record_tags enable row level security;
alter table favorites enable row level security;

create policy "catalogue is public" on records for select using (true);
create policy "tags are public" on tags for select using (true);
create policy "record tags are public" on record_tags for select using (true);
create policy "own favorites: read" on favorites for select using (auth.uid() = user_id);
create policy "own favorites: add" on favorites for insert with check (auth.uid() = user_id);
create policy "own favorites: remove" on favorites for delete using (auth.uid() = user_id);
