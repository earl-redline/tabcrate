// ============================================================
//  TABCRATE SETTINGS
//  Most "change X" requests should only need edits in this file:
//  section names, filter options, sort options, labels, queue size.
// ============================================================

import type { SectionId, SortId } from "@/lib/types";

export const SITE = {
  name: "TabCrate",
  tagline: "Dig smarter: stack every filter, or use one",
  /** Shown while BPM/key values are still placeholders. Set to "" to hide. */
  banner: "Preview: demo records with placeholder BPM and key values",
};

/** How many records the "Up next" queue shows at once. */
export const QUEUE_SIZE = 32;

/** The three sections of the filter rail, in the order they appear. */
export const SECTIONS: { id: SectionId; label: string; note: string }[] = [
  { id: "music", label: "Music", note: "Records with melody, drums and grooves" },
  { id: "wild", label: "Wildcard", note: "Anything and everything, filtered by theme" },
  { id: "talk", label: "Dialogue", note: "Spoken word, comedy, speeches, radio, film and TV voices" },
];

/** Music genres and the styles that belong to each (Discogs names). */
export const GENRES: Record<string, string[]> = {
  "Funk / Soul": ["Funk", "Soul", "Gospel", "Jazz-Funk", "Breaks"],
  Jazz: ["Soul-Jazz", "Hard Bop", "Free Jazz", "Ethio-Jazz", "Jazz-Funk", "Modal"],
  Latin: ["MPB", "Bossa Nova", "Samba", "Boogaloo"],
  Pop: ["City Pop", "Chanson", "Psychedelic"],
  "Stage & Screen": ["Soundtrack", "Library"],
  "Folk, World, & Country": ["Afrobeat", "Highlife"],
};

/** Dialogue section types (Discogs "Non-Music" styles). */
export const DIALOGUE_TYPES = [
  "Spoken Word",
  "Comedy",
  "Dialogue",
  "Speech",
  "Interview",
  "Radioplay",
  "Poetry",
  "Monolog",
  "Education",
  "Audiobook",
];

/** Wildcard themes: these apply to music AND dialogue. */
export const THEMES = ["Political", "Protest", "Religious", "Space", "Holiday", "Field Recording"];

/** Where records can come from. */
export const SOURCES = {
  youtube: "YouTube (via Discogs)",
  archive: "Internet Archive",
};

/** Options in the queue's order dropdown. */
export const SORT_OPTIONS: { id: SortId; label: string }[] = [
  { id: "random", label: "Shuffle" },
  { id: "bpm", label: "BPM, low to high" },
  { id: "new", label: "Newest" },
  { id: "old", label: "Oldest" },
  { id: "artist", label: "Artist A–Z" },
];
