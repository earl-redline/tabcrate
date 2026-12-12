"""Source: MusicBrainz (https://musicbrainz.org, CC0 core data).

Finds the MusicBrainz recording for each record, which is the key to AcousticBrainz's BPM and key.
1) Look up the record's Discogs release on MusicBrainz and match the track title on that release.
2) If that fails, search MusicBrainz by artist + title.
MusicBrainz allows about 1 request per second and asks for an identifying User-Agent.
"""

from __future__ import annotations

import reporting

import json
import time
from datetime import datetime, timezone
import urllib.error
import urllib.parse
import urllib.request

from common import Supabase, NETWORK_ERRORS
from matching import best_match, norm, title_score

API = "https://musicbrainz.org/ws/2"
USER_AGENT = "TabCrate/0.3 ( https://tabcrate.vercel.app )"
PACE_SECONDS = 1.1
TIMEOUT_SECONDS = 20     # a healthy reply takes ~1 s; don't sit for a minute on a stuck connection
TROUBLE_PAUSE = 60       # when MusicBrainz keeps failing, wait a minute instead of burning the budget


class MBClient:
    def __init__(self):
        self._last = 0.0
        self.requests = 0
        self.last_failed_softly = False
        self.soft_failures = 0  # total requests given up on because of server/network trouble

    def get(self, path: str, params: dict) -> dict | None:
        url = f"{API}/{path}?{urllib.parse.urlencode({**params, 'fmt': 'json'})}"
        self.last_failed_softly = False  # True when we gave up because of network trouble (worth retrying later)
        for attempt in range(4):
            wait = PACE_SECONDS - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests += 1
            try:
                req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "application/json"})
                with urllib.request.urlopen(req, timeout=TIMEOUT_SECONDS) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                if e.code == 404:
                    return None
                if e.code == 429 or e.code >= 500:  # rate limit or server trouble (502/503/504): retry, then give up softly
                    print(f"  MusicBrainz error {e.code}, retrying…")
                    time.sleep(5 * (attempt + 1))
                    continue
                print(f"  MusicBrainz error {e.code}")
                return None
            except (*NETWORK_ERRORS, json.JSONDecodeError) as e:
                print(f"  network error, retrying… {e}")
                time.sleep(5 * (attempt + 1))
        self.last_failed_softly = True
        self.soft_failures += 1
        return None


def releases_for_discogs(client: MBClient, discogs_release_id: int) -> list[str]:
    data = client.get("url", {"resource": f"https://www.discogs.com/release/{discogs_release_id}", "inc": "release-rels"})
    if not data:
        return []
    return [rel["release"]["id"] for rel in data.get("relations", []) if rel.get("release", {}).get("id")][:2]


def tracks_for_discogs_master(client: MBClient, discogs_master_id: int) -> list[tuple[str, str]]:
    """Albums ("masters") are linked on MusicBrainz far more often than single pressings."""
    data = client.get("url", {"resource": f"https://www.discogs.com/master/{discogs_master_id}", "inc": "release-group-rels"})
    groups = [rel["release_group"]["id"] for rel in (data or {}).get("relations", []) if rel.get("release_group", {}).get("id")]
    if not groups:
        return []
    browse = client.get("release", {"release-group": groups[0], "inc": "recordings", "limit": 3})
    out = []
    for release in (browse or {}).get("releases", []):
        for medium in release.get("media", []):
            for t in medium.get("tracks", []):
                rec = t.get("recording") or {}
                if rec.get("id"):
                    out.append((t.get("title") or rec.get("title") or "", rec["id"]))
    return out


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
    clean = lambda s: s.replace('"', " ").replace("\\", " ")
    q = f'recording:"{clean(title)}" AND artist:"{clean(first_artist)}"'
    data = client.get("recording", {"query": q, "limit": 8})
    best, best_score = None, 0.0
    for rec in (data or {}).get("recordings", []):
        credit = " ".join(c.get("name", "") for c in rec.get("artist-credit", []) if isinstance(c, dict))
        t, a = title_score(title, rec.get("title", "")), title_score(first_artist, credit)
        if rec.get("score", 0) >= 80 and t >= 0.85 and a >= 0.6 and t + a > best_score:
            best, best_score = rec["id"], t + a
    return best


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    if db is None:
        return 0
    client = MBClient()
    deadline = time.time() + budget_minutes * 60
    matched = checked = postponed = 0
    troubled_in_a_row = 0
    release_cache: dict[int, list[tuple[str, str]]] = {}
    skip: set[int] = set()  # records postponed this run because MusicBrainz was failing
    while time.time() < deadline - 10:
        # Newest records first, so new additions get BPM/key within a day; the backlog is worked down after them.
        rows = db.select("select=id,artist,title,discogs_release_id,discogs_master_id&kind=eq.music"
                         "&musicbrainz_recording_id=is.null&mb_checked_at=is.null"
                         "&source=neq.Internet%20Archive"  # almost never on MusicBrainz; to be measured ourselves later
                         "&order=id.desc&limit=" + str(50 + len(skip)))
        rows = [r for r in rows if r["id"] not in skip]
        if not rows:
            break
        for r in rows:
            if time.time() > deadline - 5:
                break
            failures_before = client.soft_failures
            mbid = None
            rid = r.get("discogs_release_id")
            if rid:
                if rid not in release_cache:
                    tracks: list[tuple[str, str]] = []
                    for rel in releases_for_discogs(client, rid):
                        tracks += tracks_on_release(client, rel)
                    release_cache[rid] = tracks
                mbid = best_match(r["title"], release_cache[rid])
            mid = r.get("discogs_master_id")
            if not mbid and mid:
                key = -int(mid)  # cache masters separately from releases
                if key not in release_cache:
                    release_cache[key] = tracks_for_discogs_master(client, mid)
                mbid = best_match(r["title"], release_cache[key])
            if not mbid:
                mbid = search_recording(client, r["artist"], r["title"])
            if client.soft_failures > failures_before and not mbid:
                # A lookup failed because of MusicBrainz trouble: don't mark it "no match"; try again later.
                skip.add(r["id"])
                postponed += 1
                troubled_in_a_row += 1
                if troubled_in_a_row >= 5:
                    print(f"  MusicBrainz is having trouble; pausing {TROUBLE_PAUSE} s")
                    time.sleep(TROUBLE_PAUSE)
                    troubled_in_a_row = 0
                continue
            troubled_in_a_row = 0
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
    print(f"MusicBrainz: done. Matched {matched} of {checked} records"
          f"{f'; {postponed} postponed because MusicBrainz was failing' if postponed else ''}.")
    if not dry_run:
        reporting.report(db, "musicbrainz", checked + postponed, matched, errors=postponed)
    return 0  # adds no new records; it fills in links
