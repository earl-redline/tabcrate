// Quick self-check for the query builder. Run with: npx tsx src/lib/test-query.ts
import { availablePresets, emptyFilters, filterParams, orderParam, presetFor, sanitizeFilters } from "./query";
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

// ---- Artist / label / year range (used by the "More like this" presets) ----
const al = emptyFilters();
al.chips.artist = ['Lee "Scratch" Perry'];
al.chips.label = ["Blue Note, Inc."];
al.yearMin = "1965";
al.yearMax = "1975";
const alp = filterParams("music", al);
check("artist as a quoted list", get(alp, "artist")[0] === 'in.("Lee \\"Scratch\\" Perry")', alp);
check("label with a comma stays one value", get(alp, "label")[0] === 'in.("Blue Note, Inc.")', alp);
check("year range", get(alp, "and")[0] === "(and(year.gte.1965,year.lte.1975))", alp);
const yo = emptyFilters();
yo.yearMin = "1980";
check("year range with only a minimum", get(filterParams("talk", yo), "and")[0] === "(year.gte.1980)", filterParams("talk", yo));
check("artist works in the dialogue section too", get(filterParams("talk", al), "artist").length === 1);
const ys = sanitizeFilters({ yearMin: "1970", yearMax: 1980, chips: { artist: ["X"], label: [7] } });
check("sanitize keeps year and artist/label", ys.yearMin === "1970" && ys.yearMax === "" && ys.chips.artist[0] === "X" && ys.chips.label.length === 0, ys);

// ---- Presets ----
const rec = {
  kind: "music" as const,
  artist: "The Meters",
  label: "Josie",
  genre: "Funk / Soul",
  styles: ["Funk", "Soul"],
  year: 1969,
  key: { root: 9, mode: "min" as const },
  bpm: 100,
};
const like = presetFor(rec, "like")!;
check("like: music section, styles, ±5 years", like.section === "music" && like.filters.chips.style.join() === "Funk,Soul" && like.filters.yearMin === "1964" && like.filters.yearMax === "1974", like);
check("like: compatible keys on the record's key", like.filters.chips.key.join() === "9min" && like.filters.compatibleKeys, like);
check("like: BPM ±6% with half/double time", like.filters.bpmMin === "94" && like.filters.bpmMax === "106" && like.filters.halfDouble, like);
check("like: nothing skipped, genre/artist/label untouched", like.skipped.length === 0 && !like.filters.chips.genre.length && !like.filters.chips.artist.length, like);
const likeQ = get(filterParams(like.section, like.filters), "and")[0];
check("like: query has half and double BPM ranges", likeQ.includes("and(bpm.gte.47,bpm.lte.53)") && likeQ.includes("and(bpm.gte.188,bpm.lte.212)"), likeQ);
check("like: query widens to 4 compatible keys", (likeQ.match(/key_root/g) ?? []).length === 4, likeQ);
const oddBpm = presetFor({ ...rec, bpm: 92.5 }, "like")!;
check("like: BPM rounded outward to one decimal", oddBpm.filters.bpmMin === "86.9" && oddBpm.filters.bpmMax === "98.1", oddBpm.filters);

const gaps = presetFor({ ...rec, styles: [], bpm: null, key: null, year: 0 }, "like")!;
check("like: unknown BPM/key/year left out, genre instead of style", gaps.filters.chips.genre.join() === "Funk / Soul" && gaps.filters.bpmMin === "" && !gaps.filters.halfDouble && !gaps.filters.chips.key.length && !gaps.filters.compatibleKeys && gaps.filters.yearMin === "", gaps);
check("like: skipped parts listed", gaps.skipped.join() === "year,key,BPM", gaps.skipped);
check("like: nothing known = no preset", presetFor({ ...rec, styles: [], genre: "", bpm: null, key: null, year: 0 }, "like") === null);

const byArtist = presetFor(rec, "artist")!;
check("artist preset replaces everything else", byArtist.filters.chips.artist.join() === "The Meters" && !byArtist.filters.chips.style.length && byArtist.filters.bpmMin === "", byArtist);
check("label preset", presetFor(rec, "label")!.filters.chips.label.join() === "Josie");
check("unknown label = no label preset", presetFor({ ...rec, label: "Unknown label" }, "label") === null && !availablePresets({ ...rec, label: "Unknown label" }).includes("label"));

const talkRec = { ...rec, kind: "talk" as const, genre: "Non-Music", styles: ["Speech"], artist: "Martin Luther King Jr.", label: "Motown" };
const speaker = presetFor(talkRec, "artist")!;
check("dialogue: speaker preset stays in Dialogue, no BPM or key", speaker.section === "talk" && speaker.filters.bpmMin === "" && !speaker.filters.chips.key.length && speaker.filters.chips.artist.join() === "Martin Luther King Jr.", speaker);
check("dialogue: no 'more like this' (no BPM/key)", presetFor(talkRec, "like") === null && availablePresets(talkRec).join() === "artist,label");
check("dialogue: label preset in Dialogue", presetFor(talkRec, "label")!.section === "talk");

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
