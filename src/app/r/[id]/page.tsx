// /r/[id]: a public page for one record, so links shared outside TabCrate open something useful.
// No account needed. Favorites, history and suggestions live on the digger.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import ClearancePanel from "@/components/ClearancePanel";
import { cratesForRecord } from "@/config/crates";
import { artistPath, isGenericArtist, isGenericLabel, labelPath } from "@/lib/names";
import PageView from "@/components/PageView";
import { dbConfigured, fetchRecordById } from "@/lib/db";
import { camelotLabel, keyColor, keyName } from "@/lib/music";
import { availablePresets, presetFor, type PresetId } from "@/lib/query";
import { absoluteUrl, robotsFor } from "@/lib/seo";
import { sourceNote } from "@/lib/sources";
import type { DigRecord, SampleLink } from "@/lib/types";
import { digStateToQuery } from "@/lib/urlState";

export const dynamic = "force-dynamic";

const PRESET_LABELS: Record<PresetId, string> = {
  artist: "More from this artist",
  label: "More from this label",
  like: "More like this",
};

async function getRecord(id: string): Promise<DigRecord | null> {
  if (!dbConfigured()) return null;
  // Single-record fetch: keeps rights-holder emails for the server-rendered clearance panel.
  return fetchRecordById(id);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const r = await getRecord(id);
  if (!r) return { title: "Record not found", robots: robotsFor(false) };
  const facts = [r.year ? String(r.year) : null, r.genre || null, r.bpm != null ? `${r.bpm} BPM` : null, keyName(r.key)];
  const description = `${r.artist} – ${r.title}. ${facts.filter(Boolean).join(" · ")}. Listen, see its samples and clearance contacts on TabCrate Dig.`;
  return {
    title: `${r.artist} – ${r.title}`,
    description,
    alternates: { canonical: `/r/${r.id}` },
    robots: robotsFor(Boolean(r.youtubeId || r.audioUrl)),
    openGraph: { title: `${r.artist} – ${r.title}`, description, type: "music.song", url: `/r/${r.id}`, siteName: "TabCrate Dig" },
  };
}

function structuredData(r: DigRecord) {
  return {
    "@context": "https://schema.org",
    "@type": "MusicRecording",
    name: r.title,
    byArtist: { "@type": "MusicGroup", name: r.artist },
    url: absoluteUrl(`/r/${r.id}`),
    ...(r.year > 0 ? { datePublished: String(r.year) } : {}),
    ...(r.genre ? { genre: r.genre } : {}),
  };
}

function SampleList({ label, items }: { label: string; items: SampleLink[] }) {
  return (
    <div>
      <h4>{label}</h4>
      <ul>
        {items.map((s) => (
          <li key={s.mbid}>
            <a
              href={`https://www.whosampled.com/search/?q=${encodeURIComponent(`${s.artist} ${s.title}`.trim())}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Look it up on WhoSampled"
            >
              {s.title || "Untitled"}
              {s.artist && <span className="by"> – {s.artist}</span>} ↗
            </a>
            <a
              className="mb"
              href={`https://musicbrainz.org/recording/${s.mbid}`}
              target="_blank"
              rel="noopener noreferrer"
              title="Open on MusicBrainz"
            >
              MB
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getRecord(id);
  if (!r) notFound();

  const kn = keyName(r.key);
  const presets = availablePresets(r);
  const presetHref = (p: PresetId) => {
    const preset = presetFor(r, p);
    if (!preset) return null;
    const q = digStateToQuery({ section: preset.section, sort: "random", seed: Math.random(), filters: preset.filters });
    return q ? `/?${q}` : "/";
  };
  const listenLink = r.archiveItem
    ? `https://archive.org/details/${encodeURIComponent(r.archiveItem)}`
    : r.youtubeId
      ? `https://www.youtube.com/watch?v=${encodeURIComponent(r.youtubeId)}`
      : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${r.artist} ${r.title}`)}`;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData(r)).replace(/</g, "\\u003c") }}
      />
      <header className="site-header">
        <Link href="/" className="logo">Tab<span>Crate</span></Link>
        <div className="tag">Dig smarter: stack every filter, or use one</div>
        <div className="header-right">
          <Link className="btn ghost" href="/">Dig the crate</Link>
        </div>
      </header>
      <main className="record-page" style={{ "--kc": keyColor(r.key) } as CSSProperties}>
        <PageView page="record" />
        <div className="now">{r.kind === "talk" ? "Voice record" : "Record"}</div>
        <h1 className="title">{r.title}</h1>
        <div className="artist">
          {isGenericArtist(r.artist) ? r.artist : <Link href={artistPath(r.artist)} className="name-link">{r.artist}</Link>}
        </div>
        <div className="meta">
          {r.isCover && <span className="pill cover" title="A cover of someone else's song">Cover</span>}
          {r.year > 0 && <span className="pill">{r.year}</span>}
          <span className="pill">{r.genre}</span>
          {r.styles.map((s) => (
            <span className="pill" key={s}>{s}</span>
          ))}
          <span className="pill">{r.region}</span>
          {isGenericLabel(r.label) ? (
            <span className="pill">{r.label}</span>
          ) : (
            <Link className="pill name-link" href={labelPath(r.label)} title={`More on ${r.label}`}>{r.label}</Link>
          )}
          {r.themes.map((t) => (
            <span className="pill theme" key={t}>{t}</span>
          ))}
        </div>
        <div className="src">
          Pulled from <b>{r.source}</b>
        </div>
        {r.kind === "music" && (
          <div className="stats">
            <div className={`stat${r.bpm == null ? " unknown" : ""}`}>
              <b>{r.bpm ?? "?"}</b>
              <span>{r.bpm == null ? "BPM unknown" : "BPM"}</span>
            </div>
            <div className={`stat${kn == null ? " unknown" : ""}`}>
              <b>{kn ?? "?"}</b>
              <span>{kn == null || !r.key ? "Key unknown" : `${r.key.mode === "maj" ? "Major" : "Minor"} · ${camelotLabel(r.key)}`}</span>
            </div>
          </div>
        )}
        {r.kind === "music" && (r.bpmSource || r.keySource) && <div className="stat-source">{sourceNote(r.bpmSource, r.keySource)}</div>}

        {r.audioUrl ? (
          <div className="player audio">
            <div className="player-bar">
              <span>Listen · audio from Internet Archive</span>
            </div>
            <audio src={r.audioUrl} controls preload="none" />
          </div>
        ) : r.youtubeId ? (
          <div className="player">
            <div className="player-bar">
              <span>Listen on YouTube</span>
            </div>
            <iframe
              src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(r.youtubeId)}?rel=0`}
              title={`${r.artist} – ${r.title}`}
              allow="encrypted-media; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <div className="player empty">
            <i>▶</i>
            <span>No video linked to this record yet.</span>
          </div>
        )}

        <div className="btns record-actions">
          <a className="btn ghost" href={listenLink} target="_blank" rel="noopener noreferrer">
            {r.archiveItem ? "Open on Internet Archive ↗" : "Open on YouTube ↗"}
          </a>
          {presets.map((p) => {
            const href = presetHref(p);
            if (!href) return null;
            const label = p === "artist" && r.kind === "talk" ? "More from this speaker" : PRESET_LABELS[p];
            return (
              <Link key={p} className="btn ghost" href={href}>{label}</Link>
            );
          })}
        </div>

        {(r.samples.length > 0 || r.sampledBy.length > 0) && (
          <div className="sample-links">
            {r.samples.length > 0 && <SampleList label="Samples" items={r.samples} />}
            {r.sampledBy.length > 0 && <SampleList label="Sampled by" items={r.sampledBy} />}
            <p className="note">
              Lists from MusicBrainz, a community database, so they may be incomplete. Click a song to look it up on
              WhoSampled.
            </p>
          </div>
        )}

        <ClearancePanel record={r} />

        {cratesForRecord(r).length > 0 && (
          <div className="record-crates">
            <h2>In these crates</h2>
            <div className="chips">
              {cratesForRecord(r).map((c) => (
                <Link key={c.slug} href={`/crates/${c.slug}`} className="chip">{c.name}</Link>
              ))}
            </div>
          </div>
        )}

        <p className="tag record-cta">
          <Link href="/">Open the crate</Link> to dig by genre, key, BPM, era and more.
        </p>
      </main>
    </>
  );
}
