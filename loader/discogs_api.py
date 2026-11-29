"""Source: Discogs, through the official API (https://www.discogs.com/developers).

Each run picks random (style, year) combinations and searches Discogs for albums ("masters":
one per album, with the ORIGINAL year), skips ones already in the database, then reads each
master (videos, genres, styles, original year) and its main release (label, country, credits
for clearance). One TabCrate record per YouTube video.

Discogs allows 60 authenticated requests a minute, so we pace at ~55/min and stop when
this source's time budget is used up. Needs the DISCOGS_TOKEN secret.
"""

from __future__ import annotations

import json
import os
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

from datetime import datetime, timezone

from common import (SOURCE_YOUTUBE, Supabase, clean_name, contact_from_label, kind_for, rights_from_release,
                    themes_for, youtube_id)
from matching import title_from_tracklist
from regions import region_for
from common import NETWORK_ERRORS

API = "https://api.discogs.com"
USER_AGENT = "TabCrate/0.2 +https://tabcrate.vercel.app"
PACE_SECONDS = 1.1  # stay under 60 requests/minute

# Styles to dig through. Add or remove freely: these are Discogs style names.
MUSIC_STYLES = [
    "Funk", "Soul", "Jazz-Funk", "Soul-Jazz", "Gospel", "Disco", "Boogie", "Rhythm & Blues", "Hard Bop", "Modal",
    "Free Jazz", "Spiritual Jazz", "Fusion", "Latin Jazz", "Bossanova", "MPB", "Samba", "Salsa", "Boogaloo",
    "Afrobeat", "Highlife", "Ethio-Jazz", "Reggae", "Dub", "Rocksteady", "Ska", "Psychedelic Rock", "Psychedelic",
    "Prog Rock", "Folk", "Chanson", "City Pop", "Library", "Soundtrack", "Score", "Easy Listening", "Lounge",
    "Exotica", "Space-Age", "Experimental", "Ambient", "Synth-pop", "Electro", "Breaks", "Blues", "Doo Wop",
]
DIALOGUE_STYLES = [
    "Spoken Word", "Comedy", "Dialogue", "Speech", "Interview", "Radioplay", "Poetry", "Monolog",
    "Field Recording", "Political", "Religious", "Education", "Audiobook",
]


class DiscogsClient:
    def __init__(self, token: str):
        self.headers = {"User-Agent": USER_AGENT, "Authorization": f"Discogs token={token}"}
        self.requests = 0
        self._last = 0.0

    def get(self, path: str, params: dict | None = None) -> dict | None:
        url = API + path + ("?" + urllib.parse.urlencode(params) if params else "")
        for attempt in range(6):
            wait = PACE_SECONDS - (time.time() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.time()
            self.requests += 1
            try:
                with urllib.request.urlopen(urllib.request.Request(url, headers=self.headers), timeout=60) as r:
                    return json.loads(r.read())
            except urllib.error.HTTPError as e:
                if e.code == 429:
                    print("  Discogs says slow down; waiting 60s")
                    time.sleep(60)
                    continue
                if e.code == 404:
                    return None
                if e.code in (401, 403):
                    sys.exit(f"Discogs refused the token ({e.code}). Check the DISCOGS_TOKEN secret.")
                print(f"  Discogs error {e.code}, retrying…")
            except NETWORK_ERRORS as e:
                print(f"  network error, retrying… {e}")
            time.sleep(5 * (attempt + 1))
        return None


def release_rows(rel: dict, videos_per_release: int, master: dict | None = None) -> list[dict]:
    """Records from a release. With its master: original year, and the master's videos/genres/styles."""
    if rel.get("status", "Accepted") != "Accepted":
        return []
    m = master or {}
    videos = m.get("videos") or rel.get("videos") or []
    if not videos:
        return []
    names = [clean_name(a.get("anv") or a.get("name") or "") for a in (m.get("artists") or rel.get("artists") or [])]
    artist = ", ".join(dict.fromkeys(n for n in names if n)) or "Unknown artist"
    genres = m.get("genres") or rel.get("genres") or []
    styles = m.get("styles") or rel.get("styles") or []
    labels = rel.get("labels") or []
    label = clean_name(labels[0].get("name", "")) if labels else None
    country = rel.get("country") or None
    year = m.get("year") or rel.get("year") or None
    tracklist = m.get("tracklist") or rel.get("tracklist") or []
    release_title = m.get("title") or rel.get("title")
    now = datetime.now(timezone.utc).isoformat()
    rows = []
    for v in videos:
        yid = youtube_id(v.get("uri"))
        if not yid:
            continue
        video_title = v.get("title") or release_title or "Untitled"
        title, _ = title_from_tracklist(video_title, artist, tracklist, release_title)
        master_rights, publishing_rights, writers = rights_from_release(rel, title)
        rows.append({
            "kind": kind_for(genres),
            "artist": artist[:300],
            "title": title[:300],
            "video_title": video_title[:300],
            "title_checked_at": now,
            "release_title": (rel.get("title") or "")[:300] or None,
            "year": year if isinstance(year, int) and year > 0 else None,
            "country": country,
            "region": region_for(country),
            "label": label,
            "genres": genres,
            "styles": styles,
            "themes": themes_for(styles),
            "source": SOURCE_YOUTUBE,
            "youtube_id": yid,
            "discogs_release_id": rel.get("id"),
            "discogs_master_id": m.get("id") or rel.get("master_id") or None,
            "master_rights": master_rights,
            "publishing_rights": publishing_rights,
            "writers": writers,
        })
        if len(rows) >= videos_per_release:
            break
    return rows


def look_up_contacts(client: DiscogsClient, db: Supabase, rows: list[dict], deadline: float, limit: int) -> int:
    """Fetch Discogs pages for labels/publishers we haven't looked up yet, and store their contact details."""
    if limit <= 0:
        return 0
    ids = list(dict.fromkeys(e["discogs_id"] for r in rows for e in r["master_rights"] + r["publishing_rights"]
                             if e.get("discogs_id")))
    new = [i for i in ids if i not in db.known_contact_ids(ids)][:limit]
    contacts = []
    for cid in new:
        if time.time() > deadline - 5:
            break
        page = client.get(f"/labels/{cid}")
        if page and page.get("id"):
            contacts.append(contact_from_label(page))
    db.upsert_contacts(contacts)
    return len(contacts)


def run(db: Supabase | None, budget_minutes: float, dry_run: bool) -> int:
    token = os.environ.get("DISCOGS_TOKEN", "")
    if not token:
        print("Discogs: skipped. No DISCOGS_TOKEN secret found: add it under Settings -> Secrets and variables -> Actions, named exactly DISCOGS_TOKEN.")
        return 0
    min_year = int(os.environ.get("DISCOGS_MIN_YEAR", 1950))
    max_year = int(os.environ.get("DISCOGS_MAX_YEAR", 1999))
    per_release = int(os.environ.get("VIDEOS_PER_RELEASE", 2))
    dialogue_share = float(os.environ.get("DIALOGUE_SHARE", 0.15))

    contact_limit = int(os.environ.get("CONTACT_LOOKUPS", 400))
    contacts_looked_up = 0
    client = DiscogsClient(token)
    deadline = time.time() + budget_minutes * 60
    written = searched = 0
    seen: set[int] = set()  # releases handled this run
    while time.time() < deadline - 30:
        style = random.choice(DIALOGUE_STYLES if random.random() < dialogue_share else MUSIC_STYLES)
        year = random.randint(min_year, max_year)
        first = client.get("/database/search", {"type": "master", "style": style, "year": year, "per_page": 100, "page": 1})
        if not first or not first.get("results"):
            continue
        pages = min(first.get("pagination", {}).get("pages", 1), 100)
        page = random.randint(1, pages)
        result = first if page == 1 else client.get("/database/search", {"type": "master", "style": style, "year": year, "per_page": 100, "page": page})
        ids = [r["id"] for r in (result or {}).get("results", []) if r.get("type") == "master" and r.get("id")]
        searched += 1
        known = db.existing_master_ids(ids) if db else set()
        fresh = [i for i in ids if i not in known and i not in seen]
        seen.update(fresh)
        random.shuffle(fresh)
        batch: list[dict] = []
        for mid in fresh:
            if time.time() > deadline - 5:
                break
            master = client.get(f"/masters/{mid}")
            if not master or not master.get("videos") or not master.get("main_release"):
                continue  # no videos: nothing to play, skip the second request
            rel = client.get(f"/releases/{master['main_release']}")
            if rel:
                batch.extend(release_rows(rel, per_release, master))
        if batch and db and not dry_run:
            db.insert_records(batch)
            contacts_looked_up += look_up_contacts(client, db, batch, deadline, contact_limit - contacts_looked_up)
        written += len(batch)
        print(f"  Discogs: {style} {year} p{page}: +{len(batch)} records ({written} this run, {client.requests} requests)")
    print(f"Discogs: done. {written} records from {searched} searches, {contacts_looked_up} contact pages, "
          f"{client.requests} requests.")
    return written
