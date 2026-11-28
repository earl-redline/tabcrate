// GET /api/dig: the next page of records matching the filters.
// Query: section, sort, seed (0–1, for shuffle), offset, limit, filters (JSON).

import { FETCH_SIZE } from "@/config/site";
import { fetchDig } from "@/lib/db";
import { sanitizeFilters } from "@/lib/query";
import type { SectionId, SortId } from "@/lib/types";

export const dynamic = "force-dynamic";

const SECTIONS: SectionId[] = ["music", "wild", "talk"];
const SORTS: SortId[] = ["random", "bpm", "new", "old", "artist"];

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const section = SECTIONS.includes(q.get("section") as SectionId) ? (q.get("section") as SectionId) : "music";
  const sort = SORTS.includes(q.get("sort") as SortId) ? (q.get("sort") as SortId) : "random";
  let filters;
  try {
    filters = sanitizeFilters(JSON.parse(q.get("filters") ?? "{}"));
  } catch {
    filters = sanitizeFilters({});
  }
  const seed = Number(q.get("seed") ?? Math.random());
  const offset = Math.max(0, Math.min(parseInt(q.get("offset") ?? "0", 10) || 0, 100000));
  const limit = Math.max(1, Math.min(parseInt(q.get("limit") ?? String(FETCH_SIZE), 10) || FETCH_SIZE, 100));
  try {
    const result = await fetchDig({ section, filters, sort, seed: Number.isFinite(seed) ? seed : Math.random(), offset, limit });
    return Response.json(result);
  } catch (e) {
    console.error(e);
    return Response.json({ error: "Couldn't reach the record database. Try again in a moment." }, { status: 502 });
  }
}
