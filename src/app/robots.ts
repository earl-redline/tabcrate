import type { MetadataRoute } from "next";
import { LIVE_SITE, absoluteUrl } from "@/lib/seo";

// Only the live site is open to search engines. Preview builds are closed entirely.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!LIVE_SITE) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/account", "/admin", "/api/", "/auth/", "/login", "/signup", "/forgot"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
