"use client";

// The YouTube player for the current record, in three sizes:
//   "mini" – a small player docked in the corner (sound plays, stays visible while you scroll)
//   "full" – a big player in the deck
//   "off"  – no player (silent)
// YouTube's rules require a visible player of at least 200×200 pixels to play sound,
// so "mini" is the smallest way to listen. Default: PLAYER_DEFAULT_MODE in src/config/site.ts.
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
      {mode !== "mini" && <button className="clear" onClick={() => choose("mini")}>Small player</button>}
      {mode !== "full" && <button className="clear" onClick={() => choose("full")}>Big player</button>}
      {mode !== "off" && <button className="clear" onClick={() => choose("off")}>✕ Close</button>}
    </div>
  );

  if (mode === "off") {
    return (
      <div className="player empty player-off">
        <i>▶</i>
        <span>Player closed. Open it to listen.</span>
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

  if (mode === "mini") {
    return (
      <>
        <div className="player empty player-off">
          <i>♪</i>
          <span>Playing in the small player (bottom corner).</span>
          {controls}
        </div>
        <div className="mini-player" role="region" aria-label="Small player">
          <div className="player-bar">
            <span className="mini-title">{record.title}</span>
            <button className="clear" onClick={() => choose("full")} title="Big player">⤢</button>
            <button className="clear" onClick={() => choose("off")} title="Close player">✕</button>
          </div>
          {iframe}
        </div>
      </>
    );
  }

  return (
    <div className="player">
      <div className="player-bar">
        <span>Now playing on YouTube</span>
        {controls}
      </div>
      {iframe}
    </div>
  );
}
