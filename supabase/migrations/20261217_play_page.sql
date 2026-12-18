-- Plays carry the page they happened on (Dec 17, 2026). Apply once in the Supabase SQL editor, AFTER
-- 20261212_analytics.sql. Safe to run again. It only widens one rule: play_started may now carry page = home | record
-- (as well as source = youtube | archive). No table change, no data change. Until it's applied, play_started still
-- counts but its page label is dropped. Keep in step with EVENT_RULES in src/lib/analytics.ts.
create or replace function public.analytics_allowed(p_event text, p_type text, p_value text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(case
    when p_type = 'page' then p_event in ('page_view', 'play_started') and p_value in ('home', 'record')
    when p_type = 'source' then p_event = 'play_started' and p_value in ('youtube', 'archive')
    when p_type = 'variant' then (p_event = 'favorite_toggled' and p_value in ('added', 'removed'))
      or (p_event = 'preset_used' and p_value in ('artist', 'label', 'like'))
      or (p_event = 'login_prompt_clicked' and p_value in ('login', 'signup'))
    when p_type in ('host', 'utm_source', 'campaign') then p_event = 'page_view'
    else false
  end, false)
$$;
revoke all on function public.analytics_allowed(text, text, text) from public, anon, authenticated;
