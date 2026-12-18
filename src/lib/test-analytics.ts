// Quick self-check for the traffic-count rules. Run with: npx tsx src/lib/test-analytics.ts
import {
  EVENT_RULES,
  createPlayLog,
  noCountFromSearch,
  playDims,
  hostFromReferrer,
  normalizeLabel,
  pageViewDims,
  sameOrigin,
  sanitizeEvents,
  summarizeTraffic,
  utmDims,
  type TrafficReport,
} from "./analytics";

let failures = 0;
const check = (name: string, ok: boolean, detail?: unknown) => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : `  -> ${JSON.stringify(detail)}`}`);
  if (!ok) failures++;
};
const own = "tabcrate.vercel.app";

// Labels: lower case, spaces become "-", junk removed, capped.
check("label: spaces become hyphens, case folded", normalizeLabel("  Reddit Launch! ") === "reddit-launch", normalizeLabel("  Reddit Launch! "));
check("label: accents dropped", normalizeLabel("Café Ünï") === "caf-n", normalizeLabel("Café Ünï"));
check("label: dots, underscores and brackets kept", normalizeLabel("Some.Name_(v2)") === "some.name_(v2)", normalizeLabel("Some.Name_(v2)"));
check("label: capped at 80 characters", normalizeLabel("a".repeat(120)).length === 80);
check("label: non-text is empty", normalizeLabel(42) === "" && normalizeLabel(null) === "");

// Where a visit came from.
check("host: no referrer = direct", hostFromReferrer("", own) === "(direct)");
check("host: www dropped, case folded", hostFromReferrer("https://www.Google.com/search?q=x", own) === "google.com");
check("host: a click from this site is not a source", hostFromReferrer("https://tabcrate.vercel.app/r/12", own) === null);
check("host: this site with www is still internal", hostFromReferrer("https://www.tabcrate.vercel.app/", own) === null);
check("host: junk referrer = unknown", hostFromReferrer("not a url", own) === "(unknown)");

// Campaign tags.
check(
  "utm: source and campaign read and cleaned",
  JSON.stringify(utmDims("?utm_source=Reddit&utm_campaign=Launch%20Day")) ===
    JSON.stringify([
      { type: "utm_source", value: "reddit" },
      { type: "campaign", value: "launch-day" },
    ]),
  utmDims("?utm_source=Reddit&utm_campaign=Launch%20Day"),
);
check("utm: no tags = nothing", utmDims("?genre=House").length === 0);

// Page views carry the page, the source and any tags (at most four labels).
check(
  "page view: page, source and campaign",
  JSON.stringify(pageViewDims("record", { referrer: "https://google.com/", ownHost: own, search: "?utm_campaign=x" })) ===
    JSON.stringify([
      { type: "page", value: "record" },
      { type: "host", value: "google.com" },
      { type: "campaign", value: "x" },
    ]),
  pageViewDims("record", { referrer: "https://google.com/", ownHost: own, search: "?utm_campaign=x" }),
);
check(
  "page view: a click from inside the site has no source",
  pageViewDims("home", { referrer: "https://tabcrate.vercel.app/r/1", ownHost: own, search: "" }).every((d) => d.type !== "host"),
);

// Same-site requests only.
check("origin: same site allowed", sameOrigin("https://tabcrate.vercel.app", "tabcrate.vercel.app"));
check("origin: no origin header allowed", sameOrigin(null, "tabcrate.vercel.app"));
check("origin: local port matches", sameOrigin("http://localhost:3000", "localhost:3000"));
check("origin: another site refused", !sameOrigin("https://example.com", "tabcrate.vercel.app"));
check("origin: malformed origin refused", !sameOrigin("nonsense", "tabcrate.vercel.app"));

// Incoming events: known events and allowed labels only.
const clean = sanitizeEvents({
  events: [
    {
      event: "page_view",
      dims: [
        { type: "page", value: "home" },
        { type: "host", value: "WWW.Google.com" },
        { type: "page", value: "admin" },
        { type: "user", value: "abc" },
      ],
    },
    { event: "hack", dims: [] },
    { event: "toString", dims: [] },
    {
      event: "favorite_toggled",
      dims: [
        { type: "variant", value: "bogus" },
        { type: "variant", value: "added" },
      ],
    },
    {
      event: "play_started",
      dims: [
        { type: "source", value: "soundcloud" },
        { type: "source", value: "YouTube" },
      ],
    },
    { event: "dig_pressed" },
    { event: "page_view", dims: [{ type: "constructor", value: "x" }, { type: "campaign", value: "" }] },
  ],
});
check(
  "events: unknown events dropped (including inherited names)",
  clean.map((e) => e.event).join() === "page_view,favorite_toggled,play_started,dig_pressed,page_view",
  clean.map((e) => e.event),
);
check(
  "labels: allowed ones kept, the rest dropped",
  JSON.stringify(clean[0].dims) === JSON.stringify([{ type: "page", value: "home" }, { type: "host", value: "www.google.com" }]),
  clean[0].dims,
);
check("labels: only the allowed variant kept", JSON.stringify(clean[1].dims) === JSON.stringify([{ type: "variant", value: "added" }]), clean[1].dims);
check("labels: source is matched after cleaning", JSON.stringify(clean[2].dims) === JSON.stringify([{ type: "source", value: "youtube" }]), clean[2].dims);
check("labels: empty or unknown label types dropped", clean[4].dims.length === 0, clean[4].dims);
check("events: an event without labels is still counted", clean[3].event === "dig_pressed" && clean[3].dims.length === 0);
check("limits: at most 25 events per request", sanitizeEvents({ events: Array.from({ length: 40 }, () => ({ event: "dig_pressed" })) }).length === 25);
check(
  "limits: at most 6 labels per event",
  sanitizeEvents({ events: [{ event: "page_view", dims: Array.from({ length: 10 }, () => ({ type: "host", value: "a.com" })) }] })[0].dims.length === 6,
);
check("junk: non-object input gives nothing", sanitizeEvents("x").length === 0 && sanitizeEvents(null).length === 0 && sanitizeEvents({ events: "x" }).length === 0);
check("junk: labels that are not a list are ignored", sanitizeEvents({ events: [{ event: "page_view", dims: "page" }] })[0].dims.length === 0);
check("rules: ten events are known", Object.keys(EVENT_RULES).length === 10);

// The Traffic tab's numbers.
const report: TrafficReport = {
  updated: "2026-12-12T10:00:00+00:00",
  days: 30,
  env: "production",
  totals: {
    page_view: 200,
    play_started: 50,
    dig_pressed: 120,
    share_dig_copied: 6,
    record_link_copied: 2,
    favorite_toggled: 9,
    login_prompt_shown: 14,
    login_prompt_dismissed: 10,
    login_prompt_clicked: 3,
  },
  daily: [
    { day: "2026-12-12", event: "page_view", n: 40 },
    { day: "2026-12-12", event: "play_started", n: 12 },
    { day: "2026-12-11", event: "page_view", n: 160 },
    { day: "2026-12-11", event: "dig_pressed", n: 120 },
  ],
  breakdowns: [
    { event: "page_view", type: "host", value: "google.com", n: 90 },
    { event: "page_view", type: "host", value: "(direct)", n: 80 },
    { event: "page_view", type: "host", value: "reddit.com", n: 20 },
    { event: "page_view", type: "campaign", value: "reddit-launch", n: 15 },
    { event: "page_view", type: "page", value: "home", n: 150 },
    { event: "page_view", type: "page", value: "record", n: 50 },
    { event: "play_started", type: "source", value: "youtube", n: 40 },
    { event: "play_started", type: "source", value: "archive", n: 10 },
    { event: "favorite_toggled", type: "variant", value: "added", n: 7 },
    { event: "favorite_toggled", type: "variant", value: "removed", n: 2 },
  ],
};
const s = summarizeTraffic(report, new Date("2026-12-12T12:00:00Z"));
check(
  "summary: stat cards add up (shares = dig + record links)",
  s.stats.views === 200 && s.stats.plays === 50 && s.stats.digs === 120 && s.stats.shares === 8 && s.stats.favorites === 7 && s.stats.promptClicks === 3,
  s.stats,
);
check("summary: ratios", s.playsPerView === 0.25 && s.sharesPerPlay === 0.16, { p: s.playsPerView, sp: s.sharesPerPlay });
check(
  "summary: 14 days, newest first, empty days filled with zero",
  s.days.length === 14 && s.days[0].day === "2026-12-12" && s.days[0].views === 40 && s.days[1].views === 160 && s.days[2].views === 0 && s.days[13].day === "2026-11-29",
  s.days.map((d) => d.day).join(),
);
check("summary: sources sorted, share of page views", s.hosts[0].value === "google.com" && s.hosts[0].share === 90 / 200, s.hosts);
check("summary: campaigns listed", s.campaigns[0].value === "reddit-launch" && s.campaigns[0].n === 15, s.campaigns);
check("summary: pages and listening", s.pages[0].value === "home" && s.sources[0].share === 40 / 50, { pages: s.pages, sources: s.sources });
check("summary: log-in prompt funnel", s.prompt.shown === 14 && s.prompt.dismissed === 10 && s.prompt.clicked === 3, s.prompt);
check(
  "summary: chart covers the whole window, oldest first",
  s.chart.length === 30 && s.chart[0].day === "2026-11-13" && s.chart[29].day === "2026-12-12" && s.chart[29].views === 40 && s.chart[28].views === 160 && s.chart[0].views === 0,
  s.chart.map((d) => d.day).join(),
);

const empty = summarizeTraffic(
  { updated: "", days: 30, env: "production", totals: {}, daily: [], breakdowns: [] },
  new Date("2026-12-12T12:00:00Z"),
);
check(
  "summary: no counts yet gives zeros, not NaN",
  empty.stats.views === 0 &&
    empty.playsPerView === null &&
    empty.sharesPerPlay === null &&
    empty.hosts.length === 0 &&
    empty.chart.length === 30 &&
    empty.chart.every((d) => d.views === 0 && d.plays === 0),
  empty,
);

// Play rules: once per record per page view, labelled with page and player.
const log = createPlayLog();
check(
  "plays: first start of a record counts, repeats in the same page view don't",
  log.first("home", "12") && !log.first("home", "12") && log.first("home", "13"),
);
check("plays: the same record on a record page is a separate page", log.first("record", "12"));
log.reset();
check("plays: a new page view starts fresh", log.first("home", "12"));
check("plays: no record id, no count", !log.first("home", ""));
const playEvent = sanitizeEvents({ events: [{ event: "play_started", dims: playDims("record", "archive") }] })[0];
check(
  "plays: page and player labels both kept",
  JSON.stringify(playEvent.dims) === JSON.stringify([{ type: "page", value: "record" }, { type: "source", value: "archive" }]),
  playEvent.dims,
);
check(
  "plays: other pages are dropped",
  sanitizeEvents({ events: [{ event: "play_started", dims: [{ type: "page", value: "admin" }] }] })[0].dims.length === 0,
);
check(
  "labels: page is still only for page views and plays",
  sanitizeEvents({ events: [{ event: "dig_pressed", dims: [{ type: "page", value: "home" }] }] })[0].dims.length === 0,
);

// "Don't count this browser" links.
check(
  "nocount: ?nocount=1 turns counting off, 0 turns it on, anything else asks nothing",
  noCountFromSearch("?nocount=1") === true &&
    noCountFromSearch("?a=b&nocount=true") === true &&
    noCountFromSearch("?nocount=0") === false &&
    noCountFromSearch("?nocount=false") === false &&
    noCountFromSearch("?nocount=maybe") === null &&
    noCountFromSearch("") === null,
);

// Home and record pages reported separately (older plays without a page stay "unlabelled").
const split = summarizeTraffic(
  {
    ...report,
    breakdowns: [
      ...report.breakdowns,
      { event: "play_started", type: "page", value: "home", n: 30 },
      { event: "play_started", type: "page", value: "record", n: 5 },
    ],
  },
  new Date("2026-12-12T12:00:00Z"),
);
check(
  "summary: home and record side by side",
  split.byPage.home.views === 150 && split.byPage.home.plays === 30 && split.byPage.home.playsPerView === 0.2 &&
    split.byPage.record.views === 50 && split.byPage.record.plays === 5 && split.byPage.record.playsPerView === 0.1 &&
    split.byPage.unlabelledPlays === 15,
  split.byPage,
);
check(
  "summary: no page views on a page gives null, not NaN",
  empty.byPage.record.playsPerView === null && empty.byPage.unlabelledPlays === 0,
  empty.byPage,
);

if (failures) {
  console.log(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log("\nAll checks passed");
