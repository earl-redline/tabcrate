// Shareable dig links: the dig state (section, order, shuffle seed, filters) as plain-named
// URL parameters, e.g. /?genre=House&not-era=1990&bpm-from=90&bpm-to=120&half-double=1
// Pure functions only, so they can be tested without a browser: see src/lib/test-url.ts.

import { emptyFilters, sanitizeFilters } from "./query";
import type { ChipGroup, ExcludeGroup, FilterState, SectionId, SortId } from "./types";

/** Everything the digger remembers in the address bar. */
export interface DigState {
  section: SectionId;
  sort: SortId;
  /** Shuffle position (0–1). Only written to the URL when it can reproduce a dig. */
  seed: number;
  filters: FilterState;
}

export const URL_SECTIONS: SectionId[] = ["music", "wild", "talk"];
export const URL_SORTS: SortId[] = ["random", "bpm", "new", "old", "artist"];

// One parameter per filter group, using the group's own name (chips) or "not-" + name (exclusions).
const CHIP_GROUPS: ChipGroup[] = ["genre", "style", "mode", "key", "talk", "theme", "type", "era", "region", "source", "artist", "label"];
const EXCLUDE_GROUPS: ExcludeGroup[] = ["genre", "style", "talk", "theme", "era", "region", "source"];

export function defaultDigState(): DigState {
  return { section: "music", sort: "random", seed: 0.5, filters: emptyFilters() };
}

/** The state as URL parameters. Defaults are left out, so a plain visit is just "/". */
export function digStateToParams(state: DigState): URLSearchParams {
  const p = new URLSearchParams();
  const f = state.filters;
  if (state.section !== "music") p.set("section", state.section);
  if (state.sort !== "random") p.set("sort", state.sort);
  for (const g of CHIP_GROUPS) {
    for (const v of f.chips[g]) p.append(g, v);
  }
  for (const g of EXCLUDE_GROUPS) {
    for (const v of f.exclude[g]) p.append(`not-${g}`, v);
  }
  if (f.bpmMin) p.set("bpm-from", f.bpmMin);
  if (f.bpmMax) p.set("bpm-to", f.bpmMax);
  if (f.yearMin) p.set("year-from", f.yearMin);
  if (f.yearMax) p.set("year-to", f.yearMax);
  if (f.halfDouble) p.set("half-double", "1");
  if (f.compatibleKeys) p.set("compatible-keys", "1");
  if (f.hideUnknown) p.set("hide-unknown", "1");
  // The seed makes a shared dig open in the same order. It's only useful when there's
  // something else to share, so a plain visit keeps a clean "/" URL.
  if (state.sort === "random" && p.toString()) p.set("seed", state.seed.toFixed(4));
  return p;
}

/** Read the state back. Unknown or malformed values are dropped, never invented. */
export function paramsToDigState(params: URLSearchParams, fallbackSeed = 0.5): DigState {
  const section = URL_SECTIONS.includes(params.get("section") as SectionId) ? (params.get("section") as SectionId) : "music";
  const sort = URL_SORTS.includes(params.get("sort") as SortId) ? (params.get("sort") as SortId) : "random";
  const seedRaw = parseFloat(params.get("seed") ?? "");
  const seed = Number.isFinite(seedRaw) ? Math.min(Math.max(seedRaw, 0), 1) : fallbackSeed;

  const raw: Record<string, unknown> = { chips: {}, exclude: {} };
  const chips = raw.chips as Record<string, string[]>;
  for (const g of CHIP_GROUPS) {
    const v = params.getAll(g);
    if (v.length) chips[g] = v;
  }
  const exclude = raw.exclude as Record<string, string[]>;
  for (const g of EXCLUDE_GROUPS) {
    const v = params.getAll(`not-${g}`);
    if (v.length) exclude[g] = v;
  }
  // Ranges: keep numbers only, so a junk value in a shared link is dropped rather than half-applied.
  const range = (v: string | null) => {
    const n = parseFloat(v ?? "");
    return Number.isFinite(n) ? String(n) : "";
  };
  raw.bpmMin = range(params.get("bpm-from"));
  raw.bpmMax = range(params.get("bpm-to"));
  raw.yearMin = range(params.get("year-from"));
  raw.yearMax = range(params.get("year-to"));
  raw.halfDouble = params.get("half-double") === "1";
  raw.compatibleKeys = params.get("compatible-keys") === "1";
  raw.hideUnknown = params.get("hide-unknown") === "1";

  return { section, sort, seed, filters: sanitizeFilters(raw) };
}

/** The query string for a state (no leading "?"; empty for a plain visit). */
export function digStateToQuery(state: DigState): string {
  return digStateToParams(state).toString();
}
