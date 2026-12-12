// Turns the filter rail into a database query (Supabase's REST format, "PostgREST").
// Rule of thumb: different filter groups stack (AND); options inside one group widen (OR).
// Pure functions only, so they can be tested without a database: see src/lib/test-query.ts.

import { compatibleKeyIds } from "./music";
import type { DigRecord, ExcludeGroup, FilterState, SectionId, SortId } from "./types";

export const EXCLUDE_GROUPS: ExcludeGroup[] = ["genre", "style", "talk", "theme", "era", "region", "source"];

export function emptyFilters(): FilterState {
  return {
    chips: { genre: [], style: [], mode: [], key: [], talk: [], theme: [], type: [], era: [], region: [], source: [], artist: [], label: [] },
    exclude: { genre: [], style: [], talk: [], theme: [], era: [], region: [], source: [] },
    bpmMin: "",
    bpmMax: "",
    yearMin: "",
    yearMax: "",
    halfDouble: false,
    compatibleKeys: false,
    hideUnknown: false,
  };
}

export const eraLabel = (decade: number) => `${decade}s`;

/** A value quoted for PostgREST lists and arrays (handles spaces, commas, "&", quotes). */
const quote = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const pgArray = (vals: string[]) => `{${vals.map(quote).join(",")}}`;
const pgList = (vals: string[]) => `(${vals.map(quote).join(",")})`;
const num = (v: string) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : NaN;
};

/** Filter conditions as [name, value] pairs, ready for a URL. */
export function filterParams(section: SectionId, f: FilterState): [string, string][] {
  const c = f.chips;
  const p: [string, string][] = [];
  const groups: string[] = []; // OR-groups combined with AND

  if (section === "music") p.push(["kind", "eq.music"]);
  if (section === "talk") p.push(["kind", "eq.talk"]);
  if (section === "wild" && c.type.length === 1) p.push(["kind", `eq.${c.type[0]}`]);

  if (c.era.length) {
    const ranges = c.era.map((e) => parseInt(e, 10)).filter(Number.isFinite).map((d) => `and(year.gte.${d},year.lte.${d + 9})`);
    if (ranges.length) groups.push(`or(${ranges.join(",")})`);
  }
  if (c.region.length) p.push(["region", `in.${pgList(c.region)}`]);
  if (c.source.length) p.push(["source", `in.${pgList(c.source)}`]);
  if (c.artist.length) p.push(["artist", `in.${pgList(c.artist)}`]);
  if (c.label.length) p.push(["label", `in.${pgList(c.label)}`]);
  const yMin = num(f.yearMin);
  const yMax = num(f.yearMax);
  if (!isNaN(yMin) && !isNaN(yMax)) groups.push(`and(year.gte.${Math.round(yMin)},year.lte.${Math.round(yMax)})`);
  else if (!isNaN(yMin)) groups.push(`year.gte.${Math.round(yMin)}`);
  else if (!isNaN(yMax)) groups.push(`year.lte.${Math.round(yMax)}`);

  if (section === "wild") {
    if (c.theme.length) p.push(["themes", `ov.${pgArray(c.theme)}`]);
  } else if (section === "talk") {
    if (c.talk.length) p.push(["styles", `ov.${pgArray(c.talk)}`]);
  } else {
    if (c.genre.length) p.push(["genres", `ov.${pgArray(c.genre)}`]);
    if (c.style.length) p.push(["styles", `ov.${pgArray(c.style)}`]);
    if (c.mode.length) p.push(["key_mode", `in.(${c.mode.filter((m) => m === "maj" || m === "min").join(",")})`]);
    if (c.key.length) {
      const ids = f.compatibleKeys ? [...compatibleKeyIds(c.key)] : c.key;
      const keys = ids
        .map((id) => ({ root: parseInt(id, 10), mode: id.endsWith("maj") ? "maj" : "min" }))
        .filter((k) => k.root >= 0 && k.root <= 11)
        .map((k) => `and(key_root.eq.${k.root},key_mode.eq.${k.mode})`);
      if (keys.length) groups.push(`or(${keys.join(",")})`);
    } else if (f.hideUnknown) {
      p.push(["key_root", "not.is.null"]);
    }
    const min = num(f.bpmMin);
    const max = num(f.bpmMax);
    if (!isNaN(min) || !isNaN(max)) {
      const lo = isNaN(min) ? 0 : min;
      const hi = isNaN(max) ? 999 : max;
      const ranges = [[lo, hi]];
      if (f.halfDouble) ranges.push([lo / 2, hi / 2], [lo * 2, hi * 2]);
      groups.push(`or(${ranges.map(([a, b]) => `and(bpm.gte.${a},bpm.lte.${b})`).join(",")})`);
    } else if (f.hideUnknown) {
      p.push(["bpm", "not.is.null"]);
    }
  }

  // Exclusions ("hide anything with this"). Records with an unknown year/region are kept.
  const x = f.exclude;
  for (const e of x.era) {
    const d = parseInt(e, 10);
    if (Number.isFinite(d)) groups.push(`or(year.is.null,year.lt.${d},year.gt.${d + 9})`);
  }
  if (x.region.length) groups.push(`or(region.is.null,region.not.in.${pgList(x.region)})`);
  if (x.source.length) p.push(["source", `not.in.${pgList(x.source)}`]);
  if (section === "wild") {
    if (x.theme.length) p.push(["themes", `not.ov.${pgArray(x.theme)}`]);
  } else if (section === "talk") {
    if (x.talk.length) p.push(["styles", `not.ov.${pgArray(x.talk)}`]);
  } else {
    if (x.genre.length) p.push(["genres", `not.ov.${pgArray(x.genre)}`]);
    if (x.style.length) p.push(["styles", `not.ov.${pgArray(x.style)}`]);
  }

  if (groups.length) p.push(["and", `(${groups.join(",")})`]);
  return p;
}

/** Database sort order for each "Order" option. Shuffle uses the random dig_order column. */
export function orderParam(sort: SortId): string {
  switch (sort) {
    case "bpm":
      return "bpm.asc.nullslast,id.asc";
    case "new":
      return "year.desc.nullslast,id.asc";
    case "old":
      return "year.asc.nullslast,id.asc";
    case "artist":
      return "artist.asc,id.asc";
    default:
      return "dig_order.asc,id.asc";
  }
}

/** Check that filters sent from the browser have the expected shape (anything odd is dropped). */
export function sanitizeFilters(raw: unknown): FilterState {
  const f = emptyFilters();
  if (!raw || typeof raw !== "object") return f;
  const r = raw as Record<string, unknown>;
  const chips = (r.chips ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(f.chips) as (keyof FilterState["chips"])[]) {
    const v = chips[k];
    if (Array.isArray(v)) f.chips[k] = v.filter((x): x is string => typeof x === "string" && x.length < 200).slice(0, 60);
  }
  const exclude = (r.exclude ?? {}) as Record<string, unknown>;
  for (const k of EXCLUDE_GROUPS) {
    const v = exclude[k];
    if (Array.isArray(v)) f.exclude[k] = v.filter((x): x is string => typeof x === "string" && x.length < 120).slice(0, 60);
  }
  if (typeof r.bpmMin === "string") f.bpmMin = r.bpmMin.slice(0, 6);
  if (typeof r.bpmMax === "string") f.bpmMax = r.bpmMax.slice(0, 6);
  if (typeof r.yearMin === "string") f.yearMin = r.yearMin.slice(0, 4);
  if (typeof r.yearMax === "string") f.yearMax = r.yearMax.slice(0, 4);
  f.halfDouble = r.halfDouble === true;
  f.compatibleKeys = r.compatibleKeys === true;
  f.hideUnknown = r.hideUnknown === true;
  return f;
}

// ---- "More like this" presets ------------------------------------------------------------------------------
// Each preset REPLACES the filters, so the rail shows exactly what was applied and it can be tweaked or cleared.
// Any part whose value is unknown on the record is left out (never guessed) and listed in `skipped`.

export type PresetId = "artist" | "label" | "like";

export interface Preset {
  section: SectionId;
  filters: FilterState;
  /** Parts left out because the record doesn't know them, e.g. ["BPM", "key"]. */
  skipped: string[];
}

type PresetRecord = Pick<DigRecord, "kind" | "artist" | "label" | "genre" | "styles" | "year" | "key" | "bpm">;

/** BPM window for "More like this": the record's BPM ±6% (half and double time counted by the query). */
export const LIKE_BPM_SPREAD = 0.06;
/** Year window for "More like this": the record's year ±5. */
export const LIKE_YEAR_SPREAD = 5;

const knownArtist = (a: string) => a.trim() !== "";
// db.ts shows "Unknown label" when a record has none.
const knownLabel = (l: string) => l.trim() !== "" && l !== "Unknown label";
// Round outward to one decimal so the window is never narrower than asked (tiny epsilon for float noise).
const down1 = (n: number) => String(Math.floor(n * 10 + 1e-9) / 10);
const up1 = (n: number) => String(Math.ceil(n * 10 - 1e-9) / 10);

/** Which presets a record can offer (a preset with nothing known isn't offered). */
export function availablePresets(r: PresetRecord): PresetId[] {
  return (["artist", "label", "like"] as PresetId[]).filter((id) => presetFor(r, id) !== null);
}

/** Filters for one preset, or null when the record knows nothing that preset needs. */
export function presetFor(r: PresetRecord, id: PresetId): Preset | null {
  const section: SectionId = r.kind === "talk" ? "talk" : "music";
  const f = emptyFilters();
  const skipped: string[] = [];

  if (id === "artist") {
    if (!knownArtist(r.artist)) return null;
    f.chips.artist = [r.artist];
    return { section, filters: f, skipped };
  }
  if (id === "label") {
    if (!knownLabel(r.label)) return null;
    f.chips.label = [r.label];
    return { section, filters: f, skipped };
  }

  // "More like this": music only (dialogue records get the speaker and label presets).
  if (r.kind !== "music") return null;
  let parts = 0;
  if (r.styles.length) {
    f.chips.style = [...r.styles];
    parts++;
  } else if (r.genre) {
    f.chips.genre = [r.genre];
    parts++;
  } else skipped.push("style");
  if (r.year > 0) {
    f.yearMin = String(r.year - LIKE_YEAR_SPREAD);
    f.yearMax = String(r.year + LIKE_YEAR_SPREAD);
    parts++;
  } else skipped.push("year");
  if (r.key) {
    f.chips.key = [`${r.key.root}${r.key.mode}`];
    f.compatibleKeys = true;
    parts++;
  } else skipped.push("key");
  if (r.bpm != null && r.bpm > 0) {
    f.bpmMin = down1(r.bpm * (1 - LIKE_BPM_SPREAD));
    f.bpmMax = up1(r.bpm * (1 + LIKE_BPM_SPREAD));
    f.halfDouble = true;
    parts++;
  } else skipped.push("BPM");
  return parts ? { section, filters: f, skipped } : null;
}
