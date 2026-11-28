"use client";

// The YouTube player for the current record, in three sizes:
//   "mini" – half size, in place in the deck (the default)
//   "full" – full width
//   "off"  – no player (silent)
// YouTube's rules require a visible player at least 200 pixels tall to play sound,
// so the half-size player never shrinks below that. Default: PLAYER_DEFAULT_MODE in src/config/site.ts.
// Each visitor's choice is remembered in their browser.

import { useEffect, useState } from "react";
import { PLAYER_DEFAULT_MODE, type PlayerMode } from "@/config/site";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-player-mode";
const MODES: PlayerMode[] = ["mini", "full", "off"];

export default function Player({ record }: { record: DigRecord }) {
  const [mode, setMode] = useState<PlayerMode>(PLAYER_DEFAULT_MODE);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as PlayerMode | null;
      if (saved && MODES.includes(saved)) setMode(saved);
    } catch {
      /* keep the default */
    }
  }, []);

  const choose = (m: PlayerMode) => {
    setMode(m);
    try {
      localStorage.setItem(STORAGE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  // Internet Archive records: plain audio, no video (public domain / CC BY files we may play directly).
  if (record.audioUrl) {
    return (
      <div className="player audio">
        <div className="player-bar">
          <span>Now playing from Internet Archive · audio only</span>
        </div>
        <audio key={record.audioUrl} src={record.audioUrl} controls autoPlay preload="none" />
      </div>
    );
  }

  if (!record.youtubeId) {
    return (
      <div className="player empty">
        <i>▶</i>
        No video linked to this record yet.
      </div>
    );
  }

  const controls = (
    <div className="player-modes" role="group" aria-label="Player size">
      {mode !== "mini" && <button className="clear" onClick={() => choose("mini")}>Smaller</button>}
      {mode !== "full" && <button className="clear" onClick={() => choose("full")}>Bigger</button>}
      {mode !== "off" && <button className="clear" onClick={() => choose("off")}>✕ Close</button>}
    </div>
  );

  if (mode === "off") {
    return (
      <div className="player empty player-off">
        <i>▶</i>
        <span>Player closed: open it to listen.</span>
        {controls}
      </div>
    );
  }

  const iframe = (
    <iframe
      key={record.youtubeId}
      src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(record.youtubeId)}?autoplay=1&rel=0`}
      title={`${record.artist} – ${record.title}`}
      allow="autoplay; encrypted-media; picture-in-picture"
      allowFullScreen
    />
  );

  return (
    <div className={`player${mode === "mini" ? " half" : ""}`}>
      <div className="player-bar">
        <span>Now playing on YouTube</span>
        {controls}
      </div>
      {iframe}
    </div>
  );
}
