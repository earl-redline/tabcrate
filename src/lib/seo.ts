// Search engine helpers. Only the live production site is indexed: preview builds and local
// development always say "noindex", so test copies never show up in search results.

import type { Metadata } from "next";
import { SITE } from "@/config/site";

export const LIVE_SITE = process.env.VERCEL_ENV === "production";

export const absoluteUrl = (path: string) => new URL(path, SITE.url).toString();

/** Index a page only when it's live and the page has real content to show. */
export function robotsFor(indexable: boolean): NonNullable<Metadata["robots"]> {
  return { index: LIVE_SITE && indexable, follow: true };
}
