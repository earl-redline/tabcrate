// Checks for the crate pages (src/config/crates.ts). Run with: npx tsx src/lib/test-crates.ts
import { BPM_BANDS, STYLE_CRATES, allCrates, crateBySlug, cratesForRecord, relatedCrates } from "../config/crates";
import { filterParams } from "./query";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};

const all = allCrates();
check("24 keys + BPM bands + styles", all.length === 24 + BPM_BANDS.length + STYLE_CRATES.length, all.length);
check("slugs are unique", new Set(all.map((c) => c.slug)).size === all.length);
check("slugs are url-safe", all.every((c) => /^[a-z0-9-]+$/.test(c.slug)), all.map((c) => c.slug).filter((s) => !/^[a-z0-9-]+$/.test(s)));
check("key slugs read well", !!crateBySlug("a-minor") && !!crateBySlug("e-flat-major") && !!crateBySlug("c-sharp-minor") && !!crateBySlug("b-flat-minor"), all.filter((c) => c.kind === "key").map((c) => c.slug));
check("A minor crate = exact key 9min", crateBySlug("a-minor")?.filters.chips.key.join() === "9min" && !crateBySlug("a-minor")?.filters.compatibleKeys);
check("keys in Camelot order (1A first)", all[0].slug === "g-sharp-minor" || all[0].name === "A♭ minor", all[0]);
const bpm = crateBySlug("90-bpm")!;
check("90 BPM crate = 90 to 99.9, no half/double", bpm.filters.bpmMin === "90" && bpm.filters.bpmMax === "99.9" && !bpm.filters.halfDouble);
check("90 BPM query is a plain range", filterParams("music", bpm.filters).some(([k, v]) => k === "and" && v.includes("and(bpm.gte.90,bpm.lte.99.9)")));
const soul = crateBySlug("1970s-soul")!;
check("1970s Soul = style + era", soul.filters.chips.style.join() === "Soul" && soul.filters.chips.era.join() === "1970");
check("R&B slug", !!crateBySlug("1950s-rhythm-and-blues"));
check("related keys mix (A minor -> C major, E minor, D minor)", ["c-major", "e-minor", "d-minor"].every((s) => relatedCrates(crateBySlug("a-minor")!).some((c) => c.slug === s)), relatedCrates(crateBySlug("a-minor")!).map((c) => c.slug));
check("related tempos include half and double", ["80-bpm", "100-bpm", "180-bpm"].every((s) => relatedCrates(crateBySlug("90-bpm")!).some((c) => c.slug === s)), relatedCrates(crateBySlug("90-bpm")!).map((c) => c.slug));
const rec = { kind: "music", key: { root: 9, mode: "min" as const }, bpm: 96.5, year: 1974, styles: ["Soul", "Funk"] };
check("record crates: key, tempo, styles", cratesForRecord(rec).map((c) => c.slug).join() === "a-minor,90-bpm,1970s-soul,1970s-funk", cratesForRecord(rec).map((c) => c.slug));
check("unknown BPM/key: no tempo/key crate", cratesForRecord({ ...rec, key: null, bpm: null }).every((c) => c.kind === "style"));
check("dialogue: no crates", cratesForRecord({ ...rec, kind: "talk" }).length === 0);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
