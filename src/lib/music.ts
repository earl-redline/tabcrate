// Music-theory helpers: key names, the Camelot wheel, and key colours.

import type { MusicalKey, Mode } from "./types";

export const NOTES = ["C", "C#", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];

/** "C", "Am", or null when the key is unknown. */
export function keyName(key: MusicalKey | null): string | null {
  if (!key) return null;
  return NOTES[key.root] + (key.mode === "min" ? "m" : "");
}

/** Camelot wheel position: number 1–12, letter A (minor) or B (major). */
export function camelot(root: number, mode: Mode): { n: number; l: "A" | "B" } {
  const fifths = (root * 7) % 12;
  const n = mode === "maj" ? ((fifths + 7) % 12) + 1 : ((fifths + 4) % 12) + 1;
  return { n, l: mode === "maj" ? "B" : "A" };
}

export function camelotLabel(key: MusicalKey | null): string | null {
  if (!key) return null;
  const c = camelot(key.root, key.mode);
  return `${c.n}${c.l}`;
}

/**
 * Colour for a key, taken from its spot on the Camelot wheel,
 * so records that mix well glow in neighbouring colours.
 */
export function keyColor(key: MusicalKey | null): string {
  if (!key) return "#5f6368";
  const hue = (camelot(key.root, key.mode).n - 1) * 30;
  return key.mode === "maj" ? `hsl(${hue} 85% 62%)` : `hsl(${hue} 70% 52%)`;
}

/** Key ids ("0maj", "9min"...) that mix well with the chosen ones. */
export function compatibleKeyIds(chosen: string[]): Set<string> {
  const out = new Set(chosen);
  for (const id of chosen) {
    const root = parseInt(id, 10);
    const mode: Mode = id.endsWith("maj") ? "maj" : "min";
    const c = camelot(root, mode);
    for (let r = 0; r < 12; r++) {
      for (const m of ["maj", "min"] as Mode[]) {
        const d = camelot(r, m);
        const diff = Math.abs(d.n - c.n);
        if (d.n === c.n || (d.l === c.l && (diff === 1 || diff === 11))) out.add(`${r}${m}`);
      }
    }
  }
  return out;
}

export const keyId = (key: MusicalKey) => `${key.root}${key.mode}`;
