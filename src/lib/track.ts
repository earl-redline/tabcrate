// Sends anonymous counts to /api/track. Events are queued and sent together: every 2 seconds, or at once when the page
// is hidden or closing, so a visit costs a request or two instead of one per click. Counting never blocks the page,
// and a failed send is simply dropped. Browsers that ask for Do Not Track send nothing at all.
import { MAX_EVENTS, type Dim, type EventName, type TrackEvent } from "./analytics";

const FLUSH_DELAY_MS = 2000;

const queue: TrackEvent[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function track(event: EventName, dims: Dim[] = []): void {
  if (typeof window === "undefined" || navigator.doNotTrack === "1") return;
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

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
