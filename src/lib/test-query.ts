// Quick self-check for the query builder. Run with: npx tsx src/lib/test-query.ts
import { emptyFilters, filterParams, orderParam, sanitizeFilters } from "./query";
import { camelotLabel } from "./music";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};
const qs = (p: [string, string][]) => new URLSearchParams(p).toString();
const get = (p: [string, string][], k: string) => p.filter(([a]) => a === k).map(([, b]) => b);

const f = emptyFilters();
check("music section filters by kind", get(filterParams("music", f), "kind")[0] === "eq.music");
check("wildcard shows everything by default", get(filterParams("wild", f), "kind").length === 0);
check("dialogue section filters by kind", get(filterParams("talk", f), "kind")[0] === "eq.talk");

const g = emptyFilters();
g.chips.genre = ["Funk / Soul", "Folk, World, & Country"];
check("genres quoted inside an array overlap", get(filterParams("music", g), "genres")[0] === 'ov.{"Funk / Soul","Folk, World, & Country"}', filterParams("music", g));

const r = emptyFilters();
r.chips.region = ["UK & Ireland", "US"];
r.chips.era = ["1970", "1980"];
const rp = filterParams("music", r);
check("regions as a quoted list", get(rp, "region")[0] === 'in.("UK & Ireland","US")', rp);
check("eras as year ranges", get(rp, "and")[0] === "(or(and(year.gte.1970,year.lte.1979),and(year.gte.1980,year.lte.1989)))", rp);
check("survives URL encoding", new URLSearchParams(qs(rp)).get("region") === 'in.("UK & Ireland","US")');

const k = emptyFilters();
k.chips.key = ["9min"];
k.compatibleKeys = true;
k.bpmMin = "140";
k.bpmMax = "160";
k.halfDouble = true;
const kp = get(filterParams("music", k), "and")[0];
check("compatible keys widen A minor", (kp.match(/key_root/g) ?? []).length === 4, kp);
check("half/double time adds BPM ranges", kp.includes("and(bpm.gte.70,bpm.lte.80)") && kp.includes("and(bpm.gte.280,bpm.lte.320)"), kp);

const m = emptyFilters();
m.chips.mode = ["min", "evil"];
check("major/minor only accepts maj/min", get(filterParams("music", m), "key_mode")[0] === "in.(min)");

const w = emptyFilters();
w.chips.theme = ["Political"];
w.chips.type = ["talk"];
const wp = filterParams("wild", w);
check("wildcard themes + type", get(wp, "themes")[0] === 'ov.{"Political"}' && get(wp, "kind")[0] === "eq.talk", wp);

const t = emptyFilters();
t.chips.talk = ["Spoken Word"];
t.chips.genre = ["Jazz"]; // music-only filter must be ignored in dialogue
const tp = filterParams("talk", t);
check("dialogue types use styles; music filters ignored", get(tp, "styles")[0] === 'ov.{"Spoken Word"}' && get(tp, "genres").length === 0, tp);

const h = emptyFilters();
h.hideUnknown = true;
const hp = filterParams("music", h);
check("hide unknown requires BPM and key", get(hp, "bpm")[0] === "not.is.null" && get(hp, "key_root")[0] === "not.is.null", hp);

check("orders", orderParam("new").startsWith("year.desc") && orderParam("random").startsWith("dig_order"));
const s = sanitizeFilters({ chips: { genre: ["Jazz", 5, null], hacker: ["x"] }, bpmMin: "90", halfDouble: "yes" });
check("sanitize drops bad input", s.chips.genre.length === 1 && s.bpmMin === "90" && s.halfDouble === false && !("hacker" in s.chips));
check("Camelot: C major = 8B, A minor = 8A", camelotLabel({ root: 0, mode: "maj" }) === "8B" && camelotLabel({ root: 9, mode: "min" }) === "8A");

const x = emptyFilters();
x.chips.genre = ["Jazz"];
x.exclude.style = ["Smooth Jazz"];
x.exclude.era = ["1990"];
x.exclude.region = ["Europe"];
const xp = filterParams("music", x);
check("exclude: style left out, include kept", get(xp, "styles")[0] === 'not.ov.{"Smooth Jazz"}' && get(xp, "genres")[0] === 'ov.{"Jazz"}', xp);
check("exclude: era and region keep unknowns", get(xp, "and")[0].includes("or(year.is.null,year.lt.1990,year.gt.1999)") && get(xp, "and")[0].includes('or(region.is.null,region.not.in.("Europe"))'), xp);
const xs = sanitizeFilters({ exclude: { genre: ["Rock", 3], bogus: ["x"] } });
check("sanitize keeps exclusions", xs.exclude.genre.length === 1 && !("bogus" in xs.exclude));

const sq = emptyFilters();
sq.search = 'Bob  James, "nautilus"*';
const sqp = filterParams("music", sq);
check("search: every word in artist/title/album", get(sqp, "and")[0] === '(or(artist.ilike."*Bob*",title.ilike."*Bob*",release_title.ilike."*Bob*"),or(artist.ilike."*James*",title.ilike."*James*",release_title.ilike."*James*"),or(artist.ilike."*nautilus*",title.ilike."*nautilus*",release_title.ilike."*nautilus*"))', sqp);
check("search: one letter is ignored", filterParams("music", { ...emptyFilters(), search: "a" }).length === 1);
check("sanitize keeps search", sanitizeFilters({ search: "dilla" }).search === "dilla");

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
