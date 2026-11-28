// "Report a problem" email links. The address lives in src/config/site.ts (SITE.reportEmail).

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
        record.discogsReleaseId ? `Discogs: https://www.discogs.com/release/${record.discogsReleaseId}` : "",
      ]
    : ["What's wrong?", ""];
  return `mailto:${SITE.reportEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(lines.filter((l) => l !== null).join("\r\n"))}`;
}
