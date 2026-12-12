// Shared shapes used across the site.

/** "music" records have grooves; "talk" records are voices (spoken word, comedy, speeches...). */
export type Kind = "music" | "talk";

/** Which filter section is active in the left rail. */
export type SectionId = "music" | "wild" | "talk";

export type Mode = "maj" | "min";

/** A musical key: root 0–11 (C=0, C#=1 ... B=11) plus major/minor. */
export interface MusicalKey {
  root: number;
  mode: Mode;
}

/** A company or person holding rights on a record, with contact details when Discogs lists them. */
export interface RightsHolder {
  name: string;
  /** e.g. "Label", "Phonographic Copyright (p)", "Published By". */
  role: string;
  emails: string[];
  websites: string[];
  /** Parent company, if the label was bought or is part of a group. */
  parentName: string | null;
}

/** One record (or voice clip) in the crate. */
export interface DigRecord {
  id: string;
  kind: Kind;
  artist: string;
  title: string;
  year: number;
  genre: string;
  styles: string[];
  region: string;
  label: string;
  /** Where we found it, e.g. "YouTube (via Discogs)" or "Internet Archive". */
  source: string;
  /** null = not known yet. */
  bpm: number | null;
  /** null = not known yet. */
  key: MusicalKey | null;
  /** Where the BPM / key came from, e.g. "acousticbrainz" (null when unknown). */
  bpmSource: string | null;
  keySource: string | null;
  /** Cross-cutting themes used by the Wildcard section (Political, Religious...). */
  themes: string[];
  /** YouTube video id, when we have one. Without it we fall back to a YouTube search link. */
  youtubeId: string | null;
  /** Internet Archive item (for its page) and a direct audio file to play, when the record comes from there. */
  archiveItem: string | null;
  audioUrl: string | null;
  /** Reuse license of the audio (Internet Archive records: public domain or CC BY). */
  licenseUrl: string | null;
  /** From MusicBrainz: recordings this record samples, and recordings that sample it (empty when unknown). */
  samples: SampleLink[];
  sampledBy: SampleLink[];
  /** A cover of someone else's song (the song still needs clearing). */
  isCover: boolean;
  /** Discogs release id, for linking to its credits page. */
  discogsReleaseId: number | null;
  /** Who to contact about the recording (label, ℗ owner) and the song (publisher). */
  masterRights: RightsHolder[];
  publishingRights: RightsHolder[];
  writers: string[];
}

/** Every filter group that is a set of chosen options. */
export type ChipGroup =
  | "genre"
  | "style"
  | "mode"
  | "key"
  | "talk"
  | "theme"
  | "type"
  | "era"
  | "region"
  | "source"
  /** Exact artist / label names, set by the "More from this…" presets (shown in the rail, clearable). */
  | "artist"
  | "label";

/** Groups where a chip can also be excluded ("hide anything with this"). */
export type ExcludeGroup = "genre" | "style" | "talk" | "theme" | "era" | "region" | "source";

export interface SampleLink {
  mbid: string;
  title: string;
  artist: string;
}

export interface FilterState {
  chips: Record<ChipGroup, string[]>;
  /** Chips the user wants left out; always wins over "chips". */
  exclude: Record<ExcludeGroup, string[]>;
  bpmMin: string;
  bpmMax: string;
  /** Year range (inclusive), e.g. set by "More like this" to the record's year ±5. Empty = no limit. */
  yearMin: string;
  yearMax: string;
  halfDouble: boolean;
  compatibleKeys: boolean;
  hideUnknown: boolean;
}

export type SortId = "random" | "bpm" | "new" | "old" | "artist";

/** Filter choices built from the database, with how many records each has. */
export interface FilterOptions {
  genres: { name: string; n: number }[];
  styles: { name: string; genre: string; n: number }[];
  talk: Record<string, number>;
  themes: Record<string, number>;
  eras: number[];
  regions: { name: string; n: number }[];
  sources: string[];
  total: number;
}
