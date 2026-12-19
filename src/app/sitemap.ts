import type { MetadataRoute } from "next";
import { fetchIndexableRecordIds, fetchNameCounts } from "@/lib/db";
import { MIN_ARTIST_RECORDS, MIN_LABEL_RECORDS, artistPath, isGenericArtist, isGenericLabel, labelPath } from "@/lib/names";
import { allCrates } from "@/config/crates";
import { LIVE_SITE, absoluteUrl } from "@/lib/seo";

// Only record pages that pass the index rule are listed (see fetchIndexableRecordIds).
// Google reads up to 50,000 links per sitemap file. /sitemap.xml is an index that points to
// numbered files (/sitemap/0.xml, /sitemap/1.xml...), each holding this many records.
const RECORDS_PER_SITEMAP = 40000;
const MAIN_PAGES = ["/", "/crates", "/public-domain", "/guides/clear-a-sample", "/faq", "/credits", "/privacy", "/terms"];
const CRATE_PAGES = () => allCrates().map((c) => `/crates/${c.slug}`);

/** Artist and label pages with enough records to be worth indexing (placeholders like "Various" left out). */
async function namePages(): Promise<string[]> {
  const { artists, labels } = await fetchNameCounts();
  const a = [...artists].filter(([n, c]) => c >= MIN_ARTIST_RECORDS && !isGenericArtist(n)).map(([n]) => artistPath(n));
  const l = [...labels].filter(([n, c]) => c >= MIN_LABEL_RECORDS && !isGenericLabel(n)).map(([n]) => labelPath(n));
  return [...new Set([...a, ...l])];
}

// Rebuilt hourly from the database.
export const revalidate = 3600;

export async function generateSitemaps() {
  if (!LIVE_SITE) return [{ id: 0 }];
  const ids = await fetchIndexableRecordIds();
  const count = Math.max(1, Math.ceil(ids.length / RECORDS_PER_SITEMAP));
  return Array.from({ length: count }, (_, id) => ({ id }));
}

export default async function sitemap({ id }: { id: number }): Promise<MetadataRoute.Sitemap> {
  if (!LIVE_SITE) return [];
  const index = Number(id);
  const ids = await fetchIndexableRecordIds();
  const records = ids.slice(index * RECORDS_PER_SITEMAP, (index + 1) * RECORDS_PER_SITEMAP);
  const pages = index === 0 ? [...MAIN_PAGES, ...CRATE_PAGES(), ...(await namePages())].map((path) => absoluteUrl(path)) : [];
  return [
    ...pages.map((url) => ({ url })),
    ...records.map((recordId) => ({ url: absoluteUrl(`/r/${recordId}`) })),
  ];
}
