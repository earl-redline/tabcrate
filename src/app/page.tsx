import Digger from "@/components/Digger";
import { dbConfigured, fetchFilterOptions } from "@/lib/db";
import type { FilterOptions } from "@/lib/types";
import { paramsToDigState } from "@/lib/urlState";

// Filter choices are rebuilt from the database every 10 minutes.
export const revalidate = 600;

const EMPTY: FilterOptions = { genres: [], styles: [], talk: {}, themes: {}, eras: [], regions: [], sources: [], total: 0 };

type SearchParams = Record<string, string | string[] | undefined>;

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
  return <Digger options={options} startupError={error} initial={initial} />;
}
