// Email links: "Report a problem" and sample-clearance emails. The address lives in src/config/site.ts (SITE.reportEmail).

import { SITE } from "@/config/site";
import type { DigRecord } from "./types";

/** A mailto link; for a record, it includes which record so the report can be found. */
export function reportLink(record?: DigRecord | null): string {
  const subject = record ? `Problem report: ${record.title} – ${record.artist}` : "TabCrate problem report";
  const lines = record
    ? [
        "What's wrong? (wrong BPM/key, broken video, wrong info, other):",
        "",
        "",
        "---",
        `Record: ${record.title} – ${record.artist} (${record.year || "year unknown"})`,
        `TabCrate id: ${record.id}`,
        record.youtubeId ? `YouTube: https://www.youtube.com/watch?v=${record.youtubeId}` : "",
        record.archiveItem ? `Internet Archive: https://archive.org/details/${record.archiveItem}` : "",
        record.discogsReleaseId ? `Discogs: https://www.discogs.com/release/${record.discogsReleaseId}` : "",
      ]
    : ["What's wrong?", ""];
  return `mailto:${SITE.reportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.filter((l) => l !== null).join("\r\n"))}`;
}

/** Details about a record, for the bottom of an email (the sender writes their own message above). */
function recordDetails(record: DigRecord): string[] {
  return [
    "---",
    `Record: ${record.title} – ${record.artist}`,
    `Year: ${record.year || "unknown"} · Label: ${record.label}`,
    record.discogsReleaseId ? `Discogs: https://www.discogs.com/release/${record.discogsReleaseId}` : "",
    record.youtubeId ? `YouTube: https://www.youtube.com/watch?v=${record.youtubeId}` : "",
  ].filter(Boolean);
}

/** A ready-to-send clearance email: addressed, with a subject and the record's details. The producer writes the message. */
export function clearanceLink(record: DigRecord, to: string[]): string {
  const subject = `Sample clearance: ${record.title} – ${record.artist}${record.year ? ` (${record.year})` : ""}`;
  const body = ["", "", "", ...recordDetails(record)].join("\r\n");
  // Addresses are plain (letters, digits, . _ + - @), so they go in as-is; some email apps mishandle encoded "@".
  return `mailto:${to.filter((e) => /^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$/.test(e)).join(",")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
