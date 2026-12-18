"use client";

// The player on a record page (/r/[id]): the same markup as before, now able to tell when sound really starts, so
// record-page plays are counted by the same rules as the home page (src/lib/analytics.ts, "Play rules"):
// - Internet Archive audio: the audio element's "playing" event.
// - YouTube: the official IFrame Player API attached to the visible embed (enablejsapi=1), state PLAYING.
// Opening the page, a blocked autoplay or an error never counts. Nothing about the audio itself is read.

import { useEffect, useRef } from "react";
import { loadYouTubeApi, YT_PLAYING } from "@/components/Player";
import { trackPlay } from "@/lib/track";

export default function RecordPlayer({
  id,
  audioUrl,
  youtubeId,
  title,
}: {
  id: string;
  audioUrl: string | null;
  youtubeId: string | null;
  title: string;
}) {
  const frame = useRef<HTMLIFrameElement>(null);

  // YouTube: listen to the player's state. The embed stays exactly as visible as it was.
  useEffect(() => {
    if (audioUrl || !youtubeId || !frame.current) return;
    let cancelled = false;
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !frame.current) return;
        new YT.Player(frame.current, {
          events: {
            onStateChange: (e) => {
              if (!cancelled && e.data === YT_PLAYING) trackPlay("record", "youtube", id);
            },
          },
        });
      })
      .catch(() => {
        /* script blocked or offline: the video still plays, it just isn't counted */
      });
    return () => {
      cancelled = true;
    };
  }, [id, audioUrl, youtubeId]);

  if (audioUrl) {
    return (
      <div className="player audio">
        <div className="player-bar">
          <span>Listen · audio from Internet Archive</span>
        </div>
        <audio src={audioUrl} controls preload="none" onPlaying={() => trackPlay("record", "archive", id)} />
      </div>
    );
  }
  if (youtubeId) {
    return (
      <div className="player">
        <div className="player-bar">
          <span>Listen on YouTube</span>
        </div>
        <iframe
          ref={frame}
          src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(youtubeId)}?rel=0&enablejsapi=1`}
          title={title}
          allow="encrypted-media; picture-in-picture"
          allowFullScreen
        />
      </div>
    );
  }
  return (
    <div className="player empty">
      <i>▶</i>
      <span>No video linked to this record yet.</span>
    </div>
  );
}
