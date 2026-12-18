// Sends anonymous counts to /api/track. Events are queued and sent together: every 2 seconds, or at once when the page
// is hidden or closing, so a visit costs a request or two instead of one per click. Counting never blocks the page,
// and a failed send is simply dropped. Browsers that ask for Do Not Track send nothing at all, and neither does a
// browser switched to "don't count" (the owner's or a tester's: see NO_COUNT_KEY in analytics.ts).
import {
  MAX_EVENTS,
  NO_COUNT_KEY,
  createPlayLog,
  noCountFromSearch,
  playDims,
  type Dim,
  type EventName,
  type PageName,
  type PlayerName,
  type TrackEvent,
} from "./analytics";

const FLUSH_DELAY_MS = 2000;

const queue: TrackEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

/** True when this browser is switched to "don't count". */
export function countingOff(): boolean {
  try {
    return localStorage.getItem(NO_COUNT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Switch counting off (true) or back on (false) for this browser only. */
export function setCountingOff(off: boolean): void {
  try {
    if (off) localStorage.setItem(NO_COUNT_KEY, "1");
    else localStorage.removeItem(NO_COUNT_KEY);
  } catch {
    /* storage blocked: nothing to remember */
  }
}

export function track(event: EventName, dims: Dim[] = []): void {
  if (typeof window === "undefined" || navigator.doNotTrack === "1" || countingOff()) return;
  queue.push({ event, dims });
  if (queue.length >= MAX_EVENTS) flush();
  else if (timer === null) timer = setTimeout(flush, FLUSH_DELAY_MS);
}

function flush(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  while (queue.length) {
    const events = queue.splice(0, MAX_EVENTS);
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ events }),
      keepalive: true, // the request still goes out if the page is closing
    }).catch(() => {
      /* counting is best-effort: a failed send never affects the page */
    });
  }
}

// Plays: once per record per page view, called only from a player's real "sound started" signal.
const plays = createPlayLog();

/** Count a play that has actually started sounding. Repeats of the same record in this page view are ignored. */
export function trackPlay(page: PageName, player: PlayerName, recordId: string): void {
  if (plays.first(page, recordId)) track("play_started", playDims(page, player));
}

/** A new page view started (PageView calls this), so every record may count one play again. */
export function newPageView(): void {
  plays.reset();
}

if (typeof window !== "undefined") {
  // ?nocount=1 / ?nocount=0 on any page: runs when this file first loads, before the page view is counted.
  const asked = noCountFromSearch(window.location.search);
  if (asked !== null) setCountingOff(asked);
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
