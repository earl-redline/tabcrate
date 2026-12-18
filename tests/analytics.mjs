// SQL checks for the traffic counters (supabase/migrations/20261212_analytics.sql). Node 22+.
// Run with PGlite installed as a temporary dev tool:  npm install --no-save @electric-sql/pglite@0.6.3  then  node tests/analytics.mjs
import {PGlite} from "@electric-sql/pglite"
import {readFileSync} from "node:fs"
import assert from "node:assert/strict"

const pg = new PGlite()
await pg.exec(`create role anon; create role authenticated;
create function public.is_admin() returns boolean language sql as $$ select current_setting('test.admin', true) = 'true' $$;`)
const sql = readFileSync("supabase/migrations/20261212_analytics.sql", "utf8")
await pg.exec(sql)
await pg.exec(sql) // runs twice without error
const playPage = readFileSync("supabase/migrations/20261217_play_page.sql", "utf8")
await pg.exec(playPage)
await pg.exec(playPage) // runs twice without error

const record = async (events, env = "production") =>
  Number((await pg.query("select public.record_events($1, $2::jsonb) as n", [env, JSON.stringify(events)])).rows[0].n)
const todayCounts = async () =>
  (await pg.query(`select event, dim_type, dim_value, n from public.analytics_daily
    where env = 'production' and day = (now() at time zone 'utc')::date`)).rows
const parseReport = (row) => (typeof row === "string" ? JSON.parse(row) : row)

try {
  await pg.exec("set role anon")

  // Anonymous visitors can count. Unknown events and events without a name are skipped.
  assert.equal(await record([
    {event: "page_view", dims: [{type: "page", value: "home"}, {type: "host", value: "google.com"}]},
    {event: "dig_pressed", dims: []},
    {event: "not_an_event", dims: []},
    {dims: []},
    {event: null},
  ]), 2)

  // Labels the rules don't allow are dropped; the event itself still counts. Labels are cleaned.
  assert.equal(await record([
    {event: "page_view", dims: [
      {type: "page", value: "Admin"}, {type: "user", value: "x"}, {type: "campaign", value: "Reddit Launch!"}, {type: "host"},
    ]},
    {event: "play_started", dims: [{type: "source", value: "soundcloud"}, {type: "source", value: "youtube"},
      {type: "page", value: "record"}, {type: "page", value: "admin"}]},
    {event: "favorite_toggled", dims: [{type: "variant", value: "bogus"}, {type: "variant", value: "added"}]},
    {event: "page_view", dims: "page"},
  ]), 4)
  assert.equal(await record([
    {event: "preset_used", dims: [{type: "variant", value: "like"}]},
    {event: "login_prompt_clicked", dims: [{type: "variant", value: "signup"}]},
    {event: "login_prompt_clicked", dims: [{type: "variant", value: "other"}]},
  ]), 3)

  await pg.exec("reset role")
  const rows = await todayCounts()
  const find = (event, type = "", value = "") =>
    Number(rows.find((r) => r.event === event && r.dim_type === type && r.dim_value === value)?.n ?? 0)
  assert.equal(find("page_view"), 3)
  assert.equal(find("dig_pressed"), 1)
  assert.equal(find("page_view", "page", "home"), 1)
  assert.equal(find("page_view", "host", "google.com"), 1)
  assert.equal(find("page_view", "campaign", "reddit-launch"), 1)
  assert.equal(find("page_view", "page", "admin"), 0)
  assert.equal(find("play_started", "source", "youtube"), 1)
  assert.equal(find("play_started", "source", "soundcloud"), 0)
  assert.equal(find("play_started", "page", "record"), 1, "plays carry the page they happened on")
  assert.equal(find("play_started", "page", "admin"), 0)
  assert.equal(find("dig_pressed", "page", "home"), 0)
  assert.equal(find("favorite_toggled", "variant", "added"), 1)
  assert.equal(find("favorite_toggled", "variant", "bogus"), 0)
  assert.equal(find("preset_used", "variant", "like"), 1)
  assert.equal(find("login_prompt_clicked", ""), 2)
  assert.equal(find("login_prompt_clicked", "variant", "signup"), 1)
  assert.equal(find("login_prompt_clicked", "variant", "other"), 0)
  assert.ok(!rows.some((r) => r.dim_type === "user"), "label type 'user' must never be stored")
  assert.ok(!rows.some((r) => r.dim_type === "host" && r.dim_value === ""), "an empty host must never be stored")

  // A label type holds at most 200 different labels per event and day (here: hosts for page views).
  await pg.exec("set role anon")
  const batch = (prefix) => Array.from({length: 25}, (_, e) => ({
    event: "page_view",
    dims: Array.from({length: 6}, (_, d) => ({type: "host", value: `${prefix}${e}-${d}.example`})),
  }))
  assert.equal(await record(batch("a")), 25)
  assert.equal(await record(batch("b")), 25)
  assert.equal(await record([{event: "page_view", dims: [{type: "host", value: "google.com"}]}]), 1)
  await pg.exec("reset role")
  const hostLabels = (await pg.query(`select count(*)::int as n from public.analytics_daily
    where env = 'production' and day = (now() at time zone 'utc')::date and event = 'page_view' and dim_type = 'host'`)).rows[0].n
  assert.equal(hostLabels, 200)
  const google = (await todayCounts()).find((r) => r.dim_value === "google.com")
  assert.equal(Number(google.n), 2, "a known label still counts after the cap is reached")

  // Bad environment or bad shape: nothing is written.
  await pg.exec("set role anon")
  assert.equal(await record([{event: "dig_pressed"}], "staging"), 0)
  assert.equal(await record([{event: "dig_pressed"}], null), 0)
  assert.equal(await record("not a list"), 0)
  assert.equal(await record({events: []}), 0)

  // Visitors can't read the table or call the report, the helpers, or the internal writer.
  await assert.rejects(pg.query("select * from public.analytics_daily"), /permission denied/)
  await assert.rejects(pg.query("select public.analytics_report(30, 'production')"), /permission denied/)
  await assert.rejects(pg.query("select public.bump_analytics(current_date, 'production', 'dig_pressed', '', '')"), /permission denied/)
  await assert.rejects(pg.query("select public.analytics_label('x')"), /permission denied/)
  await assert.rejects(pg.query("select public.analytics_allowed('page_view', 'host', 'x')"), /permission denied/)

  // Seed an old day (outside a 30-day window) and a preview count (must stay out of production).
  await pg.exec(`reset role; insert into public.analytics_daily (day, env, event, dim_type, dim_value, n)
    values ((now() at time zone 'utc')::date - 40, 'production', 'page_view', '', '', 999);`)
  await pg.exec("set role anon")
  assert.equal(await record([{event: "page_view", dims: [{type: "page", value: "record"}]}], "preview"), 1)

  // The report: admins only, one build at a time, 30 days by default.
  await pg.exec("set role authenticated")
  await pg.exec("set test.admin = 'false'")
  await assert.rejects(pg.query("select public.analytics_report(30, 'production')"), /insufficient_privilege/)
  await pg.exec("set test.admin = 'true'")
  const report = parseReport((await pg.query("select public.analytics_report(30, 'production') as r")).rows[0].r)
  assert.deepEqual(Object.keys(report).sort(), ["breakdowns", "daily", "days", "env", "totals", "updated"])
  assert.equal(report.env, "production")
  assert.equal(report.days, 30)
  assert.equal(report.totals.page_view, 54, "today's production page views only (not the 40-day-old row, not preview)")
  assert.equal(report.totals.dig_pressed, 1)
  assert.equal(report.totals.play_started, 1)
  assert.ok(report.daily.some((d) => d.event === "page_view" && d.n === 54))
  const hosts = report.breakdowns.filter((b) => b.event === "page_view" && b.type === "host")
  assert.equal(hosts.length, 20, "top 20 labels per event and type")
  assert.equal(hosts[0].value, "google.com", "the most common label comes first")
  assert.equal(hosts[0].n, 2)
  const preview = parseReport((await pg.query("select public.analytics_report(30, 'preview') as r")).rows[0].r)
  assert.equal(preview.totals.page_view, 1)
  const wide = parseReport((await pg.query("select public.analytics_report(90, 'production') as r")).rows[0].r)
  assert.equal(wide.totals.page_view, 54 + 999, "a 90-day window includes the older day")
  assert.equal(parseReport((await pg.query("select public.analytics_report(1000, 'production') as r")).rows[0].r).days, 90)
  assert.equal(parseReport((await pg.query("select public.analytics_report(0, 'production') as r")).rows[0].r).days, 1)
  await assert.rejects(pg.query("select public.analytics_report(30, 'staging')"), /Unknown environment/)

  await pg.exec("reset role")
  console.log("SQL tests passed")
} catch (e) {
  console.log(e.message, e.where ?? "", e.position ?? "")
  process.exitCode = 1
} finally {
  await pg.close()
}
