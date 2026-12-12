// Quick self-check for shareable dig links. Run with: npx tsx src/lib/test-url.ts
import { emptyFilters } from "./query";
import { defaultDigState, digStateToParams, digStateToQuery, paramsToDigState, type DigState } from "./urlState";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};
const same = (a: DigState, b: DigState) => JSON.stringify(a) === JSON.stringify(b);

// A plain visit stays "/".
check("default state = empty query", digStateToQuery(defaultDigState()) === "", digStateToQuery(defaultDigState()));
check("empty query reads back as defaults", same(paramsToDigState(new URLSearchParams()), defaultDigState()));

// Everything round-trips, with plain names. (The shuffle seed is only written for shuffle order;
// it has its own checks below.)
const rich: DigState = { section: "wild", sort: "bpm", seed: 0.5, filters: emptyFilters() };
rich.filters.chips.genre = ["Funk / Soul", "Jazz"];
rich.filters.chips.style = ["Funk"];
rich.filters.chips.theme = ["Political", "Space"];
rich.filters.chips.era = ["1970"];
rich.filters.chips.region = ["UK & Ireland"];
rich.filters.chips.artist = ['Lee "Scratch" Perry'];
rich.filters.chips.label = ["Blue Note, Inc."];
rich.filters.exclude.genre = ["Rock"];
rich.filters.exclude.era = ["1990"];
rich.filters.exclude.region = ["Europe"];
rich.filters.bpmMin = "90";
rich.filters.bpmMax = "140";
rich.filters.yearMin = "1960";
rich.filters.yearMax = "1980";
rich.filters.halfDouble = true;
rich.filters.compatibleKeys = true;
rich.filters.hideUnknown = true;
const richQuery = digStateToQuery(rich);
check("rich state round-trips", same(paramsToDigState(new URLSearchParams(richQuery)), rich), richQuery);
check("plain names in the URL", richQuery.includes("genre=Funk+%2F+Soul") && richQuery.includes("not-era=1990") && richQuery.includes("bpm-from=90") && richQuery.includes("half-double=1"), richQuery);
check("repeated values kept", new URLSearchParams(richQuery).getAll("genre").length === 2, new URLSearchParams(richQuery).getAll("genre"));

// The shuffle seed reproduces a shared dig, but only when there's something else to share.
const shuffled: DigState = { ...defaultDigState(), filters: emptyFilters(), seed: 0.1234 };
shuffled.filters.chips.genre = ["House"];
check("seed written with filters", digStateToQuery(shuffled).includes("seed=0.1234"), digStateToQuery(shuffled));
check("seed read back", paramsToDigState(new URLSearchParams(digStateToQuery(shuffled))).seed === 0.1234);
check("no seed for a plain visit", !digStateToQuery({ ...shuffled, filters: emptyFilters() }).includes("seed"));
check("no seed for a fixed order", !digStateToQuery({ ...shuffled, sort: "new" }).includes("seed"));

// Junk is ignored or falls back, never invented.
const junk = paramsToDigState(new URLSearchParams("section=mixtape&sort=fast&genre=House&hacker=1&bpm-from=abc&half-double=yes"));
check("bad section/sort fall back", junk.section === "music" && junk.sort === "random", junk);
check("unknown params dropped", junk.filters.chips.genre.join() === "House" && junk.filters.bpmMin === "" && junk.filters.halfDouble === false, junk.filters);
check("seed clamped to 0-1", paramsToDigState(new URLSearchParams("seed=9&genre=House")).seed === 1);
check("missing seed uses the fallback", paramsToDigState(new URLSearchParams("genre=House"), 0.7).seed === 0.7);

// Single values and flags.
const one = paramsToDigState(new URLSearchParams("section=talk&sort=artist&mode=min&key=9min&talk=Speech&not-style=Poetry&year-from=1975&compatible-keys=1"));
check("single values read back", one.section === "talk" && one.sort === "artist" && one.filters.chips.mode.join() === "min" && one.filters.chips.key.join() === "9min" && one.filters.chips.talk.join() === "Speech", one);
check("exclusion reads back", one.filters.exclude.style.join() === "Poetry");
check("year range and flag", one.filters.yearMin === "1975" && one.filters.compatibleKeys, one.filters);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
