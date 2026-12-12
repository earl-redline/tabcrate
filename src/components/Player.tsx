"use client";

// The YouTube player for the current record, in three sizes:
//   "mini" – half size, in place in the deck (the default)
//   "full" – full width
//   "off"  – no player (silent)
// YouTube's rules require a visible player at least 200 pixels tall to play sound,
// so the half-size player never shrinks below that. Default: PLAYER_DEFAULT_MODE in src/config/site.ts.
// Each visitor's choice is remembered in their browser.
//
// onStart fires once when the record actually starts playing (for History), not when it's merely loaded:
// the <audio> "play" event, or YouTube's own player-state message ("playing") from its official embed
// (enablejsapi=1). We only listen to the player; nothing about the audio is read or extracted.

import { useEffect, useRef, useState } from "react";
import { PLAYER_DEFAULT_MODE, type PlayerMode } from "@/config/site";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-player-mode";
const MODES: PlayerMode[] = ["mini", "full", "off"];

const YT_ORIGIN = "https://www.youtube-nocookie.com";

export default function Player({ record, onStart }: { record: DigRecord; onStart?: (r: DigRecord) => void }) {
  const [mode, setMode] = useState<PlayerMode>(PLAYER_DEFAULT_MODE);
  const frame = useRef<HTMLIFrameElement>(null);

  // Report "started playing" once per record shown (a pause and resume doesn't count again).
  const startedFor = useRef<string | null>(null);
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;
  useEffect(() => {
    startedFor.current = null;
  }, [record.id]);
  const started = () => {
    if (startedFor.current === record.id) return;
    startedFor.current = record.id;
    onStartRef.current?.(record);
  };
  const startedRef = useRef(started);
  startedRef.current = started;

  // YouTube: ask the embed to send its state, and watch for "playing" (state 1).
  const youtubeOn = !record.audioUrl && !!record.youtubeId && mode !== "off";
  useEffect(() => {
    if (!youtubeOn) return;
    let heard = false;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YT_ORIGIN || e.source !== frame.current?.contentWindow) return;
      let data: { event?: string; info?: unknown };
      try {
        data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      heard = true;
      const state =
        data?.event === "onStateChange"
          ? data.info
          : data?.event === "infoDelivery" || data?.event === "initialDelivery"
            ? (data.info as { playerState?: number } | null)?.playerState
            : undefined;
      if (state === 1) startedRef.current();
    };
    window.addEventListener("message", onMessage);
    // The embed only starts talking after it hears "listening"; repeat until it answers (as YouTube's own API does).
    let tries = 0;
    const timer = setInterval(() => {
      if (heard || ++tries > 40) return clearInterval(timer);
      frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: "tabcrate", channel: "widget" }), YT_ORIGIN);
    }, 250);
    return () => {
      window.removeEventListener("message", onMessage);
      clearInterval(timer);
    };
  }, [youtubeOn, record.youtubeId, mode]);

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
        <audio key={record.audioUrl} src={record.audioUrl} controls autoPlay preload="none" onPlay={started} />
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
      ref={frame}
      key={record.youtubeId}
      src={`${YT_ORIGIN}/embed/${encodeURIComponent(record.youtubeId)}?autoplay=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(typeof window === "undefined" ? "" : window.location.origin)}`}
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
