// SQL checks for which record pages may be indexed (supabase/migrations/20261218_record_indexable.sql). Node 22+.
// Run with PGlite installed as a temporary dev tool:  npm install --no-save @electric-sql/pglite@0.6.3  then  node tests/indexable.mjs
import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

const pg = new PGlite()
await pg.exec(`create role anon; create role authenticated;
create table public.records (
  id bigint primary key, kind text not null, youtube_id text, archive_item text, archive_file text,
  bpm numeric, key_root smallint, samples jsonb, sampled_by jsonb,
  master_rights jsonb not null default '[]', publishing_rights jsonb not null default '[]');
create table public.rights_contacts (discogs_id bigint primary key, emails text[] not null default '{}', websites text[] not null default '{}');
grant select on public.records, public.rights_contacts to anon;
insert into public.rights_contacts values (10, '{a@label.example}', '{}'), (11, '{}', '{}'), (12, '{}', '{https://label.example}');
insert into public.records (id, kind, youtube_id, archive_item, archive_file, bpm, key_root, samples, sampled_by, master_rights, publishing_rights) values
  (1, 'music', 'yt1', null, null, 92, null, null, null, '[{"name":"L","discogs_id":10}]', '[]'),  -- contact email: yes
  (2, 'music', 'yt2', null, null, 92, null, null, null, '[{"name":"L","discogs_id":11}]', '[]'),  -- contact without email/site: no
  (3, 'music', 'yt3', null, null, null, null, null, null, '[{"name":"L","discogs_id":10}]', '[]'), -- no BPM or key: no
  (4, 'music', null, 'item', 'a.mp3', null, 5, null, null, '[]', '[]'),                           -- archive licence + key: yes
  (5, 'talk', null, 'book', 'c.mp3', 80, 2, null, null, '[]', '[]'),                              -- spoken word: no
  (6, 'music', 'yt6', null, null, 100, 1, '[{"id":"x"}]', null, '[]', '[]'),                        -- sample link: yes
  (7, 'music', 'yt7', null, null, 100, 1, '[]', '[]', '[]', '[{"name":"P","discogs_id":12}]'),      -- publisher website: yes
  (8, 'music', null, 'item', null, 90, 1, null, null, '[]', '[]'),                                -- archive item without a file (not playable): no
  (9, 'music', 'yt9', null, null, 90, 1, '{}', null, '[{"name":"X"}]', '[]');                       -- no lead (holder without id): no
`)
const sql = readFileSync("supabase/migrations/20261218_record_indexable.sql", "utf8")
await pg.exec(sql)
await pg.exec(sql) // runs twice without error

await pg.exec("set role anon")
const ids = (await pg.query("select * from public.indexable_record_ids() as id")).rows.map((r) => Number(r.id))
assert.deepEqual(ids, [1, 4, 6, 7], "sitemap ids")
for (const [id, want] of [[1, true], [2, false], [3, false], [4, true], [5, false], [6, true], [7, true], [8, false], [9, false], [999, false]]) {
  const got = (await pg.query("select public.record_indexable($1) as ok", [id])).rows[0].ok
  assert.equal(got, want, `record ${id}`)
}
console.log("SQL tests passed")
