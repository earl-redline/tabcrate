"use client";

// The YouTube player for the current record. Closed by default (see PLAYER_OPEN_BY_DEFAULT);
// the visitor's choice is remembered in their browser. YouTube's rules don't allow playing a
// video with the player hidden, so a closed player means no sound until it's opened.

import { useEffect, useState } from "react";
import { PLAYER_OPEN_BY_DEFAULT } from "@/config/site";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-player-open";

export default function Player({ record }: { record: DigRecord }) {
  const [open, setOpen] = useState(PLAYER_OPEN_BY_DEFAULT);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved !== null) setOpen(saved === "1");
    } catch {
      /* keep the default */
    }
  }, []);

  const toggle = () => {
    setOpen((o) => {
      try {
        localStorage.setItem(STORAGE_KEY, o ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !o;
    });
  };

  if (!record.youtubeId) {
    return (
      <div className="player empty">
        <i>▶</i>
        No video linked to this record yet.
      </div>
    );
  }

  if (!open) {
    return (
      <button className="player empty player-toggle" onClick={toggle} aria-expanded={false}>
        <i>▶</i>
        Open player to listen
      </button>
    );
  }

  return (
    <div className="player">
      <div className="player-bar">
        <span>Now playing on YouTube</span>
        <button className="clear" onClick={toggle} aria-expanded={true}>✕ Close player</button>
      </div>
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(record.youtubeId)}?autoplay=1&rel=0`}
        title={`${record.artist} – ${record.title}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
