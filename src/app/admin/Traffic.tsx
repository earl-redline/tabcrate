// Traffic tab: anonymous daily counts from the site (src/lib/analytics.ts, supabase/migrations/20261212_analytics.sql).
// Server-rendered. The page checks is_admin first, and the database function checks it again.
import Link from "next/link";
import { summarizeTraffic, type Breakdown, type TrafficReport, type TrafficSummary } from "@/lib/analytics";
import { userRest } from "@/lib/auth";
import Chart from "./Chart";
import NoCountSwitch from "./NoCountSwitch";

const ENVS = [
  { id: "production", label: "Production", note: "" },
  { id: "preview", label: "Preview builds", note: "Showing preview builds: test traffic, not real visitors." },
  { id: "development", label: "Local", note: "Showing local development: test traffic, not real visitors." },
] as const;
type EnvId = (typeof ENVS)[number]["id"];

const PAGE_NAMES: Record<string, string> = { home: "Home page", record: "Record page" };
const SOURCE_NAMES: Record<string, string> = { youtube: "YouTube", archive: "Internet Archive" };

const num = (n: number) => n.toLocaleString("en-US");
const pct = (share: number | null) => (share === null ? "—" : `${(share * 100).toFixed(1)}%`);
const stamp = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
};

async function loadReport(token: string, env: EnvId): Promise<{ report: TrafficReport | null; setup: boolean }> {
  try {
    const res = await userRest(token, "rpc/analytics_report", {
      method: "POST",
      body: JSON.stringify({ p_days: 30, p_env: env }),
      signal: AbortSignal.timeout(12000),
    });
    if (res.status === 404) return { report: null, setup: true };
    if (!res.ok) return { report: null, setup: false };
    return { report: (await res.json()) as TrafficReport, setup: false };
  } catch {
    return { report: null, setup: false };
  }
}

export default async function Traffic({ token, env }: { token: string; env?: string }) {
  const active = ENVS.find((e) => e.id === env) ?? ENVS[0];
  const { report, setup } = await loadReport(token, active.id);
  const updated = report ? stamp(report.updated) : "";
  return (
    <>
      <div className="cr-head">
        <h1>Traffic</h1>
        <nav className="admin-tabs admin-subtabs" aria-label="Which builds to count">
          {ENVS.map((e) => (
            <Link
              key={e.id}
              href={e.id === "production" ? "/admin?tab=traffic" : `/admin?tab=traffic&env=${e.id}`}
              aria-current={e.id === active.id ? "page" : undefined}
            >
              {e.label}
            </Link>
          ))}
        </nav>
      </div>
      <p>
        Last 30 days, counted anonymously: no cookies, IP addresses or visitor IDs.
        {updated ? ` Updated ${updated}.` : ""}
      </p>
      <NoCountSwitch />
      {active.note && <p className="cr-warn">{active.note}</p>}
      {setup ? (
        <p className="auth-error" role="alert">
          To start counting, run supabase/migrations/20261212_analytics.sql once in the Supabase SQL editor. Until then
          nothing is counted, and visitors notice nothing.
        </p>
      ) : !report ? (
        <p className="auth-error" role="alert">Traffic is temporarily unavailable. Refresh to try again.</p>
      ) : (
        <Summary s={summarizeTraffic(report, new Date())} />
      )}
    </>
  );
}

function Summary({ s }: { s: TrafficSummary }) {
  if (!s.stats.views) return <p>No visits counted in the last 30 days yet.</p>;
  const cards = [
    { label: "Page views", n: s.stats.views, hint: "home and record pages opened" },
    { label: "Plays started", n: s.stats.plays, hint: "a record began to sound" },
    { label: "Dig presses", n: s.stats.digs, hint: "Dig button or space bar" },
    { label: "Shares", n: s.stats.shares, hint: "dig links and record links copied" },
    { label: "Favorites added", n: s.stats.favorites, hint: "by signed-in listeners" },
    { label: "Log-in prompt clicks", n: s.stats.promptClicks, hint: "log in or create an account" },
  ];
  return (
    <>
      <section aria-label="Totals">
        <div className="traffic-stats">
          {cards.map((c) => (
            <div key={c.label}>
              <span>{c.label}</span>
              <strong>{num(c.n)}</strong>
              <small>{c.hint}</small>
            </div>
          ))}
        </div>
        <p>
          Plays per page view: <b>{pct(s.playsPerView)}</b> · Shares per play: <b>{pct(s.sharesPerPlay)}</b>
        </p>
      </section>

      <section aria-label="Home and record pages">
        <h2>Home page vs record pages</h2>
        <p>
          A play counts when sound actually starts, once per record per page view. Opening a page, a blocked autoplay or an
          error never counts.
        </p>
        <div className="cr-scroll" tabIndex={0} role="region" aria-label="Home and record pages">
          <table>
            <thead>
              <tr>
                <th>Page</th>
                <th>Page views</th>
                <th>Plays</th>
                <th>Plays per view</th>
              </tr>
            </thead>
            <tbody>
              {(["home", "record"] as const).map((p) => (
                <tr key={p}>
                  <th scope="row">{PAGE_NAMES[p]}</th>
                  <td>{num(s.byPage[p].views)}</td>
                  <td>{num(s.byPage[p].plays)}</td>
                  <td>{pct(s.byPage[p].playsPerView)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {s.byPage.unlabelledPlays > 0 && (
          <p className="cr-warn">
            {num(s.byPage.unlabelledPlays)} older plays have no page: they were counted before Dec 17, 2026 (home page only,
            and on the older rule that counted a play request, not real sound). Leave them out of the baseline.
          </p>
        )}
      </section>

      <section aria-label="Page views per day">
        <h2>Page views per day</h2>
        <p>The mint line is page views; the gold line is plays started.</p>
        <Chart
          labels={s.chart.map((d) => d.day)}
          series={[
            { name: "page views", color: "#5fe3b8", data: s.chart.map((d) => d.views) },
            { name: "plays started", color: "#f2c14e", data: s.chart.map((d) => d.plays) },
          ]}
          label="Page views and plays started per day, last 30 days"
        />
      </section>

      <section aria-label="Last 14 days">
        <h2>Last 14 days</h2>
        <div className="cr-scroll" tabIndex={0} role="region" aria-label="Daily counts">
          <table>
            <thead>
              <tr>
                <th>Day (UTC)</th>
                <th>Page views</th>
                <th>Plays</th>
                <th>Digs</th>
                <th>Shares</th>
                <th>Log-in clicks</th>
              </tr>
            </thead>
            <tbody>
              {s.days.map((d) => (
                <tr key={d.day}>
                  <th scope="row">{d.day}</th>
                  <td>{num(d.views)}</td>
                  <td>{num(d.plays)}</td>
                  <td>{num(d.digs)}</td>
                  <td>{num(d.shares)}</td>
                  <td>{num(d.promptClicks)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="traffic-cols">
        <section>
          <h2>Where visits came from</h2>
          <p>Share of all page views. Clicks from inside the site are not counted here.</p>
          <BreakdownTable label="Source" rows={s.hosts} />
        </section>
        <section>
          <h2>Tagged links</h2>
          <p>
            Links with <code>?utm_source=…&amp;utm_campaign=…</code>, for example a post you made in a community.
          </p>
          <BreakdownTable label="Campaign" rows={s.campaigns} />
          <BreakdownTable label="Tagged source" rows={s.utmSources} />
        </section>
      </div>

      <section>
        <h2>Pages, listening and the log-in prompt</h2>
        <dl className="traffic-facts">
          <dt>Pages</dt>
          <dd>{listOf(s.pages, PAGE_NAMES) || "Nothing counted yet"}</dd>
          <dt>Listening</dt>
          <dd>{listOf(s.sources, SOURCE_NAMES) || "Nothing counted yet"}</dd>
          <dt>Log-in prompt</dt>
          <dd>
            Shown {num(s.prompt.shown)} · closed without logging in {num(s.prompt.dismissed)} · clicked{" "}
            {num(s.prompt.clicked)}
          </dd>
        </dl>
      </section>
    </>
  );
}

function listOf(rows: Breakdown[], names: Record<string, string>) {
  return rows.map((r) => `${names[r.value] ?? r.value} ${num(r.n)}`).join(" · ");
}

function BreakdownTable({ label, rows }: { label: string; rows: Breakdown[] }) {
  if (!rows.length) return <p>Nothing counted yet.</p>;
  return (
    <div className="cr-scroll" tabIndex={0} role="region" aria-label={label}>
      <table>
        <thead>
          <tr>
            <th>{label}</th>
            <th>Count</th>
            <th>Share</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.value}>
              <th scope="row">{r.value}</th>
              <td>{num(r.n)}</td>
              <td>{pct(r.share)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
