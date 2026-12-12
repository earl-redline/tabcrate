"use client";

// Counts one page view when a page opens (the home page or a record page). See src/lib/analytics.ts.

import { useEffect, useRef } from "react";
import { pageViewDims, type PageName } from "@/lib/analytics";
import { track } from "@/lib/track";

export default function PageView({ page }: { page: PageName }) {
  const counted = useRef(false);
  useEffect(() => {
    if (counted.current) return; // React can run this effect twice in development
    counted.current = true;
    track(
      "page_view",
      pageViewDims(page, { referrer: document.referrer, ownHost: window.location.hostname, search: window.location.search }),
    );
  }, [page]);
  return null;
}
