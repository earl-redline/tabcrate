"use client";

// The player for the current record, in three sizes:
//   "mini" – half size, in place in the deck (the default)
//   "full" – full width
//   "off"  – no player (silent)
// YouTube's rules require a visible player at least 200 pixels tall to play sound,
// so the half-size player never shrinks below that. Default: PLAYER_DEFAULT_MODE in src/config/site.ts.
// Each visitor's choice is remembered in their browser.
//
// Instant play: ONE YouTube player and ONE audio element live for the whole visit. Pressing Dig (or Back, a
// queue/History entry, the space bar) calls startPlayback() right inside that click or key press, which tells the
// existing player to load and play the next record. Browsers, phones especially, only allow sound to start from a
// tap or click, and only on a player that already exists, so building a new player per record (what we did
// before) got blocked. Limits that remain: an iPhone/iPad needs one tap on the very first YouTube video of a visit;
// after that every dig plays by itself. Internet Archive audio plays straight away everywhere.
//
// onStart fires once when the record actually starts sounding (for History and the play counter), not when it's
// merely loaded or asked to play: the audio "playing" event (not "play", which fires even if loading then fails),
// or the PLAYING state from YouTube's official IFrame Player API. A blocked autoplay or an error never fires it. We only listen to the
// player's state; nothing about the audio is read. The YouTube player is never hidden while it plays: switching
// to an audio-only record or closing the player stops it first.

import { useEffect, useRef, useState } from "react";
import { PLAYER_DEFAULT_MODE, type PlayerMode } from "@/config/site";
import type { DigRecord } from "@/lib/types";

const STORAGE_KEY = "tabcrate-player-mode";
const MODES: PlayerMode[] = ["mini", "full", "off"];

const YT_ORIGIN = "https://www.youtube-nocookie.com";

// Just the parts of YouTube's IFrame Player API we use (https://developers.google.com/youtube/iframe_api_reference).
interface YTPlayer {
  loadVideoById: (id: string) => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  getPlayerState?: () => number;
  destroy?: () => void;
}
interface YTPlayerEvent {
  data: number;
  target: YTPlayer;
}
export const YT_PLAYING = 1; // YouTube's PlayerState.PLAYING

export interface YTApi {
  Player: new (
    el: HTMLElement,
    opts: {
      host?: string;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events: { onReady?: (e: YTPlayerEvent) => void; onStateChange?: (e: YTPlayerEvent) => void };
    },
  ) => YTPlayer;
}
declare global {
  interface Window {
    YT?: YTApi;
    onYouTubeIframeAPIReady?: () => void;
  }
}

/** Load YouTube's IFrame Player API script once per page (also used by the record page's player). */
let ytApi: Promise<YTApi> | null = null;
export function loadYouTubeApi(): Promise<YTApi> {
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
        ytApi = null; // try again later
        reject(new Error("YouTube API didn't load"));
      };
      document.head.appendChild(script);
    });
  }
  return ytApi;
}

/** Fetch YouTube's player script early (e.g. when the dig page opens), so the first Dig doesn't wait for it. */
export function preloadPlayer() {
  if (typeof window !== "undefined") loadYouTubeApi().catch(() => {});
}

// ---- The one player for the whole visit ------------------------------------------------------------------------
const engine: {
  yt: YTPlayer | null; // the YouTube player, once ready
  ytVideo: string | null; // video loaded in it
  audio: HTMLAudioElement | null; // the audio element for Internet Archive records
  audioUrl: string | null; // file loaded in it
  mode: PlayerMode;
} = { yt: null, ytVideo: null, audio: null, audioUrl: null, mode: PLAYER_DEFAULT_MODE };

function audioElement(): HTMLAudioElement {
  if (!engine.audio) {
    engine.audio = new Audio();
    engine.audio.preload = "none";
    engine.audio.controls = true;
  }
  return engine.audio;
}

function stopYouTube() {
  try {
    engine.yt?.stopVideo();
  } catch {
    /* player not ready */
  }
  engine.ytVideo = null;
}

function stopAudio() {
  if (engine.audio && !engine.audio.paused) engine.audio.pause();
}

/**
 * Start a record playing. Call it INSIDE the click/tap/key handler that chose the record (before updating state):
 * that's what lets browsers start the sound without a second tap. Safe to call again for the same record.
 */
export function startPlayback(r: DigRecord | null) {
  if (typeof window === "undefined" || !r) return;
  if (r.audioUrl) {
    stopYouTube();
    const a = audioElement();
    if (engine.audioUrl !== r.audioUrl) {
      a.src = r.audioUrl;
      engine.audioUrl = r.audioUrl;
    }
    a.play().catch(() => {
      /* blocked: the visible audio controls are there to press */
    });
    return;
  }
  stopAudio();
  if (!r.youtubeId || engine.mode === "off") return stopYouTube();
  if (engine.yt && engine.ytVideo !== r.youtubeId) {
    try {
      engine.yt.loadVideoById(r.youtubeId);
      engine.ytVideo = r.youtubeId;
    } catch {
      /* player not ready yet: it starts this video when it is */
    }
  }
}

export default function Player({ record, onStart }: { record: DigRecord; onStart?: (r: DigRecord) => void }) {
  const [mode, setMode] = useState<PlayerMode>(PLAYER_DEFAULT_MODE);
  const ytHost = useRef<HTMLDivElement>(null);
  const audioSlot = useRef<HTMLDivElement>(null);
  const recordRef = useRef(record);
  recordRef.current = record;

  const isAudio = !!record.audioUrl;
  const isYouTube = !isAudio && !!record.youtubeId;

  // Report "started playing" once per record shown (a pause and resume doesn't count again).
  const startedFor = useRef<string | null>(null);
  const onStartRef = useRef(onStart);
  onStartRef.current = onStart;
  const started = useRef(() => {
    const r = recordRef.current;
    if (startedFor.current === r.id) return;
    startedFor.current = r.id;
    onStartRef.current?.(r);
  });

  // Remembered player size.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY) as PlayerMode | null;
      if (saved && MODES.includes(saved)) setMode(saved);
    } catch {
      /* keep the default */
    }
  }, []);
  useEffect(() => {
    engine.mode = mode;
  }, [mode]);

  // The audio element: shown in this deck while it's on screen.
  useEffect(() => {
    const a = audioElement();
    const slot = audioSlot.current;
    slot?.appendChild(a);
    const onPlaying = () => started.current();
    a.addEventListener("playing", onPlaying);
    return () => {
      a.removeEventListener("playing", onPlaying);
      a.pause();
      a.remove();
    };
  }, []);

  // The YouTube player: made once, the first time a YouTube record is shown with the player open.
  const needYouTube = isYouTube && mode !== "off";
  useEffect(() => {
    if (!needYouTube || engine.yt || !ytHost.current) return;
    let cancelled = false;
    let made: YTPlayer | null = null;
    loadYouTubeApi()
      .then((YT) => {
        const host = ytHost.current;
        if (cancelled || !host || engine.yt) return;
        const target = document.createElement("div"); // YouTube replaces this with its iframe
        host.appendChild(target);
        const first = recordRef.current.youtubeId ?? undefined;
        made = new YT.Player(target, {
          host: YT_ORIGIN, // the privacy-enhanced (youtube-nocookie) player
          videoId: first,
          playerVars: { autoplay: 1, rel: 0, playsinline: 1, origin: window.location.origin },
          events: {
            onReady: (e) => {
              if (cancelled) return;
              engine.yt = e.target;
              engine.ytVideo = first ?? null;
              // The record may have changed while the player was loading.
              const now = recordRef.current;
              if (now.youtubeId && now.youtubeId !== first && !now.audioUrl) startPlayback(now);
              if (e.target.getPlayerState?.() === YT_PLAYING) started.current();
            },
            onStateChange: (e) => {
              if (!cancelled && e.data === YT_PLAYING) started.current();
            },
          },
        });
      })
      .catch(() => {
        /* script blocked or offline: nothing to play */
      });
    return () => {
      cancelled = true;
    };
  }, [needYouTube]);

  // Gone from the page (e.g. switching section empties the deck): stop and drop the player.
  useEffect(
    () => () => {
      try {
        engine.yt?.destroy?.();
      } catch {
        /* ignore */
      }
      engine.yt = null;
      engine.ytVideo = null;
      engine.audioUrl = null;
    },
    [],
  );

  // A record that wasn't started from a click (e.g. "More like this" digging its first match): start it now.
  // Desktop browsers allow this after any earlier click on the page; a phone may need a tap on the player.
  useEffect(() => {
    if (startedFor.current !== record.id) startedFor.current = null;
    startPlayback(recordRef.current);
  }, [record.id]);

  // Closing the player stops the video (no sound from a hidden player); opening it plays the current record.
  useEffect(() => {
    if (mode === "off") stopYouTube();
    else if (isYouTube) startPlayback(recordRef.current);
  }, [mode, isYouTube]);

  const choose = (m: PlayerMode) => {
    setMode(m);
    engine.mode = m;
    if (m === "off") stopYouTube();
    else startPlayback(recordRef.current); // inside the click, so it can start with sound
    try {
      localStorage.setItem(STORAGE_KEY, m);
    } catch {
      /* ignore */
    }
  };

  const controls = (
    <div className="player-modes" role="group" aria-label="Player size">
      {mode !== "mini" && <button className="clear" onClick={() => choose("mini")}>Smaller</button>}
      {mode !== "full" && <button className="clear" onClick={() => choose("full")}>Bigger</button>}
      {mode !== "off" && <button className="clear" onClick={() => choose("off")}>✕ Close</button>}
    </div>
  );

  // Every part stays mounted (only shown or hidden) so the same player is reused from record to record.
  return (
    <>
      {/* Internet Archive records: plain audio, no video (public domain / CC BY files we may play directly). */}
      <div className="player audio" hidden={!isAudio}>
        <div className="player-bar">
          <span>Now playing from Internet Archive · audio only</span>
        </div>
        <div ref={audioSlot} />
      </div>

      {!isAudio && !isYouTube && (
        <div className="player empty">
          <i>▶</i>
          No video linked to this record yet.
        </div>
      )}

      {isYouTube && mode === "off" && (
        <div className="player empty player-off">
          <i>▶</i>
          <span>Player closed: open it to listen.</span>
          {controls}
        </div>
      )}

      <div className={`player${mode === "mini" ? " half" : ""}`} hidden={!needYouTube}>
        <div className="player-bar">
          <span>Now playing on YouTube</span>
          {controls}
        </div>
        <div ref={ytHost} className="yt-host" title={`${record.artist} – ${record.title}`} />
      </div>
    </>
  );
}
