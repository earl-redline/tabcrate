import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const pg=new PGlite()
await pg.exec(`create role anon;create role authenticated;create role service_role;create schema auth;
create function auth.uid() returns uuid language sql as $$select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid$$;
create function public.is_admin() returns boolean language sql as $$ select current_setting('test.admin',true)='true' $$;
create table records(id bigint primary key,kind text,title text,artist text,release_title text,year int,discogs_release_id bigint,musicbrainz_recording_id uuid,youtube_id text,archive_id text,bpm numeric,bpm_source text,key_root smallint,key_mode text,key_source text);
insert into records(id,kind,artist,title) values(1,'music','Test','Song'),(2,'talk','Other','Other');`)
const sql=readFileSync('supabase/migrations/20261213_research.sql','utf8')
try{
await pg.exec(sql);await pg.exec(sql)
const rpc=async(fn,op,p={})=>(await pg.query('select research_'+fn+'($1,$2::jsonb) as x',[op,JSON.stringify(p)])).rows[0].x
const admin=(op,p)=>rpc('admin',op,p),work=(op,p)=>rpc('worker',op,p)
await pg.exec('set role anon')
await assert.rejects(admin('view'),/permission denied/)
await pg.exec('set role authenticated')
await assert.rejects(admin('view'),/permission denied|insufficient_privilege/)
await assert.rejects(work('scan'),/permission denied/)
await assert.rejects(pg.exec('select * from research_cache'),/permission denied/)
await pg.exec("set test.admin='true'")
await admin('settings',{paused:false,daily:100,retries:3,delay_days:7})
await pg.exec('set role service_role')
await work('scan');await work('scan')
const token='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
assert.equal((await work('claim',{token})).fields.length,2)
assert.equal(await work('reserve',{token,digest:'abc',ceiling:1}),true)
assert.equal(await work('reserve',{token,digest:'def',ceiling:1}),null)
await work('cache',{token,digest:'abc',hits:[]})
assert.deepEqual(await work('reserve',{token,digest:'abc',ceiling:1}),[])
await work('finish',{token,results:{bpm:{status:'high',value:'95.0'},key:{status:'uncertain',value:'2:min'}}})
await pg.exec('set role authenticated')
const candidates=(await admin('view')).reviews
assert.equal(candidates.length,2)
for(const c of candidates) await admin('approve',{id:c.id})
await pg.exec("reset role;update records set bpm=120,bpm_source='user' where id=1;set role authenticated")
for(const c of candidates) if(c.field==='key') await admin('undo',{id:c.id});else await assert.rejects(admin('undo',{id:c.id}),/already changed|newer correction/)
await pg.exec('reset role')
assert.deepEqual((await pg.query('select bpm::int,key_root from records where id=1')).rows,[{bpm:120,key_root:null}])
// Exercise both missing fields, deterministic queue lanes, retries and leases.
await pg.exec(`insert into records(id,kind,title,artist) select i,'music','Song','A' from generate_series(10,29) i;
update research_tasks set lane=case when record_id<15 then 'retry' when record_id<22 then 'new' else 'existing' end where record_id>=10;
update research_runs set day=current_date-1; set role authenticated`)
const settings={daily:10,retries:1,delay_days:1}
await admin('settings',{...settings,paused:true})
assert.equal(await workAsService(),null)
async function workAsService(){
 await pg.exec('set role service_role')
 const out=await work('claim',{token:crypto.randomUUID()})
 await pg.exec('set role authenticated')
 return out
}
await admin('settings',{...settings,paused:false})
await pg.exec('set role service_role')
for(let i=0;i<10;i++){
 const token=crypto.randomUUID()
 const job=await work('claim',{token})
 assert.equal(job.fields.length,2)
 assert.equal((await work('claim',{token})).record.id,job.record.id)
 assert.deepEqual(await work('reuse',{token}),{})
 if(i===0){
  await pg.exec("reset role;update research_tasks set expires=now()-interval '1 hour' where state='running';set role service_role")
  assert.equal(await work('reserve',{token,digest:'x',ceiling:9}),null)
 }
 if(i===1) await pg.exec('reset role; update records set bpm=121 where id='+job.record.id+';set role service_role')
 await work('finish',{token,results:{bpm:{status:'unresolved'},key:{status:'unresolved'}}})
}
assert.equal(await work('claim',{token:crypto.randomUUID()}),null)
await pg.exec('reset role')
assert.deepEqual((await pg.query("select lane,count(*)::int n from research_runs where day=(now() at time zone 'UTC')::date group by lane order by lane")).rows,
 [{lane:'existing',n:6},{lane:'new',n:3},{lane:'retry',n:1}])
assert.equal((await pg.query("select count(*)::int n from research_tasks where lane='retry' and tries=1 and due>now()")).rows[0].n,17)
console.log('SQL tests passed')
}catch(e){console.log(e.message,e.where,e.position);process.exitCode=1}
await pg.close()
