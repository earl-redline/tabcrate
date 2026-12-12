// Artist and label pages (/artists/[slug], /labels/[slug]): readable addresses from names, and which names are
// placeholders rather than real artists or labels. Pure functions, tested in src/lib/test-names.ts.

/** Records an artist / label needs before its page is shown to search engines (fewer = a thin page). */
export const MIN_ARTIST_RECORDS = 5;
export const MIN_LABEL_RECORDS = 3;

/** "The Meters" -> "the-meters", "P/N" -> "p-n", "Rhythm & Blues" -> "rhythm-and-blues". Keeps non-Latin letters. */
export function nameSlug(name: string): string {
  return name
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
}

/** A database pattern that finds every name with this slug (checked exactly afterwards with nameSlug). */
export function slugPattern(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => (w === "and" ? "%" : w))
    .join("%");
}

const GENERIC_ARTISTS = /^(various( artists)?|unknown( artist)?|anonymous|no artist|traditional|\[?unknown\]?)$/i;
const GENERIC_LABELS = /^(not on label\b.*|unknown( label)?|no label|none|self[- ]released|white label)$/i;

export const isGenericArtist = (name: string) => !name.trim() || GENERIC_ARTISTS.test(name.trim());
export const isGenericLabel = (name: string) => !name.trim() || GENERIC_LABELS.test(name.trim());

export const artistPath = (name: string) => `/artists/${encodeURIComponent(nameSlug(name))}`;
export const labelPath = (name: string) => `/labels/${encodeURIComponent(nameSlug(name))}`;

/** The slug from the URL: Next may hand it over still percent-encoded. */
export function readSlug(raw: string): string {
  try {
    return nameSlug(decodeURIComponent(raw));
  } catch {
    return nameSlug(raw);
  }
}
