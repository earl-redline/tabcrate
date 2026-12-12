// Plain names for where BPM/key values came from, shared by the digger and the record page.

const SOURCE_NAMES: Record<string, string> = {
  acousticbrainz: "AcousticBrainz",
  getsongbpm: "GetSongBPM",
  tabcrate: "TabCrate",
  research: "Web research",
  user: "TabCrate users",
};

export const sourceName = (s: string | null) => (s ? SOURCE_NAMES[s] ?? s : null);

/** "AcousticBrainz measurement · automatic, can be off", or "suggested by TabCrate users, checked by us". */
export function sourceNote(bpmSource: string | null, keySource: string | null): string {
  const measured = [...new Set([bpmSource, keySource].filter((s): s is string => !!s && s !== "user" && s !== "research").map((s) => sourceName(s)))];
  const parts = [];
  if (measured.length) parts.push(`${measured.join(" & ")} measurement · automatic, can be off`);
  if ([bpmSource,keySource].includes("research")) parts.push("web research, checked by TabCrate");
  if (bpmSource === "user" || keySource === "user") parts.push("suggested by TabCrate users, checked by us");
  return parts.join(" · ");
}
