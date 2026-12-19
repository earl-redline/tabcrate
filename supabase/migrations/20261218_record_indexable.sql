-- Which record pages search engines may index (Dec 18, 2026; Dig notes 9c "strongest tranche").
-- One rule, used by both the record page's robots tag (record_indexable) and the sitemap (indexable_record_ids):
-- a MUSIC record that plays on the page, has a known BPM or key, and gives a sampler a real lead:
--   - a "Samples / Sampled by" link (MusicBrainz), or
--   - a clearance contact with an email or website (from the rights holders' Discogs pages), or
--   - a public-domain / CC licence (every Internet Archive record is PD Mark, CC0 or CC BY; see loader).
-- Spoken word / audiobooks and pages with "?" BPM and key stay readable but are not indexed. Pages join on their own
-- once the nightly dig fills the gaps. Safe to run again. Read-only functions; no table or data change.

create or replace function public.record_is_indexable(r public.records) returns boolean
language sql stable set search_path = '' as $$
  select r.kind = 'music'
    and (r.youtube_id is not null or (r.archive_item is not null and r.archive_file is not null))
    and (r.bpm is not null or r.key_root is not null)
    and (
      r.archive_item is not null
      or coalesce(jsonb_array_length(case when jsonb_typeof(r.samples) = 'array' then r.samples end), 0) > 0
      or coalesce(jsonb_array_length(case when jsonb_typeof(r.sampled_by) = 'array' then r.sampled_by end), 0) > 0
      or exists (
        select 1
        from jsonb_array_elements(coalesce(r.master_rights, '[]'::jsonb) || coalesce(r.publishing_rights, '[]'::jsonb)) h
        join public.rights_contacts c on c.discogs_id = (h->>'discogs_id')::bigint
        where h ? 'discogs_id' and (h->>'discogs_id') ~ '^[0-9]+$'
          and (cardinality(c.emails) > 0 or cardinality(c.websites) > 0)
      )
    )
$$;

create or replace function public.record_indexable(p_id bigint) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select public.record_is_indexable(r) from public.records r where r.id = p_id), false)
$$;

create or replace function public.indexable_record_ids() returns setof bigint
language sql stable set search_path = '' as $$
  select r.id from public.records r where public.record_is_indexable(r) order by r.id
$$;

grant execute on function public.record_is_indexable(public.records) to anon, authenticated;
grant execute on function public.record_indexable(bigint) to anon, authenticated;
grant execute on function public.indexable_record_ids() to anon, authenticated;
