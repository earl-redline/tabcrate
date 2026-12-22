// Guard for Vercel's Runtime Cache Writes limit (Hobby: 200,000 a month). Run: npx tsx src/lib/test-cache-rule.ts
// `next: { revalidate }` on a fetch writes one cache entry per distinct URL. Only calls with one shared URL may use it;
// per-record / per-name / per-page calls must use `cache: "no-store"` (see the note above rest() in db.ts).
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ALLOWED = new Set(["src/lib/db.ts:rpc/filter_options"]);
let failures = 0;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !f.startsWith("test-") ? [p] : [];
  });
}

for (const file of walk("src")) {
  const lines = readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (/^\s*(\/\/|\*)/.test(line) || !/next:\s*\{\s*revalidate/.test(line)) return; // skip comments
    const call = line.match(/rest\("([^"]+)"/)?.[1] ?? "?";
    const key = `${file.replace(/\\/g, "/")}:${call}`;
    if (!ALLOWED.has(key)) {
      failures++;
      console.log(`✗ ${file}:${i + 1} caches "${call}" per URL; use cache: "no-store" (or add it to ALLOWED if it has one shared URL)`);
    }
  });
}

const allowedFound = [...ALLOWED].every((k) => {
  const [file, call] = k.split(":");
  return readFileSync(file, "utf8").includes(`rest("${call}"`);
});
if (!allowedFound) {
  failures++;
  console.log("✗ an ALLOWED entry no longer exists; update the list");
}

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("All checks passed");
