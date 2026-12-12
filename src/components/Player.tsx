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
// the <audio> "play" event, or the "playing" state from YouTube's official IFrame Player API attached to our
// visible embed (enablejsapi=1). We only listen to the player's state; nothing about the audio is read.

import { useEffect, useRef, useState } from "react";
import { PLAYER_DEFAULT_MODE, type PlayerMode } from "@/config/site";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-player-mode";
const MODES: PlayerMode[] = ["mini", "full", "off"];

const YT_ORIGIN = "https://www.youtube-nocookie.com";

// Just the parts of YouTube's IFrame Player API we use (https://developers.google.com/youtube/iframe_api_reference).
interface YTPlayerEvent {
  data: number;
  target: { getPlayerState?: () => number };
}
interface YTApi {
  Player: new (
    el: HTMLIFrameElement,
    opts: { host?: string; events: { onReady?: (e: YTPlayerEvent) => void; onStateChange?: (e: YTPlayerEvent) => void } },
  ) => unknown;
}
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Load YouTube's IFrame Player API script once per page. */
let ytApi: Promise<YTApi> | null = null;
function loadYouTubeApi(): Promise<YTApi> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytApi) {
    ytApi = new Promise<YTApi>((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previous?.();
        if (window.YT) resolve(window.YT);
      };
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => {
        ytApi = null; // try again with the next record
        reject(new Error("YouTube API didn't load"));
      };
      document.head.appendChild(script);
    });
  }
  return ytApi;
}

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

  // YouTube: attach YouTube's official IFrame Player API to our embed and watch for "playing" (state 1).
  const youtubeOn = !record.audioUrl && !!record.youtubeId && mode !== "off";
  useEffect(() => {
    if (!youtubeOn) return;
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        const el = frame.current;
        if (cancelled || !el) return;
        new YT.Player(el, {
          host: YT_ORIGIN, // our embed is the privacy-enhanced (youtube-nocookie) player
          events: {
            // Autoplay may already have started before we attached: check once when ready.
            onReady: (e) => {
              if (!cancelled && e.target.getPlayerState?.() === 1) startedRef.current();
            },
            onStateChange: (e) => {
              if (!cancelled && e.data === 1) startedRef.current();
            },
          },
        });
      })
      .catch(() => {
        /* API couldn't load (blocked or offline): the video still plays, it just isn't added to History */
      });
    return () => {
      cancelled = true;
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
