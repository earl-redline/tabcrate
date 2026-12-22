// Server-side database access (runs on Vercel, never in the browser).
// Uses Supabase's REST API directly with the public "publishable" key; row-level security
// means it can only read the catalogue.

import { filterParams, orderParam } from "./query";
import type { TrackEvent } from "./analytics";
import type { DigRecord, FilterOptions, FilterState, RightsHolder, SectionId, SortId, SampleLink } from "./types";
import { nameSlug, slugPattern } from "./names";

const URL_BASE = process.env.SUPABASE_URL;
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

export const dbConfigured = () => Boolean(URL_BASE && KEY);

const COLUMNS = [
  "id", "kind", "artist", "title", "year", "region", "label", "genres", "styles", "themes", "source",
  "youtube_id", "discogs_release_id", "bpm", "bpm_source", "key_root", "key_mode", "key_source", "master_rights",
  "publishing_rights", "writers", "archive_item", "archive_file", "license_url", "is_cover", "samples", "sampled_by",
].join(",");

interface Row {
  id: number;
  kind: "music" | "talk";
  artist: string;
  title: string;
  year: number | null;
  region: string | null;
  label: string | null;
  genres: string[];
  styles: string[];
  themes: string[];
  source: string;
  youtube_id: string | null;
  discogs_release_id: number | null;
  bpm: number | string | null;
  bpm_source: string | null;
  key_root: number | null;
  key_source: string | null;
  key_mode: "maj" | "min" | null;
  master_rights: { name: string; role: string; discogs_id: number | null }[];
  publishing_rights: { name: string; role: string; discogs_id: number | null }[];
  writers: string[];
  archive_item: string | null;
  archive_file: string | null;
  license_url: string | null;
  is_cover: boolean | null;
  samples: SampleLink[] | null;
  sampled_by: SampleLink[] | null;
}

interface Contact {
  discogs_id: number;
  emails: string[];
  websites: string[];
  parent_name: string | null;
}

// Vercel data cache rule (Dec 21): `next: { revalidate }` writes one Runtime Cache entry per distinct URL, and the
// Hobby plan allows 200,000 writes a month. Use it only for calls with ONE shared URL (e.g. filter_options).
// Per-record, per-artist/label or per-page calls must use `cache: "no-store"`: crawlers visit thousands of them.
async function rest(path: string, params: [string, string][], init: RequestInit & { count?: boolean } = {}) {
  if (!URL_BASE || !KEY) throw new Error("Database not configured (SUPABASE_URL / SUPABASE_PUBLISHABLE_KEY).");
  const qs = new URLSearchParams(params).toString();
  const headers: Record<string, string> = { apikey: KEY, Accept: "application/json" };
  if (init.count) headers.Prefer = "count=exact";
  const res = await fetch(`${URL_BASE}/rest/v1/${path}${qs ? `?${qs}` : ""}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
  if (!res.ok) throw new Error(`Database error ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const total = parseInt(res.headers.get("content-range")?.split("/")[1] ?? "", 10);
  return { data: (await res.json()) as unknown, total: Number.isFinite(total) ? total : null };
}

async function contactsFor(rows: Row[]): Promise<Map<number, Contact>> {
  const ids = [...new Set(rows.flatMap((r) => [...r.master_rights, ...r.publishing_rights]).map((h) => h.discogs_id).filter((x): x is number => typeof x === "number"))];
  if (!ids.length) return new Map();
  const { data } = await rest("rights_contacts", [
    ["select", "discogs_id,emails,websites,parent_name"],
    ["discogs_id", `in.(${ids.join(",")})`],
  ], { cache: "no-store" });
  return new Map((data as Contact[]).map((c) => [c.discogs_id, c]));
}

function toRecord(r: Row, contacts: Map<number, Contact>): DigRecord {
  const holder = (h: Row["master_rights"][number]): RightsHolder => {
    const c = h.discogs_id ? contacts.get(h.discogs_id) : undefined;
    return { name: h.name, role: h.role, emails: c?.emails ?? [], websites: c?.websites ?? [], parentName: c?.parent_name ?? null };
  };
  const bpm = r.bpm == null ? null : Number(r.bpm);
  return {
    id: String(r.id),
    kind: r.kind,
    artist: r.artist,
    title: r.title,
    year: r.year ?? 0,
    genre: r.kind === "talk" ? "Non-Music" : r.genres[0] ?? "",
    styles: r.styles,
    region: r.region ?? "Unknown",
    label: r.label ?? "Unknown label",
    source: r.source,
    bpm: Number.isFinite(bpm) ? bpm : null,
    key: r.key_root != null && r.key_mode ? { root: r.key_root, mode: r.key_mode } : null,
    bpmSource: r.bpm_source,
    keySource: r.key_source,
    themes: r.themes,
    youtubeId: r.youtube_id,
    archiveItem: r.archive_item,
    audioUrl:
      r.archive_item && r.archive_file
        ? `https://archive.org/download/${encodeURIComponent(r.archive_item)}/${r.archive_file.split("/").map(encodeURIComponent).join("/")}`
        : null,
    licenseUrl: r.license_url,
    isCover: !!r.is_cover,
    samples: Array.isArray(r.samples) ? r.samples : [],
    sampledBy: Array.isArray(r.sampled_by) ? r.sampled_by : [],
    discogsReleaseId: r.discogs_release_id,
    masterRights: (r.master_rights ?? []).map(holder),
    publishingRights: (r.publishing_rights ?? []).map(holder),
    writers: r.writers ?? [],
  };
}

async function hydrate(rows: Row[]): Promise<DigRecord[]> {
  const contacts = await contactsFor(rows);
  return rows.map((r) => toRecord(r, contacts));
}

/**
 * Rights-holder emails are removed from bulk payloads (dig pages, favorites lists, list pages) so
 * they can't be harvested in bulk. This is anti-bulk-scrape, not secrecy: the single-record page
 * keeps its server-rendered mailto links (fetchRecordById), and the home clearance panel fetches
 * one record's contacts on demand when expanded (/api/records/[id]/clearance).
 */
export function withoutHolderEmails(record: DigRecord): DigRecord {
  const strip = (holders: RightsHolder[]): RightsHolder[] => holders.map((h) => ({ ...h, emails: [] }));
  return { ...record, masterRights: strip(record.masterRights), publishingRights: strip(record.publishingRights) };
}

async function hydrateNoEmails(rows: Row[]): Promise<DigRecord[]> {
  return (await hydrate(rows)).map(withoutHolderEmails);
}

/**
 * One page of matching records. Shuffle starts at a random point (seed) in the random
 * dig_order column and wraps around, so every dig session gets a different order.
 */
export async function fetchDig(opts: {
  section: SectionId;
  filters: FilterState;
  sort: SortId;
  seed: number;
  offset: number;
  limit: number;
}): Promise<{ total: number; items: DigRecord[] }> {
  const base = filterParams(opts.section, opts.filters);
  const order = orderParam(opts.sort);
  const page = (extra: [string, string][], offset: number, limit: number) =>
    rest("records", [["select", COLUMNS], ...base, ...extra, ["order", order], ["offset", String(offset)], ["limit", String(limit)]], {
      count: true,
      cache: "no-store",
    });

  if (opts.sort !== "random") {
    const { data, total } = await page([], opts.offset, opts.limit);
    return { total: total ?? 0, items: await hydrateNoEmails(data as Row[]) };
  }

  const seed = Math.min(Math.max(opts.seed, 0), 1);
  const first = await page([["dig_order", `gte.${seed}`]], opts.offset, opts.limit);
  let rows = first.data as Row[];
  const afterSeed = first.total ?? 0;
  if (rows.length < opts.limit) {
    const offset2 = Math.max(0, opts.offset - afterSeed);
    const second = await page([["dig_order", `lt.${seed}`]], offset2, opts.limit - rows.length);
    rows = rows.concat(second.data as Row[]);
    return { total: afterSeed + (second.total ?? 0), items: await hydrateNoEmails(rows) };
  }
  const { total: beforeSeed } = await rest("records", [["select", "id"], ...base, ["dig_order", `lt.${seed}`], ["limit", "1"]], { count: true, cache: "no-store" });
  return { total: afterSeed + (beforeSeed ?? 0), items: await hydrateNoEmails(rows) };
}

export async function fetchByIds(ids: string[]): Promise<DigRecord[]> {
  const clean = ids.filter((i) => /^\d+$/.test(i)).slice(0, 200);
  if (!clean.length) return [];
  const { data } = await rest("records", [["select", COLUMNS], ["id", `in.(${clean.join(",")})`]], { cache: "no-store" });
  return hydrateNoEmails(data as Row[]);
}

/**
 * One record, with rights-holder emails included. Only for the single-record page (/r/[id]) and
 * its on-demand clearance lookup — bulk/list fetches use hydrateNoEmails instead.
 */
export async function fetchRecordById(id: string): Promise<DigRecord | null> {
  if (!/^\d+$/.test(id)) return null;
  const { data } = await rest("records", [["select", COLUMNS], ["id", `eq.${id}`], ["limit", "1"]], { cache: "no-store" });
  const rows = await hydrate(data as Row[]);
  return rows[0] ?? null;
}

/** Ids of record pages search engines may index (rule in supabase/migrations/20261218_record_indexable.sql). */
export async function fetchIndexableRecordIds(): Promise<string[]> {
  if (!dbConfigured()) return [];
  const pageSize = 1000;
  const ids: string[] = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data } = await rest("rpc/indexable_record_ids", [
      ["offset", String(offset)],
      ["limit", String(pageSize)],
    ], { cache: "no-store" });
    // PostgREST returns a list of plain values for a set of numbers; accept {indexable_record_ids: n} too.
    const rows = data as (number | { indexable_record_ids: number })[];
    for (const r of rows) ids.push(String(typeof r === "object" ? r.indexable_record_ids : r));
    if (rows.length < pageSize) break;
  }
  return ids;
}

/** Whether this record's page may be indexed (same rule as the sitemap). Any error counts as "no". */
export async function recordIndexable(id: string): Promise<boolean> {
  if (!dbConfigured() || !/^\d+$/.test(id)) return false;
  try {
    const { data } = await rest("rpc/record_indexable", [["p_id", id]], { cache: "no-store" });
    return data === true;
  } catch (e) {
    console.error(e);
    return false;
  }
}

export async function fetchFilterOptions(): Promise<FilterOptions> {
  const { data } = await rest("rpc/filter_options", [], { method: "POST", body: "{}", headers: { "Content-Type": "application/json" }, next: { revalidate: 3600 } } as RequestInit);
  return data as FilterOptions;
}

/** Adds anonymous visit counts (daily totals). The database re-checks every label; see the analytics migration. */
export async function recordEvents(env: string, events: TrackEvent[]): Promise<void> {
  await rest("rpc/record_events", [], {
    method: "POST",
    body: JSON.stringify({ p_env: env, p_events: events }),
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
  } as RequestInit);
}

/** Filters for the /public-domain crate (all optional). */
export interface PublicDomainQuery {
  kind: "music" | "talk" | "all";
  license: "all" | "pd" | "cc0";
  /** A decade, e.g. 1920. */
  era: number | null;
  /** Only records dated 1926 or earlier (the year of a record can be wrong: it comes from the uploader). */
  upTo1926: boolean;
  page: number;
  perPage: number;
}

/**
 * Records whose source licence is public domain (Public Domain Mark) or CC0, newest added first.
 * Cached for 10 minutes: the crate only grows nightly.
 */
export async function fetchPublicDomain(q: PublicDomainQuery): Promise<{ total: number; items: DigRecord[] }> {
  const params: [string, string][] = [["select", COLUMNS]];
  if (q.license === "pd") params.push(["license_url", "ilike.*publicdomain/mark*"]);
  else if (q.license === "cc0") params.push(["license_url", "ilike.*publicdomain/zero*"]);
  else params.push(["license_url", "ilike.*publicdomain/*"]);
  if (q.kind !== "all") params.push(["kind", `eq.${q.kind}`]);
  if (q.era != null) params.push(["and", `(year.gte.${q.era},year.lte.${q.era + 9})`]);
  if (q.upTo1926) params.push(["year", "lte.1926"], ["year", "gt.0"]);
  params.push(["order", "created_at.desc,id.desc"], ["offset", String((q.page - 1) * q.perPage)], ["limit", String(q.perPage)]);
  const { data, total } = await rest("records", params, { count: true, cache: "no-store" });
  return { total: total ?? 0, items: await hydrateNoEmails(data as Row[]) };
}


// ---- Artist and label pages ------------------------------------------------------------------------------------

type NameColumn = "artist" | "label";
const quoteList = (vals: string[]) => `(${vals.map((v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")})`;

/** Every spelling of a name whose page address is this slug (usually one: "P/N" and "P N" would share "p-n"). */
export async function namesForSlug(column: NameColumn, slug: string): Promise<string[]> {
  if (!slug) return [];
  const { data } = await rest("records", [
    ["select", column],
    [column, `ilike.${slugPattern(slug)}`],
    ["limit", "5000"],
  ], { cache: "no-store" });
  const counts = new Map<string, number>();
  for (const row of data as Record<NameColumn, string | null>[]) {
    const n = row[column];
    if (n && nameSlug(n) === slug) counts.set(n, (counts.get(n) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n); // most records first
}

/** Records by these artists / on these labels, oldest first (up to `limit`), with the total count. */
export async function fetchByNames(column: NameColumn, names: string[], limit = 120): Promise<{ total: number; items: DigRecord[] }> {
  if (!names.length) return { total: 0, items: [] };
  const { data, total } = await rest("records", [
    ["select", COLUMNS],
    [column, `in.${quoteList(names)}`],
    ["order", "year.asc.nullslast,id.asc"],
    ["limit", String(limit)],
  ], { count: true, cache: "no-store" });
  return { total: total ?? 0, items: await hydrateNoEmails(data as Row[]) };
}

/** How many records each artist and label has (for the sitemap). Pages through the whole crate. */
export async function fetchNameCounts(): Promise<{ artists: Map<string, number>; labels: Map<string, number> }> {
  const artists = new Map<string, number>();
  const labels = new Map<string, number>();
  if (!dbConfigured()) return { artists, labels };
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data } = await rest("records", [
      ["select", "artist,label"],
      ["order", "id.asc"],
      ["offset", String(offset)],
      ["limit", String(pageSize)],
    ], { cache: "no-store" });
    const rows = data as { artist: string; label: string | null }[];
    for (const r of rows) {
      artists.set(r.artist, (artists.get(r.artist) ?? 0) + 1);
      if (r.label) labels.set(r.label, (labels.get(r.label) ?? 0) + 1);
    }
    if (rows.length < pageSize) break;
  }
  return { artists, labels };
}
