-- Apply once in the Supabase SQL editor. No changes to catalogue rows.
begin;
create table if not exists public.enrichment_runs (
  id uuid primary key default gen_random_uuid(),
  finished_at timestamptz not null default now(),
  provider text not null,
  attempts integer not null check (attempts >= 0),
  matched integer not null check (matched >= 0),
  errors integer not null check (errors >= 0 and errors + matched <= attempts),
  retries integer not null check (retries between 0 and attempts),
  bpm integer not null check (bpm between 0 and matched),
  keys_found integer not null check (keys_found between 0 and matched)
);
alter table public.enrichment_runs enable row level security;
revoke all on public.enrichment_runs from public, anon, authenticated;
grant insert on public.enrichment_runs to service_role;
grant select on public.enrichment_runs to authenticated;
drop policy if exists read_admin_runs on public.enrichment_runs;
create policy read_admin_runs on public.enrichment_runs for select to authenticated
  using ((select public.is_admin()));

create or replace function public.music_coverage() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if public.is_admin() is not true then
    raise insufficient_privilege;
  end if;
  return (
    with music as materialized (
      select genres, source, case when year > 0 then (year / 10 * 10)::text || 's' else 'Unknown' end as decade,
        bpm is not null as b, key_root is not null and key_mode is not null as k,
        coalesce(nullif(bpm_source,''),'Unknown') as bp,
        coalesce(nullif(key_source,''),'Unknown') as kp
      from public.records where kind = 'music'
    ), segments as (
      select grp.dimension, grp.label, count(*) as total, count(*) filter(where b) as bpm,
        count(*) filter(where k) as keys_found, count(*) filter(where b and k) as both_count
      from music cross join lateral (
        values ('all','All music'), ('source',source), ('decade',decade)
        union all
        select distinct 'genre', coalesce(nullif(g,''),'Unknown')
          from unnest(case when cardinality(genres) > 0 then genres else array['Unknown'] end) g
      ) grp(dimension,label)
      group by 1,2
    ), providers as (
      select p.label, count(*) as tracks, count(*) filter(where b and bp=p.label) as bpm,
        count(*) filter(where k and kp=p.label) as keys_found
      from music cross join lateral (
        select bp as label where b union select kp where k
      ) p group by 1
    ), activity as (
      select (finished_at at time zone 'UTC')::date as day, provider,
        sum(attempts) as attempts, sum(matched) as matched, sum(errors) as errors,
        sum(retries) as retries, sum(bpm) as bpm, sum(keys_found) as keys_found
      from public.enrichment_runs
      where finished_at >= (((now() at time zone 'UTC')::date - 13)::timestamp at time zone 'UTC')
      group by 1,2
    )
    select jsonb_build_object(
      'updated', now(),
      'segments', coalesce((select jsonb_agg(s order by total desc, label) from segments s),'[]'),
      'providers', coalesce((select jsonb_agg(p order by tracks desc, label) from providers p),'[]'),
      'activity', coalesce((select jsonb_agg(a order by day desc, provider) from activity a),'[]')
    )
  );
end;
$$;
revoke all on function public.music_coverage() from public, anon;
grant execute on function public.music_coverage() to authenticated;
commit;
