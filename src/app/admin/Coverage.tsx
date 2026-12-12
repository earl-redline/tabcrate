"use client";

import { useState } from "react";

type Counts = { bpm: number; keys_found: number };
type Segment = Counts & { dimension: string; label: string; total: number; both_count: number };
type Activity = Counts & {
  day: string; provider: string; attempts: number; matched: number; errors: number; retries: number;
};
export type Report = {
  updated: string;
  segments: Segment[];
  providers: (Counts & { label: string; tracks: number })[];
  activity: Activity[];
};

const names: Record<string, string> = {
  acousticbrainz: "AcousticBrainz", getsongbpm: "GetSongBPM", tabcrate: "TabCrate",
  research: "Reviewed web research", user: "Community", musicbrainz: "MusicBrainz",
};
const num = (value: number) => value.toLocaleString("en-US");
const ratio = (value: number, total: number) => total ? 100 * value / total : 0;
const pct = (value: number, total: number) => total ? ratio(value, total).toFixed(1) + "%" : "—";
const missing = (s: Segment) => s.total - s.bpm - s.keys_found + s.both_count;

function Overview({ all }: { all: Segment }) {
  const parts = [
    ["Both", all.both_count, "var(--mint)"],
    ["BPM only", all.bpm - all.both_count, "var(--include)"],
    ["Key only", all.keys_found - all.both_count, "var(--gold)"],
    ["Neither", missing(all), "var(--paint)"],
  ] as const;
  return (
    <section aria-label="All music">
      <div className="cr-stats">
        {([["Music tracks", all.total], ["With BPM", all.bpm], ["With key", all.keys_found],
          ["With both", all.both_count]] as const).map(([label, n], i) => (
          <div key={label}>
            {label}<strong>{i ? pct(n, all.total) : num(n)}</strong>
            <small>{i ? num(n) + " tracks" : num(all.total - all.both_count) + " incomplete"}</small>
          </div>
        ))}
      </div>
      <div className="cr-bar" aria-hidden="true">
        {parts.map(([label,n,color]) => <span key={label} style={{ flex: n, background: color }} />)}
      </div>
      <div className="cr-legend">
        {parts.map(([label,n,color]) => (
          <span key={label}><i style={{ background: color }} />{label} <b>{num(n)}</b></span>
        ))}
      </div>
    </section>
  );
}

function Breakdown({ segments }: { segments: Segment[] }) {
  const [group, setGroup] = useState("source");
  const [sort, setSort] = useState("gaps");
  const rows = segments.filter(s => s.dimension === group);
  if (sort === "gaps") rows.sort((a,b) => (b.total - b.both_count) - (a.total - a.both_count));
  if (sort === "low") rows.sort((a,b) => a.both_count/a.total - b.both_count/b.total);
  return (
    <section>
      <div className="cr-head">
        <h2>Coverage by {group}</h2>
        <select aria-label="Order groups" value={sort} onChange={e => setSort(e.target.value)}>
          <option value="gaps">Most incomplete tracks</option>
          <option value="low">Lowest coverage</option>
          <option value="size">Most tracks</option>
        </select>
      </div>
      <div className="cr-tabs">
        {["Source", "Genre", "Decade"].map(name => (
          <button key={name} aria-pressed={group === name.toLowerCase()}
            onClick={() => setGroup(name.toLowerCase())}>{name}</button>
        ))}
      </div>
      {group === "genre" && <p>Tracks appear once in each of their genres.</p>}
      <small className="cr-mobile">Swipe the table for more columns →</small>
      <div className="cr-scroll" tabIndex={0} role="region" aria-label="Group coverage">
        <table>
          <thead><tr><th>Group</th><th>Tracks</th><th>Both</th><th>BPM</th><th>Key</th><th>Incomplete</th><th>Neither</th></tr></thead>
          <tbody>{rows.map(r => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th><td>{num(r.total)}</td>
              <td><b>{pct(r.both_count,r.total)}</b><span className="cr-meter">
                <i style={{ width: ratio(r.both_count,r.total) + "%" }} /></span></td>
              <td>{pct(r.bpm,r.total)}</td><td>{pct(r.keys_found,r.total)}</td>
              <td>{num(r.total - r.both_count)}</td><td>{num(missing(r))}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function Progress({ activity }: { activity: Activity[] }) {
  const [provider, setProvider] = useState("");
  const rows = activity.filter(r => !provider || r.provider === provider);
  const days = new Map<string, Activity>();
  for (const r of rows) {
    const day = days.get(r.day);
    if (!day) days.set(r.day, { ...r });
    else for (const k of ["attempts","matched","errors","retries","bpm","keys_found"] as const) day[k] += r[k];
  }
  return (
    <section>
      <div className="cr-head">
        <h2>Daily progress · 14 days</h2>
        {activity.length > 0 && <select aria-label="Activity provider" value={provider} onChange={e => setProvider(e.target.value)}>
          <option value="">All providers</option>
          {Array.from(new Set(activity.map(a => a.provider))).map(p =>
            <option key={p} value={p}>{names[p] ?? p}</option>)}
        </select>}
      </div>
      {!activity.length ? <p>No runs reported in the last 14 days. Completed daily jobs will appear here.</p> : <>
        <p>Completed jobs by UTC date. Each provider counts its own attempts. MusicBrainz matches link recordings.
          Other matches add BPM, key or both.</p>
        <div className="cr-scroll" role="region" tabIndex={0} aria-label="Daily activity">
          <table>
            <thead><tr><th>Date</th><th>BPM added</th><th>Keys added</th><th>Attempts</th>
              <th>Matches</th><th>No result</th><th>Errors</th><th>Retries</th></tr></thead>
            <tbody>{Array.from(days.values()).map(r => (
              <tr key={r.day}><th scope="row">{r.day}</th><td>{num(r.bpm)}</td><td>{num(r.keys_found)}</td>
                <td>{num(r.attempts)}</td><td>{num(r.matched)}</td><td>{num(r.attempts-r.matched-r.errors)}</td>
                <td className={r.errors ? "cr-warn" : ""}>{num(r.errors)}</td><td>{num(r.retries)}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p>Errors include unreadable audio, postponed MusicBrainz searches and GetSongBPM request failures.
          Retries count repeat Archive measurements included in attempts. Days without reports are omitted.</p>
      </>}
    </section>
  );
}

export default function Coverage({ report, dialogue }: { report: Report; dialogue: number | null }) {
  const all = report.segments.find(s => s.dimension === "all");
  const music = all?.total ?? 0;
  return <>
    <p>Updated {new Date(report.updated).toISOString().slice(0,16).replace("T"," ")} UTC</p>
    <section aria-label="Catalogue totals">
      <dl className="cr-catalogue">
        <div><dt>Total records</dt><dd>{dialogue === null ? "—" : num(music + dialogue)}</dd></div>
        <div><dt>Music</dt><dd>{num(music)}</dd></div>
        <div><dt>Dialogue</dt><dd>{dialogue === null ? "—" : num(dialogue)}</dd></div>
      </dl>
      {dialogue === null && <p className="cr-warn">Dialogue and total counts are unavailable. Try refreshing.</p>}
    </section>
    <h2>BPM &amp; key coverage</h2>
    <p>Coverage percentages include music only. Dialogue is excluded.</p>
    {all ? <>
      <Overview all={all} />
      <Breakdown segments={report.segments} />
      <section>
        <h2>Current values by provider</h2>
        <p>Each track counts once per provider. Two providers can contribute to the same track.</p>
        {!report.providers.length ? <p>No BPM or key values yet.</p> :
          <div className="cr-scroll" tabIndex={0} role="region" aria-label="Provider totals">
            <table>
              <thead><tr><th>Provider</th><th>Tracks</th><th>BPM</th><th>Key</th></tr></thead>
              <tbody>{report.providers.map(r => (
                <tr key={r.label}><th scope="row">{names[r.label] ?? r.label}</th>
                  <td>{num(r.tracks)}</td><td>{num(r.bpm)}</td><td>{num(r.keys_found)}</td></tr>
              ))}</tbody>
            </table>
          </div>}
      </section>
    </> : <p>No music tracks in the catalogue yet.</p>}
    <Progress activity={report.activity} />
  </>;
}
