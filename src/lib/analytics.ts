// Anonymous traffic counts for the admin Traffic tab. Pure functions only (no browser or database code), so the
// server route, the browser and the tests follow the same rules. Keep EVENT_RULES in step with analytics_allowed()
// in supabase/migrations/20261212_analytics.sql. See docs/NOTES.md, "Traffic counters".

export const DIM_TYPES = ["page", "host", "utm_source", "campaign", "source", "variant"] as const;
export type DimType = (typeof DIM_TYPES)[number];

type DimRule = readonly string[] | "any";

/** Every event the site may count, and the labels each one may carry. "any" = any cleaned label. */
export const EVENT_RULES = {
  page_view: { page: ["home", "record"], host: "any", utm_source: "any", campaign: "any" },
  // play_started: counted only when sound actually starts (see "Play rules" below). page = where it played,
  // source = which player. Plays counted before Dec 17, 2026 have a source but no page (they were all on home).
  play_started: { page: ["home", "record"], source: ["youtube", "archive"] },
  dig_pressed: {},
  share_dig_copied: {},
  record_link_copied: {},
  favorite_toggled: { variant: ["added", "removed"] },
  preset_used: { variant: ["artist", "label", "like"] },
  login_prompt_shown: {},
  login_prompt_dismissed: {},
  login_prompt_clicked: { variant: ["login", "signup"] },
} satisfies Record<string, Partial<Record<DimType, DimRule>>>;

export type EventName = keyof typeof EVENT_RULES;

export const MAX_EVENTS = 25; // per request
const MAX_DIMS = 6; // per event
const LABEL_MAX = 80;

export interface Dim {
  type: DimType;
  value: string;
}

export interface TrackEvent {
  event: EventName;
  dims: Dim[];
}

export type PageName = "home" | "record";
export type PlayerName = "youtube" | "archive";

// ---- Play rules (shared by the home page and record pages) -----------------------------------------------------
// A play counts once per record per page view, and only when the player reports that sound started
// (YouTube state PLAYING, the audio element's "playing" event). Loading a page, a blocked autoplay or an error never
// reaches this point. A new page view (PageView mounting) starts a fresh list.

/** Remembers which records already counted a play in this page view. */
export function createPlayLog() {
  const seen = new Set<string>();
  return {
    /** True the first time this record plays on this page view; false after that. */
    first(page: PageName, recordId: string): boolean {
      const key = `${page}:${recordId}`;
      if (!recordId || seen.has(key)) return false;
      seen.add(key);
      return true;
    },
    reset() {
      seen.clear();
    },
  };
}

export function playDims(page: PageName, player: PlayerName): Dim[] {
  return [
    { type: "page", value: page },
    { type: "source", value: player },
  ];
}

// ---- "Don't count this browser" (for the owner and testers) ----------------------------------------------------
// A flag in this browser's localStorage only (no cookie, nothing sent anywhere). Set it from /admin (Traffic tab) or
// by opening any page with ?nocount=1; ?nocount=0 turns counting back on.
export const NO_COUNT_KEY = "tabcrate-nocount";

/** What a ?nocount= address asks for: true = stop counting, false = count again, null = nothing asked. */
export function noCountFromSearch(search: string): boolean | null {
  const v = new URLSearchParams(search).get("nocount");
  if (v === "1" || v === "true") return true;
  if (v === "0" || v === "false") return false;
  return null;
}

const has = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);

/** Lower case, spaces become "-", only a-z 0-9 . _ ( ) and "-" are kept, at most 80 characters. */
export function normalizeLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^-a-z0-9._()]/g, "").slice(0, LABEL_MAX);
}

/** The site that sent the visitor ("google.com"), "(direct)" with no referrer, null for a click from this site. */
export function hostFromReferrer(referrer: string, ownHost: string): string | null {
  if (!referrer) return "(direct)";
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "(unknown)";
  }
  if (!host) return "(unknown)";
  if (host === ownHost.toLowerCase().replace(/^www\./, "")) return null;
  return normalizeLabel(host) || "(unknown)";
}

/** Campaign tags from the address, e.g. ?utm_source=reddit&utm_campaign=launch-day. */
export function utmDims(search: string): Dim[] {
  const params = new URLSearchParams(search);
  const dims: Dim[] = [];
  const source = normalizeLabel(params.get("utm_source"));
  const campaign = normalizeLabel(params.get("utm_campaign"));
  if (source) dims.push({ type: "utm_source", value: source });
  if (campaign) dims.push({ type: "campaign", value: campaign });
  return dims;
}

export function pageViewDims(page: PageName, visit: { referrer: string; ownHost: string; search: string }): Dim[] {
  const dims: Dim[] = [{ type: "page", value: page }];
  const host = hostFromReferrer(visit.referrer, visit.ownHost);
  if (host) dims.push({ type: "host", value: host });
  return [...dims, ...utmDims(visit.search)];
}

/** Browsers send an Origin header on POST requests. Requests from another site are ignored (a casual guard, not security). */
export function sameOrigin(origin: string | null, host: string | null): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Keeps only the events and labels the rules allow, and cuts anything over the limits. Everything else is dropped. */
export function sanitizeEvents(raw: unknown): TrackEvent[] {
  const list =
    raw && typeof raw === "object" && Array.isArray((raw as { events?: unknown }).events) ? (raw as { events: unknown[] }).events : [];
  const out: TrackEvent[] = [];
  for (const item of list.slice(0, MAX_EVENTS)) {
    if (!item || typeof item !== "object") continue;
    const name = (item as { event?: unknown }).event;
    if (typeof name !== "string" || !has(EVENT_RULES, name)) continue;
    const event = name as EventName;
    const rules: Partial<Record<DimType, DimRule>> = EVENT_RULES[event];
    const dims: Dim[] = [];
    const rawDims = (item as { dims?: unknown }).dims;
    if (Array.isArray(rawDims)) {
      for (const d of rawDims.slice(0, MAX_DIMS)) {
        if (!d || typeof d !== "object") continue;
        const type = (d as { type?: unknown }).type;
        if (typeof type !== "string" || !has(rules, type)) continue;
        const rule = rules[type as DimType];
        const value = normalizeLabel((d as { value?: unknown }).value);
        if (!value || rule === undefined) continue;
        if (rule !== "any" && !rule.includes(value)) continue;
        dims.push({ type: type as DimType, value });
      }
    }
    out.push({ event, dims });
  }
  return out;
}

/** What the database returns for the Traffic tab (analytics_report() in the migration). */
export interface TrafficReport {
  updated: string;
  days: number;
  env: string;
  totals: Record<string, number>;
  daily: { day: string; event: string; n: number }[];
  breakdowns: { event: string; type: string; value: string; n: number }[];
}

export interface Breakdown {
  value: string;
  n: number;
  /** Share of all counts for that event (null while the event has no counts). */
  share: number | null;
}

export interface TrafficSummary {
  stats: { views: number; plays: number; digs: number; shares: number; favorites: number; promptClicks: number };
  playsPerView: number | null;
  sharesPerPlay: number | null;
  days: { day: string; views: number; plays: number; digs: number; shares: number; promptClicks: number }[];
  /** One point per day for the chart, oldest first, up to the report's window (30 days). */
  chart: { day: string; views: number; plays: number }[];
  hosts: Breakdown[];
  campaigns: Breakdown[];
  utmSources: Breakdown[];
  pages: Breakdown[];
  sources: Breakdown[];
  prompt: { shown: number; dismissed: number; clicked: number };
  /** Home and record pages side by side. "unlabelled" = plays counted before plays carried a page (Dec 17). */
  byPage: {
    home: { views: number; plays: number; playsPerView: number | null };
    record: { views: number; plays: number; playsPerView: number | null };
    unlabelledPlays: number;
  };
}

const DAY_MS = 86400000;

/** Turns the database report into the numbers the Traffic tab shows. Shares and ratios are null, never NaN. */
export function summarizeTraffic(report: TrafficReport, now: Date): TrafficSummary {
  const total = (event: string) => report.totals[event] ?? 0;
  const count = (event: string, type: string, value: string) =>
    report.breakdowns.find((b) => b.event === event && b.type === type && b.value === value)?.n ?? 0;
  const breakdown = (event: string, type: string, limit = 10): Breakdown[] => {
    const base = total(event);
    return report.breakdowns
      .filter((b) => b.event === event && b.type === type)
      .sort((a, b) => b.n - a.n || a.value.localeCompare(b.value))
      .slice(0, limit)
      .map((b) => ({ value: b.value, n: b.n, share: base ? b.n / base : null }));
  };
  const daily = (iso: string, event: string) => report.daily.find((d) => d.day === iso && d.event === event)?.n ?? 0;

  const views = total("page_view");
  const plays = total("play_started");
  const shares = total("share_dig_copied") + total("record_link_copied");
  const promptClicks = total("login_prompt_clicked");

  const days = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(now.getTime() - i * DAY_MS).toISOString().slice(0, 10);
    return {
      day,
      views: daily(day, "page_view"),
      plays: daily(day, "play_started"),
      digs: daily(day, "dig_pressed"),
      shares: daily(day, "share_dig_copied") + daily(day, "record_link_copied"),
      promptClicks: daily(day, "login_prompt_clicked"),
    };
  });

  const chartDays = Math.max(1, Math.min(90, Math.floor(report.days) || 30));
  const chart = Array.from({ length: chartDays }, (_, i) => {
    const day = new Date(now.getTime() - (chartDays - 1 - i) * DAY_MS).toISOString().slice(0, 10);
    return { day, views: daily(day, "page_view"), plays: daily(day, "play_started") };
  });

  const pageRow = (page: PageName) => {
    const v = count("page_view", "page", page);
    const p = count("play_started", "page", page);
    return { views: v, plays: p, playsPerView: v ? p / v : null };
  };
  const home = pageRow("home");
  const record = pageRow("record");

  return {
    byPage: { home, record, unlabelledPlays: Math.max(0, plays - home.plays - record.plays) },
    chart,
    stats: {
      views,
      plays,
      digs: total("dig_pressed"),
      shares,
      favorites: count("favorite_toggled", "variant", "added"),
      promptClicks,
    },
    playsPerView: views ? plays / views : null,
    sharesPerPlay: plays ? shares / plays : null,
    days,
    hosts: breakdown("page_view", "host"),
    campaigns: breakdown("page_view", "campaign"),
    utmSources: breakdown("page_view", "utm_source"),
    pages: breakdown("page_view", "page"),
    sources: breakdown("play_started", "source"),
    prompt: { shown: total("login_prompt_shown"), dismissed: total("login_prompt_dismissed"), clicked: promptClicks },
  };
}
