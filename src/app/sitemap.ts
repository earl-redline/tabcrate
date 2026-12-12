import type { MetadataRoute } from "next";
import { fetchPlayableRecordIds } from "@/lib/db";
import { LIVE_SITE, absoluteUrl } from "@/lib/seo";

// Rebuilt hourly from the database. One sitemap holds up to 50,000 links; if the crate
// grows past that, split it with generateSitemaps (see docs/NOTES.md).
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!LIVE_SITE) return [];
  const pages = ["/", "/credits", "/privacy"].map((path) => ({ url: absoluteUrl(path) }));
  const records = (await fetchPlayableRecordIds()).map((id) => ({ url: absoluteUrl(`/r/${id}`) }));
  return [...pages, ...records];
}
