// ============================================================
//  CRATE PAGES (/crates): ready-made digs that search engines can find,
//  e.g. "A minor samples", "90 BPM samples", "1970s Soul samples".
//  Each crate is just a set of Dig filters, so its page and its "Dig this crate" link always agree.
//  Key and BPM crates are generated. Style + decade crates are CURATED below (Discogs' exact style names),
//  picked on Dec 12, 2026 from combinations with 175+ records. Add or remove lines here to change them.
// ============================================================

import { compatibleKeyIds, camelot, NOTES } from "@/lib/music";
import { emptyFilters } from "@/lib/query";
import type { FilterState, Mode } from "@/lib/types";

/** Style + decade crates: [Discogs style, decade]. */
export const STYLE_CRATES: [string, number][] = [
  ["Soul", 1970], ["Soul", 1980], ["Funk", 1970], ["Funk", 1980], ["Jazz-Funk", 1980], ["Disco", 1980],
  ["Soul-Jazz", 1960], ["Hard Bop", 1960], ["Latin Jazz", 1960], ["Fusion", 1970], ["Free Jazz", 1970],
  ["Samba", 1970], ["MPB", 1970], ["Afrobeat", 1970], ["Chanson", 1970], ["Soundtrack", 1970], ["Score", 1980],
  ["Psychedelic Rock", 1960], ["Psychedelic Rock", 1970], ["Easy Listening", 1960],
  ["Rhythm & Blues", 1950], ["Rhythm & Blues", 1960], ["Doo Wop", 1950],
  ["Dub", 1980], ["Reggae", 1980], ["Synth-pop", 1980], ["Electro", 1980],
];

/** BPM crates: 10-BPM bands starting at these numbers ("90 BPM" = 90 to 99.9). */
export const BPM_BANDS = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180];

/** A crate needs at least this many records to be shown to search engines (fewer = a thin page). */
export const MIN_INDEXED = 12;

export type CrateKind = "key" | "bpm" | "style";

export interface Crate {
  slug: string;
  kind: CrateKind;
  /** Short name, e.g. "A minor", "90 BPM", "1970s Soul". */
  name: string;
  filters: FilterState;
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/#/g, " sharp ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const KEY_WORDS = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

/** "A minor", "E♭ major". */
export function keyWords(root: number, mode: Mode): string {
  return `${KEY_WORDS[root]} ${mode === "maj" ? "major" : "minor"}`;
}

function keyCrate(root: number, mode: Mode): Crate {
  const f = emptyFilters();
  f.chips.key = [`${root}${mode}`];
  const name = keyWords(root, mode);
  return { slug: slugify(`${NOTES[root].replace("b", " flat")} ${mode === "maj" ? "major" : "minor"}`), kind: "key", name, filters: f };
}

function bpmCrate(low: number): Crate {
  const f = emptyFilters();
  f.bpmMin = String(low);
  f.bpmMax = String(low + 9.9);
  return { slug: `${low}-bpm`, kind: "bpm", name: `${low} BPM`, filters: f };
}

function styleCrate(style: string, decade: number): Crate {
  const f = emptyFilters();
  f.chips.style = [style];
  f.chips.era = [String(decade)];
  return { slug: `${decade}s-${slugify(style)}`, kind: "style", name: `${decade}s ${style}`, filters: f };
}

let cache: Crate[] | null = null;

/** Every crate, in page order: keys (by Camelot number), then BPM bands, then style + decade. */
export function allCrates(): Crate[] {
  if (cache) return cache;
  const keys: Crate[] = [];
  for (let root = 0; root < 12; root++) for (const mode of ["min", "maj"] as Mode[]) keys.push(keyCrate(root, mode));
  keys.sort((a, b) => {
    const ka = a.filters.chips.key[0];
    const kb = b.filters.chips.key[0];
    const ca = camelot(parseInt(ka, 10), ka.endsWith("maj") ? "maj" : "min");
    const cb = camelot(parseInt(kb, 10), kb.endsWith("maj") ? "maj" : "min");
    return ca.n - cb.n || ca.l.localeCompare(cb.l);
  });
  cache = [...keys, ...BPM_BANDS.map(bpmCrate), ...STYLE_CRATES.map(([s, d]) => styleCrate(s, d))];
  return cache;
}

export function crateBySlug(slug: string): Crate | null {
  return allCrates().find((c) => c.slug === slug) ?? null;
}

/** Crates worth linking from this one (keys that mix, neighbouring tempos, same style or same decade). */
export function relatedCrates(c: Crate): Crate[] {
  const all = allCrates();
  if (c.kind === "key") {
    const id = c.filters.chips.key[0];
    const mix = compatibleKeyIds([id]);
    return all.filter((o) => o.kind === "key" && o.slug !== c.slug && mix.has(o.filters.chips.key[0]));
  }
  if (c.kind === "bpm") {
    const low = Number(c.filters.bpmMin);
    const near = [low - 10, low + 10, low / 2, low * 2].map((n) => Math.round(n / 10) * 10);
    return all.filter((o) => o.kind === "bpm" && near.includes(Number(o.filters.bpmMin)) && o.slug !== c.slug);
  }
  const style = c.filters.chips.style[0];
  const decade = c.filters.chips.era[0];
  return all.filter(
    (o) => o.kind === "style" && o.slug !== c.slug && (o.filters.chips.style[0] === style || o.filters.chips.era[0] === decade),
  );
}

/** The crates a record belongs to (for "In these crates" links on its page). Only crates we know it's in. */
export function cratesForRecord(r: { kind: string; key: { root: number; mode: Mode } | null; bpm: number | null; year: number; styles: string[] }): Crate[] {
  if (r.kind !== "music") return [];
  const all = allCrates();
  const out: Crate[] = [];
  if (r.key) {
    const id = `${r.key.root}${r.key.mode}`;
    const c = all.find((o) => o.kind === "key" && o.filters.chips.key[0] === id);
    if (c) out.push(c);
  }
  if (r.bpm != null) {
    const low = Math.floor(r.bpm / 10) * 10;
    const c = all.find((o) => o.kind === "bpm" && Number(o.filters.bpmMin) === low);
    if (c) out.push(c);
  }
  if (r.year > 0) {
    const decade = String(Math.floor(r.year / 10) * 10);
    out.push(...all.filter((o) => o.kind === "style" && o.filters.chips.era[0] === decade && r.styles.includes(o.filters.chips.style[0])));
  }
  return out;
}
