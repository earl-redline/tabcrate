// Checks for keeping holder emails out of bulk payloads. Run with: npx tsx src/lib/test-clearance-emails.ts
import { withoutHolderEmails } from "./db";
import type { DigRecord } from "./types";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};

const record: DigRecord = {
  id: "42",
  kind: "music",
  artist: "The Meters",
  title: "Cissy Strut",
  year: 1969,
  genre: "Funk",
  styles: ["Bayou Funk"],
  region: "US",
  label: "Josie Records",
  source: "YouTube (via Discogs)",
  bpm: 92,
  key: { root: 9, mode: "min" },
  bpmSource: "acousticbrainz",
  keySource: "acousticbrainz",
  themes: [],
  youtubeId: "abc123",
  archiveItem: null,
  audioUrl: null,
  licenseUrl: null,
  samples: [],
  sampledBy: [],
  isCover: false,
  discogsReleaseId: 123,
  masterRights: [
    { name: "Josie Records", role: "Label", emails: ["rights@example.com"], websites: ["https://example.com"], parentName: "Parent Co" },
    { name: "No Email Co", role: "Phonographic Copyright (p)", emails: [], websites: [], parentName: null },
  ],
  publishingRights: [
    { name: "Publisher Inc", role: "Published By", emails: ["pub@example.com", "pub2@example.com"], websites: [], parentName: null },
  ],
  writers: ["Art Neville"],
};

const stripped = withoutHolderEmails(record);

check("bulk record carries no holder emails", stripped.masterRights.every((h) => h.emails.length === 0) && stripped.publishingRights.every((h) => h.emails.length === 0), stripped);
check("names, roles, websites and parents kept", stripped.masterRights[0].name === "Josie Records" && stripped.masterRights[0].websites[0] === "https://example.com" && stripped.masterRights[0].parentName === "Parent Co" && stripped.publishingRights[0].name === "Publisher Inc");
check("the rest of the record is untouched", stripped.id === "42" && stripped.title === "Cissy Strut" && stripped.bpm === 92 && stripped.writers[0] === "Art Neville" && stripped.youtubeId === "abc123");
check("original record is not mutated", record.masterRights[0].emails[0] === "rights@example.com" && record.publishingRights[0].emails.length === 2);
check("stripping twice changes nothing more", withoutHolderEmails(stripped).masterRights[0].emails.length === 0);
check("no holders stays no holders", withoutHolderEmails({ ...record, masterRights: [], publishingRights: [] }).masterRights.length === 0);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
