import Digger from "@/components/Digger";
import { dbConfigured, fetchFilterOptions } from "@/lib/db";
import type { FilterOptions } from "@/lib/types";

// Filter choices are rebuilt from the database every 10 minutes.
export const revalidate = 600;

const EMPTY: FilterOptions = { genres: [], styles: [], talk: {}, themes: {}, eras: [], regions: [], sources: [], total: 0 };

export default async function Home() {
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
  return <Digger options={options} startupError={error} />;
}
