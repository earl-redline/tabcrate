// Quick self-check for the digging logic. Run with: npx tsx src/lib/test-filtering.ts
import { DEMO_RECORDS } from "@/data/demo-records";
import { emptyFilters, matches, buildQueue, ordered, shuffledIds } from "./filtering";
import { camelotLabel } from "./music";

let failures = 0;
const check = (name: string, ok: boolean) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) failures++;
};
const count = (section: "music" | "wild" | "talk", edit: (f: ReturnType<typeof emptyFilters>) => void) => {
  const f = emptyFilters();
  edit(f);
  return DEMO_RECORDS.filter((r) => matches(r, section, f)).length;
};

const music = DEMO_RECORDS.filter((r) => r.kind === "music").length;
const talk = DEMO_RECORDS.filter((r) => r.kind === "talk").length;
check("music section shows only music", count("music", () => {}) === music);
check("dialogue section shows only voices", count("talk", () => {}) === talk);
check("wildcard shows everything", count("wild", () => {}) === DEMO_RECORDS.length);
check("Political theme spans music and dialogue", (() => {
  const f = emptyFilters();
  f.chips.theme = ["Political"];
  const hits = DEMO_RECORDS.filter((r) => matches(r, "wild", f));
  return hits.some((r) => r.kind === "music") && hits.some((r) => r.kind === "talk");
})());
check("filters stack: Jazz + minor is narrower than Jazz", count("music", (f) => { f.chips.genre = ["Jazz"]; f.chips.mode = ["min"]; }) < count("music", (f) => { f.chips.genre = ["Jazz"]; }));
check("BPM range 90-100", count("music", (f) => { f.bpmMin = "90"; f.bpmMax = "100"; }) > 0);
check("half/double time widens 140-160", count("music", (f) => { f.bpmMin = "140"; f.bpmMax = "160"; f.halfDouble = true; }) > count("music", (f) => { f.bpmMin = "140"; f.bpmMax = "160"; }));
check("compatible keys widen Am", count("music", (f) => { f.chips.key = ["9min"]; f.compatibleKeys = true; }) > count("music", (f) => { f.chips.key = ["9min"]; }));
check("Camelot: C major = 8B, A minor = 8A", camelotLabel({ root: 0, mode: "maj" }) === "8B" && camelotLabel({ root: 9, mode: "min" }) === "8A");
const all = ordered(DEMO_RECORDS.filter((r) => r.kind === "music"), "new", shuffledIds(DEMO_RECORDS));
check("Newest sorts descending", all[0].year >= all[all.length - 1].year);
const q = buildQueue(all, all[0].id, []);
check("queue caps at 32 and skips current", q.items.length === Math.min(32, all.length - 1) && !q.items.some((r) => r.id === all[0].id));

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
