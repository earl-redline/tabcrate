import type { Metadata } from "next";
import Digger from "@/components/Digger";
import PageView from "@/components/PageView";
import { dbConfigured, fetchFilterOptions } from "@/lib/db";
import { SITE } from "@/config/site";
import { robotsFor } from "@/lib/seo";
import type { FilterOptions } from "@/lib/types";
import { paramsToDigState } from "@/lib/urlState";

// Filter choices are rebuilt from the database every 10 minutes.
export const revalidate = 600;

const EMPTY: FilterOptions = { genres: [], styles: [], talk: {}, themes: {}, eras: [], regions: [], sources: [], total: 0 };

type SearchParams = Record<string, string | string[] | undefined>;

// Only the plain front page is indexed. A dig with filters (?genre=...) points back to it.
export async function generateMetadata({ searchParams }: { searchParams: Promise<SearchParams> }): Promise<Metadata> {
  const filtered = Object.keys(await searchParams).length > 0;
  return {
    // The tab title and search result title say what Dig is (the layout's default is just "TabCrate Dig").
    title: { absolute: `TabCrate Dig: ${SITE.headline.charAt(0).toLowerCase()}${SITE.headline.slice(1)}` },
    alternates: { canonical: "/" },
    // og:url for link previews (a page's openGraph replaces the layout's, so siteName is repeated).
    openGraph: { url: "/", siteName: "TabCrate Dig" },
    robots: robotsFor(!filtered),
  };
}

/** Next gives search params as an object; the URL helpers want a URLSearchParams. */
function toQuery(sp: SearchParams): URLSearchParams {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    for (const one of Array.isArray(v) ? v : v == null ? [] : [v]) q.append(k, one);
  }
  return q;
}

export default async function Home({ searchParams }: { searchParams: Promise<SearchParams> }) {
  let options = EMPTY;
  let error: string | null = null;
  if (!dbConfigured()) {
    error = "The record database isn't connected yet.";
  } else {
    try {
      options = await fetchFilterOptions();
    } catch (e) {
      console.error(e);
      error = "Couldn't reach the record database. Try refreshing in a moment.";
    }
  }
  // A shared link (/ ?genre=House&...) opens with the same filters and shuffle.
  const initial = paramsToDigState(toQuery(await searchParams), Math.random());
  return (
    <>
      <PageView page="home" />
      <Digger options={options} startupError={error} initial={initial} />
    </>
  );
}
