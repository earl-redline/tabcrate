-- TabCrate analytics (Dec 12, 2026). Apply once in the Supabase SQL editor, as the owner. Safe to run again.
-- Anonymous daily totals only: no user ids, no IP addresses, no cookies, no per-visit rows.
-- Needs public.is_admin() (already in the database). Keep EVENT_RULES in src/lib/analytics.ts in step with analytics_allowed().
begin;

create table if not exists public.analytics_daily (
  day date not null,
  env text not null check (env in ('production', 'preview', 'development')),
  event text not null,
  dim_type text not null default '',
  dim_value text not null default '',
  n bigint not null default 0 check (n >= 0),
  primary key (day, env, event, dim_type, dim_value)
);
alter table public.analytics_daily enable row level security;
revoke all on public.analytics_daily from public, anon, authenticated;
-- No policies and no grants: visitors can't read or write the table. Only the functions below touch it.

-- Labels: lower case, spaces become "-", only a-z 0-9 . _ ( ) and "-", at most 80 characters. Empty = null.
create or replace function public.analytics_label(raw text) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(regexp_replace(regexp_replace(lower(regexp_replace(coalesce(raw, ''), '^\s+|\s+$', '', 'g')), '\s+', '-', 'g'), '[^-a-z0-9._()]', '', 'g'), 80), '')
$$;

-- Which labels each event may carry. Must match EVENT_RULES in src/lib/analytics.ts.
create or replace function public.analytics_allowed(p_event text, p_type text, p_value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case
    when p_type = 'page' then p_event = 'page_view' and p_value in ('home', 'record')
    when p_type = 'source' then p_event = 'play_started' and p_value in ('youtube', 'archive')
    when p_type = 'variant' then (p_event = 'favorite_toggled' and p_value in ('added', 'removed'))
      or (p_event = 'preset_used' and p_value in ('artist', 'label', 'like'))
      or (p_event = 'login_prompt_clicked' and p_value in ('login', 'signup'))
    when p_type in ('host', 'utm_source', 'campaign') then p_event = 'page_view'
    else false
  end, false)
$$;

-- Adds one to a daily total. Each event and label type can hold at most 200 different labels a day, so nobody can fill the table.
create or replace function public.bump_analytics(p_day date, p_env text, p_event text, p_dim_type text, p_dim_value text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_dim_type <> '' and not exists (
       select 1 from public.analytics_daily
       where day = p_day and env = p_env and event = p_event and dim_type = p_dim_type and dim_value = p_dim_value)
     and (select count(*) from public.analytics_daily
          where day = p_day and env = p_env and event = p_event and dim_type = p_dim_type) >= 200 then
    return;
  end if;
  insert into public.analytics_daily (day, env, event, dim_type, dim_value, n)
  values (p_day, p_env, p_event, p_dim_type, p_dim_value, 1)
  on conflict (day, env, event, dim_type, dim_value) do update set n = public.analytics_daily.n + 1;
end;
$$;

-- The public counting function (anonymous visitors call it through the site's /api/track route).
-- Takes up to 25 events, ignores anything it doesn't know, and returns how many events it counted.
create or replace function public.record_events(p_env text, p_events jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  ev jsonb;
  dim jsonb;
  event_name text;
  dim_type text;
  dim_value text;
  today date := (now() at time zone 'utc')::date;
  saved integer := 0;
begin
  if p_env is null or p_env not in ('production', 'preview', 'development') or jsonb_typeof(p_events) is distinct from 'array' then
    return 0;
  end if;
  for ev in select value from jsonb_array_elements(p_events) limit 25 loop
    event_name := ev->>'event';
    if not coalesce(event_name in ('page_view', 'play_started', 'dig_pressed', 'share_dig_copied', 'record_link_copied',
        'favorite_toggled', 'preset_used', 'login_prompt_shown', 'login_prompt_dismissed', 'login_prompt_clicked'), false) then
      continue;
    end if;
    perform public.bump_analytics(today, p_env, event_name, '', '');
    for dim in select value from jsonb_array_elements(case when jsonb_typeof(ev->'dims') = 'array' then ev->'dims' else '[]'::jsonb end) limit 6 loop
      dim_type := dim->>'type';
      dim_value := public.analytics_label(dim->>'value');
      if dim_value is null or not public.analytics_allowed(event_name, dim_type, dim_value) then
        continue;
      end if;
      perform public.bump_analytics(today, p_env, event_name, dim_type, dim_value);
    end loop;
    saved := saved + 1;
  end loop;
  return saved;
end;
$$;

-- The Traffic tab's numbers for the last N days (1 to 90) for one kind of build. Admins only.
create or replace function public.analytics_report(p_days integer default 30, p_env text default 'production') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  window_days integer := greatest(1, least(coalesce(p_days, 30), 90));
  from_day date := (now() at time zone 'utc')::date - (greatest(1, least(coalesce(p_days, 30), 90)) - 1);
begin
  if public.is_admin() is not true then
    raise insufficient_privilege;
  end if;
  if p_env is null or p_env not in ('production', 'preview', 'development') then
    raise exception 'Unknown environment';
  end if;
  return (
    with counts as (
      select day, event, dim_type, dim_value, n from public.analytics_daily
      where env = p_env and day >= from_day
    )
    select jsonb_build_object(
      'updated', now(),
      'days', window_days,
      'env', p_env,
      'totals', coalesce((
        select jsonb_object_agg(t.event, t.total) from (
          select event, sum(n)::bigint as total from counts where dim_type = '' group by event
        ) t), '{}'),
      'daily', coalesce((
        select jsonb_agg(jsonb_build_object('day', d.day, 'event', d.event, 'n', d.total) order by d.day, d.event) from (
          select day, event, sum(n)::bigint as total from counts where dim_type = '' group by day, event
        ) d), '[]'),
      'breakdowns', coalesce((
        select jsonb_agg(jsonb_build_object('event', r.event, 'type', r.dim_type, 'value', r.dim_value, 'n', r.total)
          order by r.event, r.dim_type, r.total desc, r.dim_value) from (
          select g.event, g.dim_type, g.dim_value, g.total,
            row_number() over (partition by g.event, g.dim_type order by g.total desc, g.dim_value) as place
          from (
            select event, dim_type, dim_value, sum(n)::bigint as total from counts where dim_type <> '' group by event, dim_type, dim_value
          ) g
        ) r where r.place <= 20), '[]')
    )
  );
end;
$$;

revoke all on function public.analytics_label(text) from public, anon, authenticated;
revoke all on function public.analytics_allowed(text, text, text) from public, anon, authenticated;
revoke all on function public.bump_analytics(date, text, text, text, text) from public, anon, authenticated;
revoke all on function public.record_events(text, jsonb) from public;
grant execute on function public.record_events(text, jsonb) to anon, authenticated;
revoke all on function public.analytics_report(integer, text) from public, anon;
grant execute on function public.analytics_report(integer, text) to authenticated;

commit;
