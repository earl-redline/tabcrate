"use client";

// The deck: turntable on the left, the current record's details and buttons on the right.

import { useRef, useState } from "react";
import { camelotLabel, keyName } from "@/lib/music";
import { artistPath, isGenericArtist, isGenericLabel, labelPath } from "@/lib/names";
import { availablePresets, type PresetId } from "@/lib/query";
import { reportLink } from "@/lib/report";
import { sourceNote } from "@/lib/sources";
import { track } from "@/lib/track";
import type { DigRecord, SampleLink } from "@/lib/types";
import ClearancePanel from "./ClearancePanel";
import SuggestFix from "./SuggestFix";
import Player from "./Player";
import Turntable, { deckVars } from "./Turntable";

const archiveLink = (r: DigRecord) => (r.archiveItem ? `https://archive.org/details/${encodeURIComponent(r.archiveItem)}` : null);

const youtubeLink = (r: DigRecord) =>
  archiveLink(r) ??
  (r.youtubeId
    ? `https://www.youtube.com/watch?v=${encodeURIComponent(r.youtubeId)}`
    : `https://www.youtube.com/results?search_query=${encodeURIComponent(`${r.artist} ${r.title}`)}`);

interface Props {
  record: DigRecord | null;
  isFavorite: boolean;
  canGoBack: boolean;
  /** Whether there's an account (favorites and suggestions need one). */
  signedIn: boolean;
  /** Offer to log in when a signed-out visitor tries a personal feature. */
  onNeedAccount: () => void;
  onDig: () => void;
  onBack: () => void;
  onToggleFavorite: () => void;
  /** The record actually started playing (for History). */
  onStart: (r: DigRecord) => void;
  /** Replace the filters with a "More from this…" / "More like this" preset. */
  onPreset: (r: DigRecord, id: PresetId) => void;
}

/** Small menu: More from this artist / label, More like this (dialogue: speaker / label only). */
function MoreMenu({ record: r, onPreset }: { record: DigRecord; onPreset: Props["onPreset"] }) {
  const box = useRef<HTMLDetailsElement>(null);
  const can = new Set(availablePresets(r));
  const talk = r.kind === "talk";
  const items: { id: PresetId; label: string; hint: string }[] = [
    { id: "artist", label: talk ? "More from this speaker" : "More from this artist", hint: r.artist },
    { id: "label", label: "More from this label", hint: can.has("label") ? r.label : "label unknown" },
  ];
  if (!talk) items.push({ id: "like", label: "More like this", hint: "same style, ±5 years, compatible key, BPM ±6%" });
  return (
    <details className="more-menu" ref={box}>
      <summary>More like this ▾</summary>
      <div className="more-list" role="menu">
        {items.map((it) => (
          <button
            key={it.id}
            role="menuitem"
            disabled={!can.has(it.id)}
            onClick={() => {
              if (box.current) box.current.open = false;
              onPreset(r, it.id);
            }}
          >
            {it.label}
            <small>{it.hint}</small>
          </button>
        ))}
        <p className="note">Replaces your filters; you can tweak or clear them in the filter rail.</p>
      </div>
    </details>
  );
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

export default function NowPlaying({ record: r, isFavorite, canGoBack, signedIn, onNeedAccount, onDig, onBack, onToggleFavorite, onStart, onPreset }: Props) {
  const [copyLabel, setCopyLabel] = useState("Copy link");

  async function copy() {
    if (!r) return;
    try {
      // The TabCrate page for this record (it can be opened without an account).
      await navigator.clipboard.writeText(`${window.location.origin}/r/${encodeURIComponent(r.id)}`);
      track("record_link_copied");
      setCopyLabel("Copied ✓");
    } catch {
      setCopyLabel("Couldn't copy");
    }
    setTimeout(() => setCopyLabel("Copy link"), 1600);
  }

  if (!r) {
    return (
      <section className="deck" style={deckVars(null)} aria-live="polite">
        <Turntable record={null} />
        <div>
          <div className="now sticker">Nothing spinning yet</div>
          <div className="title">Set your filters, then dig.</div>
          <p className="tag">
            Filters stack: pick a genre, major or minor, a key and a BPM range together, or use any one alone. Keys:
            Space digs, B goes back, F favorites, S jumps to the filters, ? shows them all.
          </p>
          <div className="btns">
            <button className="btn dig" onClick={onDig}>Dig</button>
          </div>
        </div>
      </section>
    );
  }

  const kn = keyName(r.key);
  return (
    <section className="deck" style={deckVars(r)} aria-live="polite">
      <Turntable record={r} />
      <div>
        <div className="now">Now spinning</div>
        <div className="title">{r.title}</div>
        {/* Artist and label link to their pages, in a new tab so the dig keeps playing here. */}
        <div className="artist">
          {isGenericArtist(r.artist) ? (
            r.artist
          ) : (
            <a href={artistPath(r.artist)} target="_blank" rel="noopener" className="name-link" title={`All records by ${r.artist} (new tab)`}>
              {r.artist}
            </a>
          )}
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
            <a className="pill name-link" href={labelPath(r.label)} target="_blank" rel="noopener" title={`All records on ${r.label} (new tab)`}>
              {r.label}
            </a>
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
        {r.kind === "music" && (r.bpmSource || r.keySource) && (
          <div className="stat-source">{sourceNote(r.bpmSource, r.keySource)}</div>
        )}
        {r.kind === "music" && (signedIn ? (
          <SuggestFix key={r.id} record={r} />
        ) : (
          <button type="button" className="suggest-link" onClick={onNeedAccount}>
            ✎ Suggest a BPM/key correction
          </button>
        ))}
        <div className="btns">
          <button className="btn ghost" onClick={onBack} disabled={!canGoBack} title={canGoBack ? "Back to the last record" : "You can go back one record after digging"}>
            ⟲ Back
          </button>
          <button className="btn dig" onClick={onDig}>Dig</button>
          <button className={`btn ghost${isFavorite ? " fav" : ""}`} onClick={onToggleFavorite} aria-pressed={isFavorite}>
            {isFavorite ? "♥ Favorited" : "♡ Favorite"}
          </button>
          <a className="btn ghost" href={youtubeLink(r)} target="_blank" rel="noopener noreferrer">
            {r.archiveItem ? "Open on Internet Archive ↗" : "Listen on YouTube ↗"}
          </a>
          <button className="btn ghost" onClick={copy}>{copyLabel}</button>
        </div>
        <MoreMenu record={r} onPreset={onPreset} />
        <Player record={r} onStart={onStart} />
        <a className="report" href={reportLink(r)} title="Email us about this record">
          ⚑ Report a problem with this record
        </a>
        {r.kind === "music" && (
          <a
            className="report"
            href={`https://www.whosampled.com/search/?q=${encodeURIComponent(`${r.artist} ${r.title}`)}`}
            target="_blank"
            rel="noopener noreferrer"
            title="See what this record samples and who sampled it"
          >
            ↺ Samples &amp; who sampled it: look it up on WhoSampled ↗
          </a>
        )}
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
        <ClearancePanel key={r.id} record={r} lazyEmails />
      </div>
    </section>
  );
}
