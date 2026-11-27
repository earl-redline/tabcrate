// Plays the record on the page through YouTube's embedded player.
// Records without a YouTube id yet show a placeholder instead.

import type { DigRecord } from "@/lib/types";

export default function Player({ record }: { record: DigRecord }) {
  if (!record.youtubeId) {
    return (
      <div className="player empty">
        <i>▶</i>
        No video linked to this record yet. Real records from the database will play right here.
      </div>
    );
  }
  return (
    <div className="player">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(record.youtubeId)}?autoplay=1&rel=0`}
        title={`${record.artist} – ${record.title}`}
        allow="autoplay; encrypted-media; picture-in-picture"
        allowFullScreen
      />
    </div>
  );
}
