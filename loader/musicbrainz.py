"""Source: MusicBrainz (https://musicbrainz.org, CC0 core data).

Finds the MusicBrainz recording for each record, which is the key to AcousticBrainz's BPM and key.
1) Look up the record's Discogs release on MusicBrainz and match the track title on that release.
2) If that fails, search MusicBrainz by artist + title.
MusicBrainz allows about 1 request per second and asks for an identifying User-Agent.
"""

from __future__ import annotations

import json
import time
from datetime import datetime, timezone
import urllib.error
import urllib.parse
import urllib.request

from common import Supabase
from matching import best_match, norm, title_score

API = "https://musicbrainz.org/ws/2"
USER_AGENT = "TabCrate/0.3 ( https://tabcrate.vercel.app )"
PACE_SECONDS = 1.1


class MBClient:
    def __init__(self):
        self._last = 0.0
        self.requests = 0

    def get(self, path: str, params: dict) -> dict | None:
        url = f"{API}/{path}?{urllib.parse.urlencode({**params, 'fmt': 'json'})}"
        for attempt in range(4):
            wait = PACE_SECONDS - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests += 1
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=60) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if e.code in (429, 503):
                    time.sleep(5 * (attempt + 1))
                    continue
                print(f"  MusicBrainz error {e.code}")
                return None
            except urllib.error.URLError as e:
                print(f"  network error, retrying… {e}")
                time.sleep(5)
        return None


def releases_for_discogs(client: MBClient, discogs_release_id: int) -> list[str]:
    data = client.get("url", {"resource": f"https://www.discogs.com/release/{discogs_release_id}", "inc": "release-rels"})
    if not data:
        return []
    return [rel["release"]["id"] for rel in data.get("relations", []) if rel.get("release", {}).get("id")][:2]


def tracks_on_release(client: MBClient, release_mbid: str) -> list[tuple[str, str]]:
    data = client.get(f"release/{release_mbid}", {"inc": "recordings"})
    out = []
    for medium in (data or {}).get("media", []):
        for t in medium.get("tracks", []):
            rec = t.get("recording") or {}
            if rec.get("id"):
                out.append((t.get("title") or rec.get("title") or "", rec["id"]))
    return out


def search_recording(client: MBClient, artist: str, title: str) -> str | None:
    first_artist = artist.split(",")[0].strip()
    q = f'recording:"{norm(title)}" AND artist:"{first_artist}"'
    data = client.get("recording", {"query": q, "limit": 5})
    for rec in (data or {}).get("recordings", []):
        credit = " ".join(c.get("name", "") for c in rec.get("artist-credit", []) if isinstance(c, dict))
        if rec.get("score", 0) >= 90 and title_score(title, rec.get("title", "")) >= 0.85 and title_score(first_artist, credit) >= 0.6:
            return rec["id"]
    return None


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    if db is None:
        return 0
    client = MBClient()
    deadline = time.time() + budget_minutes * 60
    matched = checked = 0
    release_cache: dict[int, list[tuple[str, str]]] = {}
    while time.time() < deadline - 10:
        rows = db.select("select=id,artist,title,discogs_release_id&kind=eq.music&musicbrainz_recording_id=is.null"
                         "&mb_checked_at=is.null&order=id.asc&limit=50")
        if not rows:
            break
        for r in rows:
            if time.time() > deadline - 5:
                break
            mbid = None
            rid = r.get("discogs_release_id")
            if rid:
                if rid not in release_cache:
                    tracks: list[tuple[str, str]] = []
                    for rel in releases_for_discogs(client, rid):
                        tracks += tracks_on_release(client, rel)
                    release_cache[rid] = tracks
                mbid = best_match(r["title"], release_cache[rid])
            if not mbid:
                mbid = search_recording(client, r["artist"], r["title"])
            checked += 1
            if mbid:
                matched += 1
            if not dry_run:
                fields = {"mb_checked_at": datetime.now(timezone.utc).isoformat()}
                if mbid:
                    fields["musicbrainz_recording_id"] = mbid
                db.update_record(r["id"], fields)
        print(f"  MusicBrainz: {matched}/{checked} matched ({client.requests} requests)")
        if dry_run:
            break
    print(f"MusicBrainz: done. Matched {matched} of {checked} records.")
    return 0  # adds no new records; it fills in links
