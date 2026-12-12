-- Catalogue growth for the admin Catalogue tab (Dec 12, 2026). Apply once in the Supabase SQL editor, as the owner.
-- Safe to run again. Reads records.created_at (the day each record was added) and returns the running total,
-- starting from 0 the day before the first record. Nothing is changed or backfilled; this only reads.
begin;

create index if not exists records_created_idx on public.records (created_at);

create or replace function public.catalogue_growth() returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  first_day date;
begin
  if public.is_admin() is not true then
    raise insufficient_privilege;
  end if;
  select min((created_at at time zone 'utc')::date) into first_day from public.records;
  if first_day is null then
    return jsonb_build_object('updated', now(), 'first_day', null, 'days', '[]'::jsonb);
  end if;
  return (
    with bounds as (
      select (first_day - 1) as start_day, (now() at time zone 'utc')::date as end_day
    ), counts as (
      select (created_at at time zone 'utc')::date as day, count(*)::bigint as added
      from public.records group by 1
    ), filled as (
      select gs::date as day, coalesce(c.added, 0) as added
      from bounds b
      cross join lateral generate_series(b.start_day, b.end_day, interval '1 day') gs
      left join counts c on c.day = gs::date
    )
    select jsonb_build_object(
      'updated', now(),
      'first_day', first_day,
      'days', coalesce((
        select jsonb_agg(jsonb_build_object('day', r.day, 'added', r.added, 'total', r.running) order by r.day)
        from (select day, added, sum(added) over (order by day)::bigint as running from filled) r
      ), '[]'::jsonb)
    )
  );
end;
$$;

revoke all on function public.catalogue_growth() from public, anon;
grant execute on function public.catalogue_growth() to authenticated;

commit;
