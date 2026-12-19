// ============================================================
//  TABCRATE SETTINGS
//  Most "change X" requests should only need edits in this file:
//  section names, filter options, sort options, labels, queue size.
// ============================================================

import type { SectionId, SortId } from "@/lib/types";

export const SITE = {
  name: "TabCrate",
  /** The public address, used for search links (canonical links, sitemap, robots.txt, link-preview cards).
   *  tabcrate.site bought Dec 18, 2026; the bare domain redirects to www. Change it here only. */
  url: "https://www.tabcrate.site",
  tagline: "Dig smarter: stack every filter, or use one",
  /** The home page's one <h1> (shown where the tagline sits) and the start of its browser-tab title: says what Dig is. */
  headline: "Dig for samples by genre, key, BPM and era",
  /** Shown while BPM/key values are still placeholders. Set to "" to hide. */
  banner: "Early preview: new records and BPM/key data arrive daily",
  /** Where "Report a problem" emails go. */
  reportEmail: "tabcrate@gmail.com",
};

/** How many records the "Up next" queue shows at once. */
export const QUEUE_SIZE = 32;

/** YouTube player size: "mini" (half size, the default), "full" (full width) or "off" (closed, silent).
 *  This is the starting size; visitors can switch, and their choice is remembered. */
export type PlayerMode = "mini" | "full" | "off";
export const PLAYER_DEFAULT_MODE: PlayerMode = "mini";

/** How many records to fetch from the database at a time (a bit more than the queue shows). */
export const FETCH_SIZE = 48;

/** The three sections of the filter rail, in the order they appear. */
export const SECTIONS: { id: SectionId; label: string; note: string }[] = [
  { id: "music", label: "Music", note: "Records with melody, drums and grooves" },
  { id: "wild", label: "Wildcard", note: "Anything and everything, filtered by theme" },
  { id: "talk", label: "Dialogue", note: "Spoken word, comedy, speeches, radio, film and TV voices" },
];

/** Genres, styles, eras and regions come from the database itself (see the filter_options
 *  function in supabase/schema.sql), so they always match the real data. This caps how many
 *  styles the Style filter shows at once (most common first). */
export const STYLE_LIMIT = 40;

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
