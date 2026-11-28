"""Helpers shared by the TabCrate loaders: cleaning names, YouTube ids, and writing to Supabase."""

from __future__ import annotations

import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SOURCE_YOUTUBE = "YouTube (via Discogs)"

# Discogs styles that become Wildcard themes (they cut across music and dialogue).
THEME_STYLES = {"Political": "Political", "Religious": "Religious", "Field Recording": "Field Recording", "Holiday": "Holiday"}

YT_PATTERNS = [
    re.compile(r"[?&]v=([A-Za-z0-9_-]{11})"),
    re.compile(r"youtu\.be/([A-Za-z0-9_-]{11})"),
    re.compile(r"/embed/([A-Za-z0-9_-]{11})"),
]


def youtube_id(src: str | None) -> str | None:
    if not src or "youtu" not in src:
        return None
    for p in YT_PATTERNS:
        m = p.search(src)
        if m:
            return m.group(1)
    return None


def clean_name(name: str) -> str:
    """Discogs adds "(2)" to tell same-named artists or labels apart; drop it."""
    return re.sub(r"\s*\(\d+\)$", "", name.strip())


def track_title(video_title: str, artist: str) -> str:
    """Video titles are often "Artist - Track": keep just the track part."""
    if " - " in video_title and video_title.lower().startswith(artist.lower()[:12]):
        return video_title.split(" - ", 1)[1].strip() or video_title
    return video_title


def kind_for(genres: list[str]) -> str:
    return "talk" if genres and all(g == "Non-Music" for g in genres) else "music"


def themes_for(styles: list[str]) -> list[str]:
    return sorted({THEME_STYLES[s] for s in styles if s in THEME_STYLES})


class Supabase:
    """Minimal client for the records table (uses the REST API, no extra libraries)."""

    def __init__(self, url: str, key: str):
        self.base = f"{url.rstrip('/')}/rest/v1"
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        if key.startswith("eyJ"):  # legacy service_role JWT
            self.headers["Authorization"] = f"Bearer {key}"

    def _call(self, method: str, path: str, body=None, extra=None):
        headers = {**self.headers, **(extra or {})}
        data = json.dumps(body).encode() if body is not None else None
        for attempt in range(5):
            try:
                req = urllib.request.Request(self.base + path, data=data, headers=headers, method=method)
                with urllib.request.urlopen(req, timeout=120) as r:
                    raw = r.read()
                    return json.loads(raw) if raw else None
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors="replace")[:500]
                if e.code < 500:
                    sys.exit(f"Database refused the request ({e.code}): {detail}")
                print(f"  database error {e.code}, retrying… {detail}")
            except urllib.error.URLError as e:
                print(f"  network error, retrying… {e}")
            time.sleep(5 * (attempt + 1))
        sys.exit("Gave up after 5 failed attempts to reach the database.")

    def existing_release_ids(self, ids: list[int]) -> set[int]:
        if not ids:
            return set()
        found: set[int] = set()
        for i in range(0, len(ids), 100):
            chunk = ",".join(str(x) for x in ids[i:i + 100])
            rows = self._call("GET", f"/records?select=discogs_release_id&discogs_release_id=in.({chunk})")
            found |= {r["discogs_release_id"] for r in rows or []}
        return found

    def insert_records(self, rows: list[dict]) -> None:
        if rows:
            self._call("POST", "/records?on_conflict=youtube_id", rows,
                       {"Prefer": "resolution=ignore-duplicates,return=minimal"})

    def count_records(self) -> int | None:
        """Total records, or None (with the reason printed) if the database can't be read."""
        req = urllib.request.Request(self.base + "/records?select=id&limit=1", headers={**self.headers, "Prefer": "count=exact"})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                total = r.headers.get("Content-Range", "").split("/")[-1]
                return int(total) if total.isdigit() else None
        except urllib.error.HTTPError as e:
            print(f"  Couldn't read the database ({e.code}): {e.read().decode(errors='replace')[:300]}")
            if e.code in (401, 403):
                print("  -> Check the SUPABASE_SECRET_KEY secret: it should be the secret key (sb_secret_...) or service_role key.")
            if e.code == 404:
                print("  -> Check the SUPABASE_URL secret: it should be https://<project>.supabase.co with nothing after it.")
            return None
        except urllib.error.URLError as e:
            print(f"  Couldn't reach the database: {e} -> check the SUPABASE_URL secret.")
            return None
