// SQL checks for the catalogue growth report (supabase/migrations/20261212_catalogue_growth.sql). Node 22+.
// Run with PGlite installed as a temporary dev tool:  npm install --no-save @electric-sql/pglite@0.6.3  then  node tests/growth.mjs
import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

const pg = new PGlite()
await pg.exec(`create role anon; create role authenticated;
create function public.is_admin() returns boolean language sql as $$ select current_setting('test.admin', true) = 'true' $$;
create table records(id bigint primary key, kind text, created_at timestamptz);
grant select on records to anon, authenticated;
insert into records values
  (1, 'music', '2026-11-27T01:00:00Z'), (2, 'music', '2026-11-27T23:30:00Z'), (3, 'talk', '2026-11-27T12:00:00Z'),
  (4, 'music', '2026-11-29T00:30:00Z'),
  (5, 'music', ((now() at time zone 'utc')::date::text || 'T00:00:01Z')::timestamptz);`)
const sql = readFileSync("supabase/migrations/20261212_catalogue_growth.sql", "utf8")
await pg.exec(sql)
await pg.exec(sql) // runs twice without error

const growth = async () =>
  (await pg.query("select public.catalogue_growth() as g")).rows[0].g

try {
  const today = (await pg.query("select (now() at time zone 'utc')::date::text as d")).rows[0].d
  assert.ok((await pg.query("select 1 from pg_indexes where indexname = 'records_created_idx'")).rows.length === 1, "created_at index exists")

  // Visitors and signed-in non-admins can't call it.
  await pg.exec("set role anon")
  await assert.rejects(growth(), /permission denied/)
  await pg.exec("set role authenticated; set test.admin = 'false'")
  await assert.rejects(growth(), /insufficient_privilege/)

  await pg.exec("set test.admin = 'true'")
  const g = typeof (await growth()) === "string" ? JSON.parse(await growth()) : await growth()
  assert.equal(g.first_day, "2026-11-27")
  assert.ok(Array.isArray(g.days))
  assert.deepEqual(g.days[0], {day: "2026-11-26", added: 0, total: 0}, "starts at zero the day before the first record")
  const byDay = Object.fromEntries(g.days.map((d) => [d.day, d]))
  assert.deepEqual(byDay["2026-11-27"], {day: "2026-11-27", added: 3, total: 3})
  assert.deepEqual(byDay["2026-11-28"], {day: "2026-11-28", added: 0, total: 3}, "gap days are filled and hold the total")
  assert.deepEqual(byDay["2026-11-29"], {day: "2026-11-29", added: 1, total: 4})
  assert.equal(g.days[g.days.length - 1].day, today)
  assert.equal(g.days[g.days.length - 1].total, 5)

  // Empty catalogue: no error, no points.
  await pg.exec("reset role; delete from records; set role authenticated")
  const empty = typeof (await growth()) === "string" ? JSON.parse(await growth()) : await growth()
  assert.equal(empty.first_day, null)
  assert.deepEqual(empty.days, [])

  await pg.exec("reset role")
  console.log("SQL tests passed")
} catch (e) {
  console.log(e.message, e.where ?? "", e.position ?? "")
  process.exitCode = 1
} finally {
  await pg.close()
}
