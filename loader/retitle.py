"""Step: fix titles of records loaded before track-list matching existed.

For each record not yet checked, reads its Discogs release (1 request) and replaces the YouTube-style
title with the matching track's title (or a cleaned-up version). If the title changed and MusicBrainz
hadn't found a match yet, the record is queued for MusicBrainz again.
Shares the Discogs token and speed limit with the Discogs step.
"""

from __future__ import annotations

import os
import time
from datetime import datetime, timezone

from common import Supabase
from discogs_api import DiscogsClient
from matching import title_from_tracklist


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    token = os.environ.get("DISCOGS_TOKEN", "")
    if not token or db is None:
        print("Retitle: skipped (no DISCOGS_TOKEN).")
        return 0
    client = DiscogsClient(token)
    deadline = time.time() + budget_minutes * 60
    fixed = checked = 0
    releases: dict[int, dict] = {}
    while time.time() < deadline - 10:
        rows = db.select("select=id,artist,title,video_title,discogs_release_id,musicbrainz_recording_id"
                         "&title_checked_at=is.null&discogs_release_id=not.is.null&order=id.asc&limit=50")
        if not rows:
            break
        for r in rows:
            if time.time() > deadline - 5:
                break
            rid = r["discogs_release_id"]
            if rid not in releases:
                releases[rid] = client.get(f"/releases/{rid}") or {}
            rel = releases[rid]
            original = r.get("video_title") or r["title"]
            fields: dict = {"title_checked_at": datetime.now(timezone.utc).isoformat()}
            if rel:
                title, _ = title_from_tracklist(original, r["artist"], rel.get("tracklist") or [], rel.get("title"))
                if title and title != r["title"]:
                    fields.update(title=title[:300], video_title=original[:300])
                    if not r.get("musicbrainz_recording_id"):
                        fields["mb_checked_at"] = None  # try MusicBrainz again with the better title
                    fixed += 1
            checked += 1
            if not dry_run:
                db.update_record(r["id"], fields)
        print(f"  Retitle: {fixed} fixed of {checked} checked ({client.requests} requests)")
        if dry_run:
            break
    print(f"Retitle: done. Fixed {fixed} of {checked} titles.")
    return 0
