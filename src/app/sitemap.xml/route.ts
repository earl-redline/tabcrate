import { generateSitemaps } from "@/app/sitemap";
import { absoluteUrl } from "@/lib/seo";

// The index that search engines are given. Lists the numbered sitemap files (/sitemap/0.xml...).
export const revalidate = 3600;

export async function GET() {
  const sitemaps = await generateSitemaps();
  const body = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemaps.map(({ id }) => `  <sitemap><loc>${absoluteUrl(`/sitemap/${id}.xml`)}</loc></sitemap>`),
    "</sitemapindex>",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
}
