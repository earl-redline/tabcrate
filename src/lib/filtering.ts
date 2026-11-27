// The digging logic: which records match the filters, in what order, and what's up next.
// Rule of thumb: different filter groups stack (AND); options inside one group widen (OR).

import { GENRES, QUEUE_SIZE } from "@/config/site";
import { compatibleKeyIds, keyId } from "./music";
import type { DigRecord, FilterState, SectionId, SortId } from "./types";

export const eraOf = (year: number) => `${Math.floor(year / 10) * 10}s`;

export function emptyFilters(): FilterState {
  return {
    chips: { genre: [], style: [], mode: [], key: [], talk: [], theme: [], type: [], era: [], region: [], source: [] },
    bpmMin: "",
    bpmMax: "",
    halfDouble: false,
    compatibleKeys: false,
    hideUnknown: false,
  };
}

/** Styles to offer: only those under the chosen genres, or all of them. */
export function availableStyles(genres: string[]): string[] {
  const list = genres.length ? genres.flatMap((g) => GENRES[g] ?? []) : Object.values(GENRES).flat();
  return [...new Set(list)];
}

export function matches(r: DigRecord, section: SectionId, f: FilterState): boolean {
  const c = f.chips;
  if (section !== "wild" && r.kind !== section) return false;
  if (c.era.length && !c.era.includes(eraOf(r.year))) return false;
  if (c.region.length && !c.region.includes(r.region)) return false;
  if (c.source.length && !c.source.includes(r.source)) return false;

  if (section === "wild") {
    if (c.type.length && !c.type.includes(r.kind)) return false;
    return !c.theme.length || r.themes.some((t) => c.theme.includes(t));
  }
  if (section === "talk") {
    return !c.talk.length || r.styles.some((s) => c.talk.includes(s));
  }

  // Music section
  if (c.genre.length && !c.genre.includes(r.genre)) return false;
  if (c.style.length && !r.styles.some((s) => c.style.includes(s))) return false;
  if (c.mode.length && (!r.key || !c.mode.includes(r.key.mode))) return false;
  if (c.key.length) {
    const allowed = f.compatibleKeys ? compatibleKeyIds(c.key) : new Set(c.key);
    if (!r.key || !allowed.has(keyId(r.key))) return false;
  } else if (f.hideUnknown && !r.key) return false;

  const min = parseFloat(f.bpmMin);
  const max = parseFloat(f.bpmMax);
  if (!isNaN(min) || !isNaN(max)) {
    if (r.bpm == null) return false;
    const lo = isNaN(min) ? 0 : min;
    const hi = isNaN(max) ? 999 : max;
    const inRange = (b: number) => b >= lo && b <= hi;
    const ok = inRange(r.bpm) || (f.halfDouble && (inRange(r.bpm * 2) || inRange(r.bpm / 2)));
    if (!ok) return false;
  } else if (f.hideUnknown && r.bpm == null) return false;

  return true;
}

export function ordered(list: DigRecord[], sort: SortId, shuffle: string[]): DigRecord[] {
  const copy = [...list];
  switch (sort) {
    case "bpm":
      return copy.sort((a, b) => (a.bpm ?? 999) - (b.bpm ?? 999));
    case "new":
      return copy.sort((a, b) => b.year - a.year);
    case "old":
      return copy.sort((a, b) => a.year - b.year);
    case "artist":
      return copy.sort((a, b) => a.artist.localeCompare(b.artist));
    default:
      return copy.sort((a, b) => shuffle.indexOf(a.id) - shuffle.indexOf(b.id));
  }
}

/** The next records to play, skipping the current one and ones already played. */
export function buildQueue(
  all: DigRecord[],
  currentId: string | null,
  played: string[],
): { total: number; items: DigRecord[]; recycled: boolean } {
  let rest = all.filter((r) => r.id !== currentId && !played.includes(r.id));
  let recycled = false;
  if (!rest.length && all.length) {
    rest = all.filter((r) => r.id !== currentId);
    recycled = true;
  }
  return { total: all.length, items: rest.slice(0, QUEUE_SIZE), recycled };
}

export function shuffledIds(records: DigRecord[]): string[] {
  const ids = records.map((r) => r.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
