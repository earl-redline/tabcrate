begin;
create table if not exists public.research_settings (
 singleton boolean primary key default true check(singleton), paused boolean not null default true,
 daily int not null default 100 check(daily between 1 and 500),
 retries int not null default 3 check(retries between 0 and 8),
 delay_days int not null default 7 check(delay_days between 1 and 90));
insert into public.research_settings default values on conflict do nothing;

create table if not exists public.research_tasks (
 record_id bigint references public.records on delete cascade, field text check(field in ('bpm','key')),
 primary key(record_id,field), lane text not null default 'new',
 state text not null default 'queued', due timestamptz default now(), tries int default 0,
 token uuid, expires timestamptz, identity_data jsonb);
create index if not exists research_token on public.research_tasks(token) where token is not null;
create index if not exists research_due on public.research_tasks(state,lane,due);
create table if not exists public.research_candidates (
 id bigint generated always as identity primary key, record_id bigint references public.records on delete cascade,
 field text not null, identity_data jsonb not null, result jsonb not null, state text not null default 'pending',
 created timestamptz default now(), actor uuid, decided timestamptz, undone_at timestamptz, undone_by uuid);
create index if not exists research_candidate_record on public.research_candidates(record_id,field);
create index if not exists research_review on public.research_candidates(state,id);
create table if not exists public.research_runs (
 token uuid primary key, day date default (now() at time zone 'UTC')::date,
 record_id bigint, lane text, searches int default 0, outcome text default 'started', found boolean default false, unique(day,record_id));
create table if not exists public.research_cache (digest text primary key, hits jsonb, expires timestamptz);
do $$
declare t text;
begin
 foreach t in array array['research_settings','research_tasks','research_candidates','research_runs','research_cache'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

create or replace function public.research_identity(r public.records) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'artist',r.artist,'title',r.title,'release_title',r.release_title,
 'year',r.year,'musicbrainz_recording_id',r.musicbrainz_recording_id,'discogs_release_id',r.discogs_release_id,
 'youtube_id',r.youtube_id,'archive_id',r.archive_id)
$$;

create or replace function public.research_enqueue() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare f text; changed boolean := false;
begin
 if tg_op='UPDATE' then
  changed := research_identity(new) is distinct from research_identity(old) or old.kind<>new.kind;
 end if;
 foreach f in array array['bpm','key'] loop
  if tg_op='UPDATE' and (changed or new.kind<>'music' or
    (f='bpm' and (new.bpm,new.bpm_source) is distinct from (old.bpm,old.bpm_source)) or
    (f='key' and (new.key_root,new.key_mode,new.key_source) is distinct from (old.key_root,old.key_mode,old.key_source))) then
   update research_candidates set state='superseded' where record_id=new.id and field=f and state='approved';
  end if;
  if changed or new.kind<>'music' or (case f when 'bpm' then new.bpm else new.key_root end) is not null then
   delete from research_tasks where record_id=new.id and field=f;
   update research_candidates set state='stale' where record_id=new.id and field=f and state='pending';
  end if;
  if new.kind='music' and (case f when 'bpm' then new.bpm else new.key_root end) is null then
   insert into research_tasks(record_id,field) values(new.id,f) on conflict do nothing;
  end if;
 end loop;
 return new;
end $$;
drop trigger if exists research_changes on public.records;
create trigger research_changes after insert or update of artist,title,release_title,year,kind,bpm,bpm_source,key_source,key_root,
 key_mode,musicbrainz_recording_id,discogs_release_id,youtube_id,archive_id on public.records
 for each row execute function public.research_enqueue();

create or replace function public.research_worker(op text,p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare
 cfg research_settings; tok uuid := (p->>'token')::uuid; today date := (now() at time zone 'UTC')::date;
 task research_tasks; n int; wanted text; obj jsonb; ans jsonb; hits_found jsonb; fields jsonb;
begin
 select * into cfg from research_settings for update;
 if op='scan' then
  delete from research_cache where expires<=now();
  insert into research_tasks(record_id,field,lane)
   select r.id,f,'existing' from records r cross join (values('bpm'),('key')) x(f)
   where r.kind='music' and (case f when 'bpm' then r.bpm else r.key_root end) is null
   on conflict do nothing;
  return 'true';
 elsif op='claim' then
  if cfg.paused or (select coalesce(sum(searches),0) from research_runs where day=today)>=(p->>'ceiling')::int
  then return null; end if;
  if exists(select 1 from research_runs where token=tok) then
   return (select jsonb_build_object('record',max(identity_data::text)::jsonb,'fields',jsonb_agg(field))
    from research_tasks where token=tok and state='running' and expires>now() having count(*)>0);
  end if;
  update research_tasks set state='queued',token=null where state='running' and expires<=now();
  select count(*) into n from research_runs where day=today;
  if n>=cfg.daily then return null; end if;
  wanted := (array['existing','new','existing','retry','existing','new','existing','new','existing','existing'])[1+n%10];
  select t.* into task from research_tasks t
   where t.state='queued' and t.due<=now()
    and not exists(select 1 from research_runs u where u.day=today and u.record_id=t.record_id)
    and not exists(select 1 from research_tasks z where z.record_id=t.record_id and z.state='running')
   order by (t.lane=wanted) desc,t.due,t.record_id limit 1 for update skip locked;
  if not found then return null; end if;
  select research_identity(r) into obj from records r where r.id=task.record_id and r.kind='music';
  if obj is null then return null; end if;
  insert into research_runs(token,record_id,lane) values(tok,task.record_id,task.lane);
  update research_tasks set state='running',token=tok,expires=now()+interval '10 minutes',identity_data=obj
   where record_id=task.record_id and state='queued' and due<=now();
 elsif op='reuse' then
  -- A reviewed value can supply evidence for another copy of the same recording.
  -- Only the review screen can apply it. Never propagate a superseded decision.
  return coalesce((select jsonb_object_agg(field,result) from (
   select distinct on (t.field) t.field,c.result
   from research_tasks t join research_candidates c on c.field=t.field
    and c.record_id<>t.record_id and c.state='approved'
    and c.identity_data->>'musicbrainz_recording_id'=t.identity_data->>'musicbrainz_recording_id'
    and c.identity_data->>'artist'=t.identity_data->>'artist'
    and c.identity_data->>'title'=t.identity_data->>'title'
   where t.token=tok and t.expires>now() order by t.field,c.decided desc
  ) existing),'{}'::jsonb);
 elsif op in ('reserve','cache') then
  if cfg.paused or not exists(select 1 from research_tasks where token=tok and expires>now() and state='running')
    then return null; end if;
  if op='cache' then
   insert into research_cache values(p->>'digest',p->'hits',now()+interval '24 hours')
    on conflict(digest) do update set hits=excluded.hits,expires=excluded.expires;
   return 'true';
  end if;
  select hits into hits_found from research_cache where digest=p->>'digest' and expires>now();
  if found then return hits_found; end if;
  if (select coalesce(sum(searches),0) from research_runs where day=today)>=(p->>'ceiling')::int then return null; end if;
  update research_runs set searches=searches+1 where token=tok and day=today;
  if not found then return null; end if;
  return 'true';
 elsif op in ('finish','error','defer') then
  for task in select * from research_tasks where token=tok and expires>now() and state='running' for update loop
   ans:=p->'results'->task.field;
   if op='defer' then
    update research_tasks set state='queued',token=null where record_id=task.record_id and field=task.field;
   elsif op='finish' and ans->>'status' in ('high','uncertain','conflicting') then
    insert into research_candidates(record_id,field,identity_data,result)
     values(task.record_id,task.field,task.identity_data,ans);
    update research_tasks set state='review',token=null where record_id=task.record_id and field=task.field;
   else
    update research_tasks set state=case when tries>=cfg.retries then 'exhausted' else 'queued' end,
      lane='retry',due=now()+make_interval(days=>least(365,cfg.delay_days*(1<<tries))),
      tries=tries+1,token=null where record_id=task.record_id and field=task.field;
   end if;
  end loop;
  update research_runs set outcome=op,found=exists(
    select 1 from jsonb_each(p->'results') where value->>'status' in ('high','uncertain')) where token=tok and outcome='started';
  return 'true';
 else raise exception 'unknown worker operation';
 end if;
 select jsonb_agg(field),max(identity_data::text)::jsonb into fields,obj from research_tasks where token=tok;
 if fields is null then return null; end if;
 return jsonb_build_object('record',obj,'fields',fields);
end $$;

create or replace function public.research_admin(op text default 'view',p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog,public,pg_temp as $$
declare c research_candidates; r records; rid bigint; val text; tag text; section text;
begin
 if public.is_admin() is not true then raise insufficient_privilege; end if;
 if op='settings' then
  update research_settings set paused=(p->>'paused')::boolean,daily=(p->>'daily')::int,
   retries=(p->>'retries')::int,delay_days=(p->>'delay_days')::int;
 elsif op='retry' then
  rid:=(p->>'record')::bigint;
  perform 1 from records where id=rid and kind='music' for update;
  if not found then raise exception 'music required'; end if;
  update research_tasks set state='queued',due=now(),lane='retry',tries=0
   where record_id=rid and state in ('queued','exhausted','rejected');
  if not found then raise exception 'no eligible gaps'; end if;
 elsif op in ('approve','reject','undo') then
  select record_id into rid from research_candidates where id=(p->>'id')::bigint;
  select * into strict r from records where id=rid and kind='music' for update;
  select * into strict c from research_candidates where id=(p->>'id')::bigint for update;
  if c.identity_data<>research_identity(r) then raise exception 'record changed'; end if;
  val:=c.result->>'value'; tag:='research';
  if op='undo' then
   if c.state<>'approved' then raise exception 'already changed'; end if;
   if c.field='bpm' then
    update records set bpm=null,bpm_source=null where id=rid and bpm_source=tag and bpm=val::numeric;
   else
    update records set key_root=null,key_mode=null,key_source=null where id=rid and key_source=tag
     and key_root::text||':'||key_mode=val;
   end if;
   if not found then raise exception 'newer correction'; end if;
   update research_candidates set state='undone',undone_at=now(),undone_by=auth.uid() where id=c.id;
   update research_tasks set state='rejected' where record_id=rid and field=c.field;
  else
   if c.state<>'pending' then raise exception 'already reviewed'; end if;
   update research_candidates set state=case when op='approve' then 'applying' else 'rejected' end,
    decided=now(),actor=auth.uid() where id=c.id;
   if op='reject' then
    update research_tasks set state='rejected' where record_id=rid and field=c.field;
   else
    if val is null or c.result->>'status' not in ('high','uncertain') then raise exception 'unresolved'; end if;
    if c.field='bpm' then
     update records set bpm=val::numeric,bpm_source=tag where id=rid and bpm is null;
    else
     update records set key_root=split_part(val,':',1)::smallint,key_mode=split_part(val,':',2),
      key_source=tag where id=rid and key_root is null and key_mode is null;
    end if;
    if not found then raise exception 'field filled'; end if;
    update research_candidates set state='approved' where id=c.id;
   end if;
  end if;
 elsif op<>'view' then raise exception 'unknown operation'; end if;
 section:=coalesce(p->>'section','pending');
 return jsonb_build_object(
 'sources',(select jsonb_object_agg(publisher,n) from (
  select proof->>'publisher' publisher,count(distinct id) n from research_candidates
  cross join lateral jsonb_array_elements(result->'evidence') proof
  where proof->>'publisher' is not null group by 1 order by 2 desc limit 20) stats),
 'settings',(select to_jsonb(s) from research_settings s),
 'queue',(select jsonb_object_agg(state,n) from (select state,count(*) n from research_tasks group by state) q),
 'history',(select jsonb_agg(d) from (select day,count(*) tracks,sum(searches) searches,
 count(*) filter(where outcome='error') errors,count(*) filter(where research_runs.found) found from research_runs group by day order by day desc limit 14) d),
 'counts',(select jsonb_object_agg(label,n) from (select field||' '||(result->>'status') label,count(*) n
 from research_candidates where state='pending' group by 1) x),
 'reviews',(select jsonb_agg(v) from (select id,record_id,field,identity_data,result,created from research_candidates
 where state=section and id>coalesce((p->>'after')::bigint,0) order by id limit 20) v));
end $$;
revoke all on function public.research_identity(public.records), public.research_enqueue(),
 public.research_worker(text,jsonb), public.research_admin(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.research_worker(text,jsonb) to service_role;
grant execute on function public.research_admin(text,jsonb) to authenticated;
commit;
